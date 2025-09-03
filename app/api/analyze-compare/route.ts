import { NextRequest, NextResponse } from 'next/server'
import { GitHubPATClient } from '@/lib/github-pat'
import { StaticAnalyzer } from '@/lib/analysis/static-analyzer'
import { EmbeddingService, chunkText, cosineSimilarity } from '@/lib/embeddings'
import { GoogleGenerativeAI } from '@google/generative-ai'

const LIMITS = {
  MAX_FILES: 50,
  MAX_FILE_SIZE_BYTES: 200 * 1024, // 200KB
  MAX_FINDINGS_PER_FILE: 12,
  MAX_SUGGESTIONS_PER_FILE: 6,
  MAX_CHUNKS_PER_FILE: 10,
}

function detectLanguage(filename: string): string {
  const lower = filename.toLowerCase()
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'typescript'
  if (lower.endsWith('.js') || lower.endsWith('.jsx') || lower.endsWith('.mjs') || lower.endsWith('.cjs')) return 'javascript'
  if (lower.endsWith('.py')) return 'python'
  return 'javascript'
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
      .map((c, i) => ({ filename, content: c.text, start: c.start, end: c.end, score: cosineSimilarity(qVec as unknown as number[], chunkVecs[i] as unknown as number[]) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)

    const instruction = `You are an expert code reviewer. Propose actionable, concise fixes.\nReturn STRICT JSON only with keys: type (improvement|fix|refactor|security), message, explanation, suggestedCode, line (number|null), endLine (number|null), confidence (0..1).`

    const prompt = [
      `Finding: [${finding.severity}] ${finding.type} (${finding.rule}) - ${finding.message}`,
      finding.line ? `Line: ${finding.line}` : '',
      `Context snippets (top matches):`,
      ...ranked.map((c, i) => `#${i + 1} ${filename} [score=${c.score.toFixed(3)}]\n${c.content}`),
      `Respond with JSON only.`,
    ].filter(Boolean).join('\n\n')

    const res = await gemini.generateContent([{ text: instruction } as any, { text: prompt } as any] as any)
    const jsonText = (await (res as any).response).text() || '{}'
    try { return JSON.parse(jsonText) } catch { return null }
  } catch {
    return null
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { repoFullName, token, baseRef, headRef } = body as {
      repoFullName: string
      token: string
      baseRef: string
      headRef: string
    }
    if (!repoFullName || !token || !baseRef || !headRef) return NextResponse.json({ error: 'repoFullName, baseRef, headRef, token are required' }, { status: 400 })
    const [owner, repo] = repoFullName.split('/')
    if (!owner || !repo) return NextResponse.json({ error: 'Invalid repoFullName' }, { status: 400 })

    const gh = new GitHubPATClient(token)
    const cmp = await gh.compareCommits(owner, repo, baseRef, headRef)
    // Prefer the last commit in the comparison (head), fallback to provided headRef
    const commits = (cmp as any).commits as Array<{ sha: string }> | undefined
    const headSha = commits && commits.length > 0 ? commits[commits.length - 1].sha : headRef

    const changed = (cmp.files || []) as Array<{ filename: string; status: string }>
      
    const supported = changed
      .filter(f => f.status !== 'removed')
      .map(f => f.filename)
      .filter(name => {
        const lower = name.toLowerCase()
        return lower.endsWith('.ts') || lower.endsWith('.tsx') || lower.endsWith('.js') || lower.endsWith('.jsx') || lower.endsWith('.mjs') || lower.endsWith('.cjs') || lower.endsWith('.py') || lower.endsWith('.json') || lower.endsWith('.md')
      })
      .slice(0, LIMITS.MAX_FILES)

    const analyzer = new StaticAnalyzer()
    const embedder = new EmbeddingService()
    const hasGemini = Boolean(process.env.GEMINI_API_KEY)
    const genAI = hasGemini ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY as string) : null
    const gemini = genAI ? genAI.getGenerativeModel({ model: 'gemini-1.5-flash', generationConfig: { responseMimeType: 'application/json' } as any }) : null

    const results: any[] = []

    for (const filename of supported) {
      const lang = detectLanguage(filename)
      const content = await gh.getFileContent(owner, repo, filename, headSha)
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

      results.push({ filename, language: lang, findings: analysis.findings, metrics: analysis.metrics, suggestions })
    }

    return NextResponse.json({ compare: { base: baseRef, head: headRef, headSha }, results })
  } catch (e: any) {
    const status = e?.status || e?.response?.status
    if (status === 404) return NextResponse.json({ error: 'Comparison not found. Check base/head refs and token access.' }, { status: 404 })
    console.error('analyze-compare error', e)
    return NextResponse.json({ error: e?.message || 'Internal error' }, { status: 500 })
  }
}
