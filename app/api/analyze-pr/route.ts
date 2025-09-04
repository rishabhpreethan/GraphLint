import { NextRequest, NextResponse } from 'next/server'
import { GitHubPATClient } from '@/lib/github-pat'
import { StaticAnalyzer } from '@/lib/analysis/static-analyzer'
import { EmbeddingService, chunkText, cosineSimilarity } from '@/lib/embeddings'
import { GoogleGenerativeAI } from '@google/generative-ai'
import path from 'path'

function detectLanguage(filename: string): string {
  const lower = filename.toLowerCase()
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'typescript'
  if (lower.endsWith('.js') || lower.endsWith('.jsx') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) return 'javascript'
  if (lower.endsWith('.py')) return 'python'
  return 'javascript'
}

const LIMITS = {
  MAX_FILES: 20,
  MAX_FILE_SIZE_BYTES: 200 * 1024, // 200KB
  MAX_FINDINGS_PER_FILE: 12,
  MAX_SUGGESTIONS_PER_FILE: 8,
  MAX_CHUNKS_PER_FILE: 10,
}

async function generateSuggestion(
  finding: any,
  filename: string,
  chunks: { text: string; start: number; end: number; index: number }[],
  embedder: EmbeddingService,
  gemini: ReturnType<typeof GoogleGenerativeAI.prototype.getGenerativeModel>
) {
  try {
    const query = `${finding.type} ${finding.rule} ${finding.message}`.slice(0, 500)
    const [qVec] = await embedder.embedTexts([query])
    const chunkTexts = chunks.map(c => c.text)
    const chunkVecs = await embedder.embedTexts(chunkTexts)
    const ranked = chunks
      .map((c, i) => ({
        filename,
        content: c.text,
        start: c.start,
        end: c.end,
        score: cosineSimilarity(qVec as unknown as number[], chunkVecs[i] as unknown as number[]),
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)

    const instruction = `You are an expert code reviewer. Propose actionable, concise fixes.
Return STRICT JSON only with keys: type (improvement|fix|refactor|security), message, explanation, suggestedCode, line (number|null), endLine (number|null), confidence (0..1).`

    const prompt = [
      `Finding: [${finding.severity}] ${finding.type} (${finding.rule}) - ${finding.message}`,
      finding.line ? `Line: ${finding.line}` : '',
      `Context snippets (top matches):`,
      ...ranked.map((c, i) => `#${i + 1} ${filename} [score=${c.score.toFixed(3)}]\n${c.content}`),
      `Respond with JSON only.`,
    ].filter(Boolean).join('\n\n')

    // simple retry for transient errors
    const runWithRetry = async <T>(fn: () => Promise<T>, attempts = 3, base = 400): Promise<T> => {
      let last: any
      for (let i = 0; i < attempts; i++) {
        try { return await fn() } catch (e: any) {
          last = e
          const status = e?.status || e?.response?.status
          if (status === 429 || (typeof status === 'number' && status >= 500)) {
            await new Promise(r => setTimeout(r, base * Math.pow(2, i)))
            continue
          }
          break
        }
      }
      throw last
    }

    const res = await runWithRetry(() => gemini.generateContent([{ text: instruction }, { text: prompt }] as any))
    const jsonText = (await (res as any).response).text() || '{}'
    try { return JSON.parse(jsonText) } catch { return null }
  } catch {
    return null
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { repoFullName, pullNumber, token } = body as { repoFullName: string; pullNumber: number; token: string }
    if (!repoFullName || !pullNumber || !token) {
      return NextResponse.json({ error: 'repoFullName, pullNumber, token are required' }, { status: 400 })
    }
    const [owner, repo] = repoFullName.split('/')
    if (!owner || !repo) return NextResponse.json({ error: 'Invalid repoFullName' }, { status: 400 })

    const gh = new GitHubPATClient(token)
    let pr: any
    let files: any[] = []
    try {
      pr = await gh.getPullRequest(owner, repo, Number(pullNumber))
      files = await gh.getPullRequestFiles(owner, repo, Number(pullNumber))
    } catch (e: any) {
      const status = e?.status || e?.response?.status
      if (status === 404) {
        return NextResponse.json(
          { error: 'PR not found. Verify repoFullName and PR number (e.g., owner/repo and /pull/123), and ensure your token has access.' },
          { status: 404 }
        )
      }
      throw e
    }

    const analyzer = new StaticAnalyzer()
    const embedder = new EmbeddingService()
    const hasGemini = Boolean(process.env.GEMINI_API_KEY)
    const genAI = hasGemini ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY as string) : null
    const gemini = genAI ? genAI.getGenerativeModel({ model: 'gemini-1.5-flash', generationConfig: { responseMimeType: 'application/json' } as any }) : null

    const results: any[] = []

    // Simple import extraction and resolution (mirrors analyze-repo)
    const KNOWN_EXTS = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.json', '.md']
    const toPosix = (p: string) => p.split('\\').join('/')
    const resolveRelative = (fromFile: string, spec: string, allFiles: string[]) => {
      const fromDir = toPosix(path.posix.dirname(fromFile))
      const base = toPosix(path.posix.normalize(path.posix.join(fromDir, spec)))
      if (allFiles.includes(base)) return base
      for (const ext of KNOWN_EXTS) {
        if (allFiles.includes(base + ext)) return base + ext
        if (allFiles.includes(path.posix.join(base, 'index' + ext))) return toPosix(path.posix.join(base, 'index' + ext))
      }
      return null
    }
    const pyModuleToPath = (mod: string, allFiles: string[]) => {
      const rel = toPosix(mod.replace(/\./g, '/'))
      const candidates = [rel + '.py', path.posix.join(rel, '__init__.py')]
      for (const c of candidates) if (allFiles.includes(c)) return c
      return null
    }
    const extractImports = (content: string, filename: string, lang: string, allFiles: string[]) => {
      const imports: string[] = []
      if (lang === 'javascript' || lang === 'typescript') {
        const re = /(?:import\s+[^'"\n]+from\s*['\"]([^'\"]+)['\"]|require\(\s*['\"]([^'\"]+)['\"]\s*\)|import\(\s*['\"]([^'\"]+)['\"]\s*\))/g
        let m: RegExpExecArray | null
        while ((m = re.exec(content))) {
          const spec = m[1] || m[2] || m[3]
          if (!spec) continue
          if (spec.startsWith('./') || spec.startsWith('../')) {
            const resolved = resolveRelative(filename, spec, allFiles)
            if (resolved) imports.push(resolved)
          }
        }
      } else if (lang === 'python') {
        const lines = content.split('\n')
        for (const line of lines) {
          const m1 = line.match(/^\s*from\s+([\w\.]+)\s+import\s+/)
          const m2 = line.match(/^\s*import\s+([\w\.]+)/)
          const mod = (m1 && m1[1]) || (m2 && m2[1])
          if (mod) {
            const resolved = pyModuleToPath(mod, allFiles)
            if (resolved) imports.push(resolved)
          }
        }
      }
      return Array.from(new Set(imports))
    }

    // Pre-filter files: remove deleted, keep common text code files only
    const supported = (files as any[])
      .filter(f => f.status !== 'removed')
      .filter(f => {
        const name = String(f.filename || '').toLowerCase()
        return (
          name.endsWith('.ts') || name.endsWith('.tsx') ||
          name.endsWith('.js') || name.endsWith('.jsx') || name.endsWith('.mjs') || name.endsWith('.cjs') ||
          name.endsWith('.py') || name.endsWith('.json') || name.endsWith('.md')
        )
      })
      .slice(0, LIMITS.MAX_FILES)

    const allFiles = supported.map(f => String((f as any).filename))
    for (const f of supported) {
      const filename = (f as any).filename as string
      const lang = detectLanguage(filename)
      const content = await gh.getFileContent(owner, repo, filename, pr.head.sha)
      if (!content) continue
      if (Buffer.byteLength(content, 'utf-8') > LIMITS.MAX_FILE_SIZE_BYTES) continue

      const analysis = await analyzer.analyzeCode(content, filename, lang)
      const chunks = chunkText(content).slice(0, LIMITS.MAX_CHUNKS_PER_FILE)

      const suggestions = [] as any[]
      const limitedFindings = analysis.findings.slice(0, LIMITS.MAX_FINDINGS_PER_FILE)
      if (gemini) {
        for (const finding of limitedFindings) {
          const sug = await generateSuggestion(finding, filename, chunks, embedder, gemini)
          if (sug) suggestions.push({ ...sug, file: filename })
          if (suggestions.length >= LIMITS.MAX_SUGGESTIONS_PER_FILE) break
        }
      }

      const imports = extractImports(content, filename, lang, allFiles)
      const fnNames = new Set((analysis as any).callGraph?.map((n: any) => n.name) || [])
      const callEdges = [] as Array<{ from: string; to: string }>
      for (const n of ((analysis as any).callGraph || [])) {
        for (const callee of n.calls || []) {
          if (fnNames.has(callee)) callEdges.push({ from: n.name, to: callee })
        }
      }
      results.push({ filename, language: lang, findings: analysis.findings, metrics: analysis.metrics, suggestions, graphs: { dependencies: { imports }, calls: callEdges, cfg: (analysis as any).cfg || [] } })
    }

    return NextResponse.json({ pr: { number: pr.number, title: pr.title, head: pr.head.sha }, results })
  } catch (e: any) {
    console.error('analyze-pr error', e)
    return NextResponse.json({ error: e?.message || 'Internal error' }, { status: 500 })
  }
}
