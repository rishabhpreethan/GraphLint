"use client"

import { useRef, useState } from 'react'
import { CompareIcon, FolderIcon, GitPullRequestIcon, RepoIcon } from '@/components/Icons'
import SeverityDonut from '@/components/graphs/SeverityDonut'
import { toSarif } from '@/lib/analysis/adapters'
import DependencyGraph from '@/components/graphs/DependencyGraph'
import RiskScores from '@/components/graphs/RiskScores'
import CallGraph from '@/components/graphs/CallGraph'
import ControlFlow from '@/components/graphs/ControlFlow'

type AnalysisResult = {
  pr?: { number: number; title: string; head: string }
  repo?: { branch: string; head: string }
  compare?: { base: string; head: string; headSha: string }
  local?: { fileCount: number }
  results: Array<{
    filename: string
    language: string
    findings: any[]
    metrics: { cyclomaticComplexity: number; linesOfCode: number; maintainabilityIndex: number }
    suggestions: any[]
  }>
}

type Severity = 'critical' | 'high' | 'medium' | 'low'

export default function AnalyzePage() {
  const [mode, setMode] = useState<'pr' | 'repo' | 'compare' | 'local'>('pr')
  const [repoFullName, setRepoFullName] = useState("")
  const [pullNumber, setPullNumber] = useState<number | "">("")
  const [token, setToken] = useState("")
  const [branch, setBranch] = useState("")
  const [baseRef, setBaseRef] = useState("")
  const [headRef, setHeadRef] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [data, setData] = useState<AnalysisResult | null>(null)
  const [search, setSearch] = useState("")
  const [activeTab, setActiveTab] = useState<'lint' | 'graphs'>('lint')
  // finding context state
  const [contextOpen, setContextOpen] = useState<Record<string, Record<number, boolean>>>({})
  const [contextLoading, setContextLoading] = useState<Record<string, Record<number, boolean>>>({})
  const [findingContext, setFindingContext] = useState<Record<string, Record<number, { snippet: string; startLine: number; endLine: number }>>>({})
  const [genLoading, setGenLoading] = useState<Record<string, Record<number, boolean>>>({})
  // suggestion context state
  const [contextOpenSug, setContextOpenSug] = useState<Record<string, Record<number, boolean>>>({})
  const [contextLoadingSug, setContextLoadingSug] = useState<Record<string, Record<number, boolean>>>({})
  const [suggestionContext, setSuggestionContext] = useState<Record<string, Record<number, { snippet: string; startLine: number; endLine: number }>>>({})
  const [diffOpenSug, setDiffOpenSug] = useState<Record<string, Record<number, boolean>>>({})
  const [applyLoading, setApplyLoading] = useState<Record<string, Record<number, boolean>>>({})
  const [onlyWithSuggestions, setOnlyWithSuggestions] = useState(false)
  const [severityFilter, setSeverityFilter] = useState<Record<Severity, boolean>>({
    critical: true,
    high: true,
    medium: true,
    low: true,
  })
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [codeQuery, setCodeQuery] = useState<Record<string, string>>({})
  const [codeHits, setCodeHits] = useState<Record<string, Array<{ line: number; snippet: string }>>>({})
  const [codeLoading, setCodeLoading] = useState<Record<string, boolean>>({})
  const [prUrl, setPrUrl] = useState("")
  const [openPRs, setOpenPRs] = useState<Array<{ number: number; title: string }>>([])
  const [prsLoading, setPrsLoading] = useState(false)
  const [localFiles, setLocalFiles] = useState<File[]>([])
  const [localContents, setLocalContents] = useState<Record<string, string>>({})
  const [useLocalAISuggestions, setUseLocalAISuggestions] = useState(false)
  const [localGeminiKey, setLocalGeminiKey] = useState("")
  const [pdfLoading, setPdfLoading] = useState(false)
  const pdfContainerRef = useRef<HTMLDivElement | null>(null)

  const onAnalyze = async () => {
    setLoading(true)
    setError(null)
    setData(null)
    try {
      if (mode === 'local') {
        if (!localFiles.length) throw new Error('Please select files or a folder to analyze')
        const { StaticAnalyzer } = await import('@/lib/analysis/static-analyzer')
        const analyzer = new StaticAnalyzer()
        const supportedExt = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.cjs', '.py', '.json', '.md']
        const MAX_FILE_SIZE_BYTES = 200 * 1024
        const results: AnalysisResult['results'] = []
        const contents: Record<string, string> = {}

        const loadJSZip = (): Promise<any> => new Promise((resolve, reject) => {
          if (typeof window !== 'undefined' && (window as any).JSZip) return resolve((window as any).JSZip)
          const s = document.createElement('script')
          s.src = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js'
          s.async = true
          s.onload = () => resolve((window as any).JSZip)
          s.onerror = () => reject(new Error('Failed to load JSZip'))
          document.body.appendChild(s)
        })

        // Build a list of virtual files {name, text}
        const virtualFiles: Array<{ name: string; text: string; size: number }> = []
        const zipFiles = localFiles.filter(f => f.name.toLowerCase().endsWith('.zip'))
        const regularFiles = localFiles.filter(f => !f.name.toLowerCase().endsWith('.zip'))
        if (zipFiles.length) {
          const JSZip = await loadJSZip()
          for (const z of zipFiles) {
            const zip = await JSZip.loadAsync(z)
            const entries = Object.values(zip.files) as any[]
            for (const entry of entries) {
              if (entry.dir) continue
              const lower = entry.name.toLowerCase()
              if (!supportedExt.some(ext => lower.endsWith(ext))) continue
              const text: string = await entry.async('text')
              const size = text.length
              if (size > MAX_FILE_SIZE_BYTES) continue
              virtualFiles.push({ name: entry.name, text, size })
            }
          }
        }
        for (const f of regularFiles) {
          const name = f.webkitRelativePath || f.name
          const lower = name.toLowerCase()
          if (!supportedExt.some(ext => lower.endsWith(ext))) continue
          if (f.size > MAX_FILE_SIZE_BYTES) continue
          const text = await f.text()
          virtualFiles.push({ name, text, size: f.size })
        }

        // Analyze virtual files
        for (const vf of virtualFiles) {
          contents[vf.name] = vf.text
          const lower = vf.name.toLowerCase()
          const lang = lower.endsWith('.ts') || lower.endsWith('.tsx') ? 'typescript' : lower.endsWith('.py') ? 'python' : 'javascript'
          const analysis = await analyzer.analyzeCode(vf.text, vf.name, lang)
          let suggestions: any[] = []
          if (useLocalAISuggestions && localGeminiKey) {
            try {
              suggestions = await generateAISuggestions(localGeminiKey, vf.text, analysis.findings, vf.name)
            } catch {}
          }
          results.push({ filename: vf.name, language: lang, findings: analysis.findings, metrics: analysis.metrics, suggestions })
        }
        setLocalContents(contents)
        setData({ local: { fileCount: results.length }, results })
      } else {
        const endpoint = mode === 'pr' ? '/api/analyze-pr' : mode === 'repo' ? '/api/analyze-repo' : '/api/analyze-compare'
        const payload = mode === 'pr'
          ? { repoFullName, pullNumber: Number(pullNumber), token }
          : mode === 'repo'
            ? { repoFullName, token, branch: branch || undefined, includeAISuggestions: false }
            : { repoFullName, token, baseRef, headRef }

        // 30s timeout to prevent infinite loading on network/API slowness
        const controller = new AbortController()
        const t = setTimeout(() => controller.abort(), 30000)
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          signal: controller.signal,
        }).finally(() => clearTimeout(t))
        const json = await res.json()
        if (!res.ok) throw new Error(json.error || 'Failed to analyze')
        setData(json as AnalysisResult)
      }
    } catch (e: any) {
      setError(e?.message || 'Unexpected error')
    } finally {
      setLoading(false)
    }
  }

  // Fetch full file content (local or remote)
  const getFileContent = async (filename: string): Promise<string> => {
    if (mode === 'local') return localContents[filename] || ''
    const [owner, repo] = repoFullName.split('/')
    const ref = data?.pr?.head || data?.repo?.head || data?.compare?.headSha || ''
    if (!owner || !repo || !ref) return ''
    const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${encodeURIComponent(filename)}?ref=${encodeURIComponent(ref)}`, {
      headers: { Authorization: `token ${token}` }
    })
    if (!res.ok) return ''
    const j = await res.json()
    try { return atob(j.content || '') } catch { return '' }
  }

  // Helpers for rendering unified diffs between current snippet and suggested code
  const stripLineNums = (snippet: string) => snippet.split('\n').map(l => l.replace(/^\s*\d+\s\s/, ''))
  const renderUnifiedDiff = (currentSnippet: string, suggestedCode: string) => {
    const a = stripLineNums(currentSnippet)
    const b = suggestedCode.replace(/\r\n/g, '\n').split('\n')
    const max = Math.max(a.length, b.length)
    const rows: Array<{ type: 'ctx' | 'add' | 'del'; text: string }> = []
    for (let i = 0; i < max; i++) {
      const la = a[i]
      const lb = b[i]
      if (la === undefined && lb !== undefined) rows.push({ type: 'add', text: lb })
      else if (lb === undefined && la !== undefined) rows.push({ type: 'del', text: la })
      else if (la !== lb) {
        if (la !== undefined) rows.push({ type: 'del', text: la })
        if (lb !== undefined) rows.push({ type: 'add', text: lb })
      } else {
        rows.push({ type: 'ctx', text: la || '' })
      }
    }
    return (
      <pre className="text-xs overflow-auto bg-gray-900 text-gray-100 p-2 rounded">
        {rows.map((r, i) => (
          <div key={i} className={r.type === 'add' ? 'bg-green-900/40' : r.type === 'del' ? 'bg-red-900/40' : ''}>
            <code>{`${r.type === 'add' ? '+' : r.type === 'del' ? '-' : ' '} ${r.text}`}</code>
          </div>
        ))}
      </pre>
    )
  }

  // Generate one AI suggestion for a specific finding on demand
  const generateSuggestionForFinding = async (filename: string, f: any, idx: number) => {
    if (!data) return
    setGenLoading(prev => ({ ...prev, [filename]: { ...(prev[filename]||{}), [idx]: true } }))
    try {
      let suggestion: any | null = null
      if (mode === 'local') {
        // Client-side using local Gemini key if available
        const code = localContents[filename] || ''
        if (!useLocalAISuggestions || !localGeminiKey || !code) throw new Error('Enable Local AI and provide Gemini API key')
        const list = await generateAISuggestions(localGeminiKey, code, [f], filename)
        suggestion = list?.[0] || null
        if (suggestion) suggestion.file = filename
      } else {
        // Server API: use repo/pr/compare ref
        const ref = data?.pr?.head || data?.repo?.head || data?.compare?.headSha || ''
        if (!repoFullName || !token || !ref) throw new Error('Missing repo/token/ref')
        const res = await fetch('/api/generate-suggestion', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ repoFullName, token, filename, ref, finding: f }),
        })
        const j = await res.json()
        if (!res.ok) throw new Error(j.error || 'Failed to generate suggestion')
        suggestion = j.suggestion
      }

      if (!suggestion) throw new Error('No suggestion generated')

      // Append to that file's suggestions
      setData(prev => {
        if (!prev) return prev
        const next = { ...prev, results: prev.results.map(r => {
          if (r.filename !== filename) return r
          return { ...r, suggestions: [...(r.suggestions || []), suggestion] }
        }) }
        return next as any
      })
    } catch (e: any) {
      alert(e?.message || 'Failed to generate suggestion')
    } finally {
      setGenLoading(prev => ({ ...prev, [filename]: { ...(prev[filename]||{}), [idx]: false } }))
    }
  }

  // Load surrounding code for a finding
  const loadFindingContext = async (filename: string, f: any, idx: number) => {
    setContextLoading(prev => ({ ...prev, [filename]: { ...(prev[filename]||{}), [idx]: true } }))
    try {
      const content = await getFileContent(filename)
      if (!content) {
        setFindingContext(prev => ({ ...prev, [filename]: { ...(prev[filename]||{}), [idx]: { snippet: 'Unable to load file content', startLine: 0, endLine: 0 } } }))
        return
      }
      const lines = content.split(/\r?\n/)
      const lineNum = typeof f.line === 'number' && f.line > 0 ? f.line : 1
      const start = Math.max(1, lineNum - 3)
      const end = Math.min(lines.length, (typeof f.endLine === 'number' && f.endLine>0 ? f.endLine : lineNum) + 3)
      const numbered = lines.slice(start-1, end).map((ln, i) => `${start + i}  ${ln}`).join('\n')
      setFindingContext(prev => ({ ...prev, [filename]: { ...(prev[filename]||{}), [idx]: { snippet: numbered, startLine: start, endLine: end } } }))
    } finally {
      setContextLoading(prev => ({ ...prev, [filename]: { ...(prev[filename]||{}), [idx]: false } }))
    }
  }

  // Load surrounding code for a suggestion
  const loadSuggestionContext = async (filename: string, s: any, idx: number) => {
    setContextLoadingSug(prev => ({ ...prev, [filename]: { ...(prev[filename]||{}), [idx]: true } }))
    try {
      const content = await getFileContent(filename)
      if (!content) {
        setSuggestionContext(prev => ({ ...prev, [filename]: { ...(prev[filename]||{}), [idx]: { snippet: 'Unable to load file content', startLine: 0, endLine: 0 } } }))
        return
      }
      const lines = content.split(/\r?\n/)
      const lineNum = typeof s.line === 'number' && s.line > 0 ? s.line : 1
      const start = Math.max(1, lineNum - 3)
      const end = Math.min(lines.length, (typeof s.endLine === 'number' && s.endLine>0 ? s.endLine : lineNum) + 3)
      const numbered = lines.slice(start-1, end).map((ln, i) => `${start + i}  ${ln}`).join('\n')
      setSuggestionContext(prev => ({ ...prev, [filename]: { ...(prev[filename]||{}), [idx]: { snippet: numbered, startLine: start, endLine: end } } }))
    } finally {
      setContextLoadingSug(prev => ({ ...prev, [filename]: { ...(prev[filename]||{}), [idx]: false } }))
    }
  }

  // Apply a suggestion by committing a patch to GitHub
  const applySuggestion = async (filename: string, s: any, idx: number) => {
    try {
      if (!repoFullName || !token) throw new Error('Missing repo or token')
      const ref = data?.pr?.head || data?.repo?.head || data?.compare?.headSha || ''
      if (!ref) throw new Error('Missing reference for commit')
      if (!s?.suggestedCode) throw new Error('No suggestedCode found on suggestion')

      // Get the actual branch name, not the commit SHA
      const branchName = data?.repo?.branch || data?.compare?.head || data?.pr?.head || 'main'

      setApplyLoading(prev => ({ ...prev, [filename]: { ...(prev[filename]||{}), [idx]: true } }))
      const ctx = suggestionContext[filename]?.[idx]
      const startLine = typeof s.startLine === 'number' ? s.startLine : (typeof s.line === 'number' ? s.line : (ctx?.startLine || 1))
      const endLine = typeof s.endLine === 'number' ? s.endLine : (typeof s.line === 'number' ? s.line : (ctx?.endLine || startLine))

      const res = await fetch('/api/apply-suggestion', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repoFullName,
          token,
          filename,
          baseRef: ref,
          targetBranch: branchName,
          startLine,
          endLine,
          suggestedCode: s.suggestedCode,
          commitMessage: `Apply suggestion: ${s.type || 'Improvement'} in ${filename}`,
        }),
      })
      const j = await res.json()
      if (!res.ok) throw new Error(j.error || 'Failed to apply suggestion')
      alert(`Committed change. Commit: ${j.commit || 'unknown'}`)
    } catch (e: any) {
      alert(e?.message || 'Apply failed')
    } finally {
      setApplyLoading(prev => ({ ...prev, [filename]: { ...(prev[filename]||{}), [idx]: false } }))
    }
  }

  const parsePrUrl = (url: string) => {
    try {
      const u = new URL(url)
      const parts = u.pathname.split('/').filter(Boolean)
      // expected: /owner/repo/pull/123
      const idx = parts.findIndex(p => p === 'pull')
      if (idx >= 2 && parts[idx + 1]) {
        const owner = parts[idx - 2]
        const repo = parts[idx - 1]
        const num = Number(parts[idx + 1])
        if (owner && repo && Number.isFinite(num)) {
          setRepoFullName(`${owner}/${repo}`)
          setPullNumber(num)
          return true
        }
      }
    } catch {}
    return false
  }

  const loadOpenPRs = async () => {
    setOpenPRs([])
    if (!repoFullName || !token) return
    const [owner, repo] = repoFullName.split('/')
    if (!owner || !repo) return
    try {
      setPrsLoading(true)
      const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/pulls?state=open&per_page=20`, {
        headers: { Authorization: `token ${token}` },
        cache: 'no-store',
      })
      if (!res.ok) throw new Error(`Failed to load PRs (${res.status})`)
      const list = await res.json()
      const mapped = (list as any[]).map(pr => ({ number: pr.number as number, title: pr.title as string }))
      setOpenPRs(mapped)
    } catch (e) {
      setOpenPRs([])
    } finally {
      setPrsLoading(false)
    }
  }

  const countsBySeverity = (r: any) => {
    const counts: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0 }
    r.findings?.forEach((f: any) => {
      const k = String(f.severity || '').toLowerCase() as Severity
      if (k in counts) counts[k]++
    })
    return counts
  }

  const overallSummary = () => {
    if (!data) return { files: 0, counts: { critical: 0, high: 0, medium: 0, low: 0 }, suggestions: 0 }
    const counts: Record<Severity, number> = { critical: 0, high: 0, medium: 0, low: 0 }
    let suggestions = 0
    data.results.forEach(r => {
      r.findings?.forEach((f: any) => {
        const k = String(f.severity || '').toLowerCase() as Severity
        if (k in counts) counts[k]++
      })
      suggestions += r.suggestions?.length || 0
    })
    return { files: data.results.length, counts, suggestions }
  }

  const toggleCollapsed = (filename: string) => {
    setCollapsed(prev => ({ ...prev, [filename]: !prev[filename] }))
  }

  const copyText = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text)
      alert('Copied to clipboard')
    } catch {}
  }

  const searchInFile = async (filename: string) => {
    if (!data) return
    const query = (codeQuery[filename] || '').trim()
    if (!query) return
    const [owner, repo] = repoFullName.split('/')
    if (!owner || !repo) return
    try {
      setCodeLoading(prev => ({ ...prev, [filename]: true }))
      let content = ''
      if (mode === 'local') {
        content = localContents[filename] || ''
      } else {
        const ref = data.pr?.head || data.repo?.head || data.compare?.headSha || ''
        if (!ref) throw new Error('Missing reference for content fetch')
        const res = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${encodeURIComponent(filename)}?ref=${encodeURIComponent(ref)}`, {
          headers: { Authorization: `token ${token}` }
        })
        if (!res.ok) throw new Error(`GitHub content fetch failed (${res.status})`)
        const j = await res.json()
        content = atob(j.content || '')
      }
      const lines = content.split(/\r?\n/)
      const q = query.toLowerCase()
      const matches: Array<{ line: number; snippet: string }> = []
      lines.forEach((ln, idx) => {
        if (ln.toLowerCase().includes(q)) {
          const start = Math.max(0, idx - 1)
          const end = Math.min(lines.length, idx + 2)
          const snippet = lines.slice(start, end).join('\n')
          matches.push({ line: idx + 1, snippet })
        }
      })
      setCodeHits(prev => ({ ...prev, [filename]: matches.slice(0, 10) }))
    } catch (e) {
      setCodeHits(prev => ({ ...prev, [filename]: [] }))
    } finally {
      setCodeLoading(prev => ({ ...prev, [filename]: false }))
    }
  }

  const onPublish = async (bodyText: string, comments: Array<{ path: string; line: number; body: string }>) => {
    try {
      const res = await fetch('/api/publish', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ repoFullName, pullNumber: Number(pullNumber), token, bodyText, comments }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to publish')
      alert('Published review to GitHub')
    } catch (e: any) {
      alert(e?.message || 'Publish failed')
    }
  }

  const collectInlineComments = () => {
    if (!data) return []
    const comments: Array<{ path: string; line: number; body: string }> = []
    data.results.forEach(r => {
      r.suggestions.forEach((s: any) => {
        if (s.line && s.file && typeof s.line === 'number') {
          const body = `${s.type?.toUpperCase?.() || 'IMPROVEMENT'}: ${s.message}\n\n${s.explanation || ''}\n\nSuggested:\n\n\n${s.suggestedCode || ''}`
          comments.push({ path: s.file, line: s.line, body })
        }
      })
    })
    return comments.slice(0, 20)
  }

  const toggleSeverity = (key: Severity) => {
    setSeverityFilter(prev => ({ ...prev, [key]: !prev[key] }))
  }

  const exportJSON = () => {
    if (!data) return
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    const name = data.pr
      ? `analysis-pr-${data.pr.number}.json`
      : data.repo
      ? `analysis-repo-${data.repo.branch}.json`
      : data.compare
      ? `analysis-compare-${data.compare.base}-${data.compare.head}.json`
      : data.local
      ? `analysis-local-${Date.now()}.json`
      : 'analysis.json'
    a.download = name
    a.click()
    URL.revokeObjectURL(url)
  }

  const exportSarif = () => {
    if (!data) return
    const sarif = toSarif((data as any))
    const blob = new Blob([JSON.stringify(sarif, null, 2)], { type: 'application/sarif+json' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    const name = data.pr
      ? `analysis-pr-${data.pr.number}.sarif`
      : data.repo
      ? `analysis-repo-${data.repo.branch}.sarif`
      : data.compare
      ? `analysis-compare-${data.compare.base}-${data.compare.head}.sarif`
      : data.local
      ? `analysis-local-${Date.now()}.sarif`
      : 'analysis.sarif'
    a.download = name
    a.click()
    URL.revokeObjectURL(url)
  }

  // Local AI suggestions using Gemini (client-side, with user-provided API key)
  const generateAISuggestions = async (apiKey: string, code: string, findings: any[], filename: string) => {
    const prompt = `You are reviewing a single source file named ${filename}. Based on the code and the static findings provided, propose up to 5 actionable improvements. For each improvement, output a short title (type), a one-sentence message, an optional explanation, and a small suggested code snippet if relevant. Prefer security, performance, and maintainability.`
    const contents = [
      {
        role: 'user',
        parts: [
          { text: prompt },
          { text: `\n\nFindings (JSON):\n${JSON.stringify(findings).slice(0, 100000)}` },
          { text: `\n\nCode:\n\n${code.slice(0, 120000)}` }
        ]
      }
    ]
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-pro:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents })
    })
    if (!res.ok) throw new Error(`Gemini API error ${res.status}`)
    const j = await res.json()
    const text = j.candidates?.[0]?.content?.parts?.map((p: any) => p.text).join('\n') || ''
    // Simple heuristic parsing into suggestion objects
    const lines = text.split(/\r?\n/).filter((l: string) => l.trim())
    const suggestions: any[] = []
    let current: any = null
    for (const l of lines) {
      if (/^[-*]\s/.test(l) || /^[0-9]+[).]\s/.test(l)) {
        if (current) suggestions.push(current)
        current = { type: 'improvement', message: l.replace(/^[-*0-9).\s]+/, '').trim() }
      } else if (/^```/.test(l)) {
        if (current) {
          if (!current.suggestedCode) current.suggestedCode = ''
          current.suggestedCode += '\n'
        }
      } else if (current) {
        if (!current.explanation) current.explanation = ''
        current.explanation += (current.explanation ? '\n' : '') + l
      }
    }
    if (current) suggestions.push(current)
    return suggestions.slice(0, 5)
  }

  // Dynamically load html2pdf.js from CDN and export a nicely formatted PDF mirroring the Markdown content
  const loadHtml2Pdf = (): Promise<any> => {
    return new Promise((resolve, reject) => {
      if (typeof window !== 'undefined' && (window as any).html2pdf) {
        resolve((window as any).html2pdf)
        return
      }
      const script = document.createElement('script')
      script.src = 'https://unpkg.com/html2pdf.js@0.10.1/dist/html2pdf.bundle.min.js'
      script.async = true
      script.onload = () => resolve((window as any).html2pdf)
      script.onerror = () => reject(new Error('Failed to load html2pdf.js'))
      document.body.appendChild(script)
    })
  }

  const exportPDF = async () => {
    if (!data) return
    try {
      setPdfLoading(true)
      const html2pdf = await loadHtml2Pdf()
      // Build simple HTML content from current data (mirrors exportMarkdown)
      const header = data.pr
        ? `PR #${data.pr.number}: ${data.pr.title}`
        : data.repo
        ? `Repo: ${repoFullName} @ ${data.repo.branch}`
        : data.compare
        ? `Compare: ${data.compare.base}...${data.compare.head}`
        : 'Local Analysis'
      const sum = overallSummary()
      const container = pdfContainerRef.current || document.createElement('div')
      container.innerHTML = `
        <div style="font-family: Inter, Arial, sans-serif; color: #111;">
          <h1 style="font-size: 22px; margin: 0 0 12px;">AI Code Analysis Report</h1>
          <div><strong>Context:</strong> ${header}</div>
          <div><strong>Files analyzed:</strong> ${sum.files}</div>
          <div><strong>Findings:</strong> critical=${sum.counts.critical}, high=${sum.counts.high}, medium=${sum.counts.medium}, low=${sum.counts.low}</div>
          <div><strong>Suggestions:</strong> ${sum.suggestions}</div>
          <hr style="margin: 12px 0;" />
          ${data.results.map((r) => `
            <div style=\"page-break-inside: avoid; margin: 10px 0 16px;\">
              <h2 style=\"font-size: 16px; margin: 0 0 6px;\">${r.filename}</h2>
              <div style=\"font-size: 12px; color: #444; margin-bottom: 6px;\">
                Language: ${r.language} | LOC: ${r.metrics?.linesOfCode ?? '-'} | CC: ${r.metrics?.cyclomaticComplexity ?? '-'}
              </div>
              ${r.findings?.length ? `
                <div style=\"margin: 6px 0 4px; font-weight: 600;\">Findings (${r.findings.length})</div>
                <ul style=\"padding-left: 18px; font-size: 12px;\">
                  ${r.findings.slice(0, 50).map((f: any) => `<li>[${f.severity}] ${f.type} (${f.rule}) ${f.message}${f.line ? ` (line ${f.line})` : ''}</li>`).join('')}
                </ul>
              ` : ''}
              ${r.suggestions?.length ? `
                <div style=\"margin: 8px 0 4px; font-weight: 600;\">Suggestions (${r.suggestions.length})</div>
                <ul style=\"padding-left: 18px; font-size: 12px;\">
                  ${r.suggestions.slice(0, 20).map((s: any) => `
                    <li>
                      <div><strong>${(s.type?.toUpperCase?.() || 'IMPROVEMENT')}</strong>: ${s.message}</div>
                      ${s.explanation ? `<div style=\\\"color:#444\\\">Explanation: ${s.explanation}</div>` : ''}
                      ${s.suggestedCode ? `<pre style=\\\"white-space: pre-wrap; background: #f6f8fa; padding: 8px; border-radius: 4px;\\\">${(s.suggestedCode || '')
                        .toString()
                        .replace(/&/g, '&amp;')
                        .replace(/</g, '&lt;')
                        .replace(/>/g, '&gt;')}</pre>` : ''}
                    </li>
                  `).join('')}
                </ul>
              ` : ''}
            </div>
          `).join('')}
        </div>
      `
      const opt = {
        margin:       [10, 10, 10, 10],
        filename:     (data.pr
          ? `analysis-pr-${data.pr.number}.pdf`
          : data.repo
          ? `analysis-repo-${data.repo.branch}.pdf`
          : data.compare
          ? `analysis-compare-${data.compare.base}-${data.compare.head}.pdf`
          : `analysis-local-${Date.now()}.pdf`),
        image:        { type: 'jpeg', quality: 0.98 },
        html2canvas:  { scale: 2, useCORS: true },
        jsPDF:        { unit: 'mm', format: 'a4', orientation: 'portrait' as const }
      }
      await html2pdf().from(container).set(opt).save()
    } catch (e: any) {
      alert(e?.message || 'Failed to export PDF')
    } finally {
      setPdfLoading(false)
    }
  }

  const exportMarkdown = () => {
    if (!data) return
    const header = data.pr
      ? `PR #${data.pr.number}: ${data.pr.title}`
      : data.repo
      ? `Repo: ${repoFullName} @ ${data.repo.branch}`
      : data.compare
      ? `Compare: ${data.compare.base}...${data.compare.head}`
      : 'Local Analysis'
    const sum = overallSummary()
    const lines: string[] = []
    lines.push(`# AI Code Analysis Report`)
    lines.push(`\n**Context:** ${header}`)
    lines.push(`\n**Files analyzed:** ${sum.files}`)
    lines.push(`\n**Findings:** critical=${sum.counts.critical}, high=${sum.counts.high}, medium=${sum.counts.medium}, low=${sum.counts.low}`)
    lines.push(`\n**Suggestions:** ${sum.suggestions}`)
    lines.push(`\n---\n`)
    data.results.forEach((r) => {
      lines.push(`\n## ${r.filename}`)
      lines.push(`Language: ${r.language} | LOC: ${r.metrics?.linesOfCode ?? '-'} | CC: ${r.metrics?.cyclomaticComplexity ?? '-'}`)
      if (r.findings?.length) {
        lines.push(`\n### Findings (${r.findings.length})`)
        r.findings.slice(0, 50).forEach((f: any) => {
          lines.push(`- [${f.severity}] ${f.type} (${f.rule}) ${f.message}${f.line ? ` (line ${f.line})` : ''}`)
        })
      }
      if (r.suggestions?.length) {
        lines.push(`\n### Suggestions (${r.suggestions.length})`)
        r.suggestions.slice(0, 20).forEach((s: any) => {
          lines.push(`- ${s.type?.toUpperCase?.() || 'IMPROVEMENT'}: ${s.message}`)
          if (s.explanation) lines.push(`  - Explanation: ${s.explanation}`)
          if (s.suggestedCode) lines.push(`\n\n\`\`\`\n${s.suggestedCode}\n\`\`\`\n`)
        })
      }
    })
    const blob = new Blob([lines.join('\n')], { type: 'text/markdown' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'analysis-report.md'
    a.click()
    URL.revokeObjectURL(url)
  }

  const filteredResults = () => {
    if (!data) return [] as AnalysisResult["results"]
    const q = search.trim().toLowerCase()
    return data.results
      .filter(r => {
        // severity filter applies if there is at least one finding of allowed severity
        const hasAllowedFinding = r.findings.some((f: any) => {
          const sev = String(f.severity || '').toLowerCase() as Severity
          return !!severityFilter[sev]
        })
        if (!hasAllowedFinding && Object.values(severityFilter).some(Boolean)) return false

        if (onlyWithSuggestions && (!r.suggestions || r.suggestions.length === 0)) return false

        if (!q) return true

        const inFilename = r.filename.toLowerCase().includes(q)
        const inFindings = r.findings?.some((f: any) =>
          (f.rule + ' ' + f.message).toLowerCase().includes(q)
        )
        const inSuggestions = r.suggestions?.some((s: any) =>
          (s.type + ' ' + s.message + ' ' + (s.explanation || '')).toLowerCase().includes(q)
        )
        return inFilename || inFindings || inSuggestions
      })
  }

  return (
    <div className="p-2">
      <div className="max-w-5xl mx-auto">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-white mb-4 tracking-tight">GraphLint Analyzer</h1>

        <div className="pixel-card p-4 space-y-3 mb-6">
          {/* Mode selector */}
          <div className="flex flex-wrap gap-2">
            {(['pr','repo','compare','local'] as const).map(m => {
              const selected = mode === m
              const common = 'inline-flex items-center justify-center h-9 w-9 rounded-full focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-blue-500'
              const cls = selected
                ? `${common} pixel-button`
                : `${common} border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-800`
              const label = m === 'pr' ? 'Pull Request mode' : m === 'repo' ? 'Repository mode' : m === 'compare' ? 'Compare mode' : 'Local mode'
              return (
                <button
                  key={m}
                  aria-label={label}
                  title={label}
                  className={cls}
                  onClick={() => setMode(m)}
                >
                  {m === 'pr' ? (
                    <GitPullRequestIcon className="h-5 w-5" />
                  ) : m === 'repo' ? (
                    <RepoIcon className="h-5 w-5" />
                  ) : m === 'compare' ? (
                    <CompareIcon className="h-5 w-5" />
                  ) : (
                    <FolderIcon className="h-5 w-5" />
                  )}
                </button>
              )
            })}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {mode !== 'local' && (
              <input
                className="w-full px-3 py-2 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                placeholder="owner/repo"
                value={repoFullName}
                onChange={(e) => setRepoFullName(e.target.value)}
              />
            )}
            {mode === 'pr' && (
              <input
                className="w-full px-3 py-2 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                placeholder="PR number"
                inputMode="numeric"
                value={pullNumber}
                onChange={(e) => setPullNumber(e.target.value ? Number(e.target.value) : "")}
              />
            )}
            {mode === 'repo' && (
              <input
                className="w-full px-3 py-2 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                placeholder="Branch (optional, defaults to default branch)"
                value={branch}
                onChange={(e) => setBranch(e.target.value)}
              />
            )}
            {mode === 'compare' && (
              <div className="grid grid-cols-2 gap-3">
                <input
                  className="w-full px-3 py-2 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                  placeholder="Base ref (e.g., main)"
                  value={baseRef}
                  onChange={(e) => setBaseRef(e.target.value)}
                />
                <input
                  className="w-full px-3 py-2 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                  placeholder="Head ref (e.g., feature-branch)"
                  value={headRef}
                  onChange={(e) => setHeadRef(e.target.value)}
                />
              </div>
            )}
            {mode === 'local' && (
              <div className="grid grid-cols-1 gap-3 md:col-span-2">
                <input
                  type="file"
                  multiple
                  // @ts-ignore - webkitdirectory is supported in Chromium/WebKit
                  webkitdirectory=""
                  directory=""
                  className="w-full px-3 py-2 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                  onChange={(e) => setLocalFiles(Array.from(e.target.files || []))}
                />
                <p className="text-xs text-gray-600 dark:text-gray-300">Select a folder, multiple files, or include a .zip. Supported: .ts, .tsx, .js, .jsx, .mjs, .cjs, .py, .json, .md (max 200KB per file).</p>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={useLocalAISuggestions} onChange={() => setUseLocalAISuggestions(v => !v)} />
                  Generate AI suggestions (Gemini)
                </label>
                {useLocalAISuggestions && (
                  <input
                    className="w-full px-3 py-2 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                    placeholder="Gemini API Key (used locally, not stored)"
                    value={localGeminiKey}
                    onChange={(e) => setLocalGeminiKey(e.target.value)}
                  />
                )}
              </div>
            )}
            {mode !== 'local' && (
              <input
                className="w-full px-3 py-2 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                placeholder="GitHub Personal Access Token"
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
            )}
          </div>
          {mode === 'pr' && (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <input
                  className="w-full px-3 py-2 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 md:col-span-2"
                  placeholder="Paste PR URL (optional): https://github.com/owner/repo/pull/123"
                  value={prUrl}
                  onChange={(e) => setPrUrl(e.target.value)}
                  onBlur={() => { if (prUrl) parsePrUrl(prUrl) }}
                />
                <div className="flex gap-2">
                  <button className="px-3 py-2 rounded border border-gray-300 dark:border-gray-700" onClick={() => prUrl && parsePrUrl(prUrl)}>Parse URL</button>
                  <button className="px-3 py-2 rounded pixel-button text-white" onClick={loadOpenPRs} disabled={!repoFullName || !token || prsLoading}>
                    {prsLoading ? 'Loading PRs…' : 'Load Open PRs'}
                  </button>
                </div>
              </div>
              {openPRs.length > 0 && (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  <div className="md:col-span-2">
                    <label className="block text-xs text-gray-600 dark:text-gray-300 mb-1">Select an open PR</label>
                    <select
                      className="w-full px-3 py-2 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
                      onChange={(e) => setPullNumber(Number(e.target.value))}
                      value={pullNumber || ''}
                    >
                      <option value="" disabled>Select PR…</option>
                      {openPRs.map(pr => (
                        <option key={pr.number} value={pr.number}>#{pr.number} — {pr.title}</option>
                      ))}
                    </select>
                  </div>
                </div>
              )}
            </>
          )}
          {/* Filters */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <input
              className="w-full px-3 py-2 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
              placeholder="Search filename, finding, or suggestion"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <div className="flex items-center gap-3 text-sm text-gray-700 dark:text-gray-300">
              {(['critical','high','medium','low'] as Severity[]).map(level => (
                <label key={level} className="inline-flex items-center gap-1">
                  <input type="checkbox" checked={!!severityFilter[level]} onChange={() => toggleSeverity(level)} />
                  <span className="capitalize">{level}</span>
                </label>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
              <input type="checkbox" checked={onlyWithSuggestions} onChange={() => setOnlyWithSuggestions(v => !v)} />
              Only files with suggestions
            </label>
          </div>
          {/* Summary */}
          {data && (
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 pt-2">
              {(['critical','high','medium','low'] as Severity[]).map(level => (
                <div key={level} className="px-3 py-2 rounded border border-gray-300 dark:border-gray-700 text-xs">
                  <div className="uppercase tracking-wide text-gray-500">{level}</div>
                  <div className="text-lg font-semibold">{overallSummary().counts[level]}</div>
                </div>
              ))}
              <div className="px-3 py-2 rounded border border-gray-300 dark:border-gray-700 text-xs">
                <div className="uppercase tracking-wide text-gray-500">Suggestions</div>
                <div className="text-lg font-semibold">{overallSummary().suggestions}</div>
              </div>
            </div>
          )}

          <div className="flex items-center gap-3">
            <button
              className="pixel-button hover:opacity-95 text-white px-4 py-2 rounded disabled:opacity-50"
              onClick={onAnalyze}
              disabled={
                loading ||
                (mode!=='local' && (!repoFullName || !token)) ||
                (mode==='pr' && !pullNumber) ||
                (mode==='compare' && (!baseRef || !headRef)) ||
                (mode==='local' && localFiles.length===0)
              }
            >
              {loading ? 'Analyzing…' : 'Analyze'}
            </button>
            {data?.pr && (
              <button
                className="pixel-button-secondary hover:opacity-95 text-white px-4 py-2 rounded"
                onClick={() => onPublish(`Automated review for PR #${data!.pr!.number}: ${data!.pr!.title}`, collectInlineComments())}
              >
                Publish Review
              </button>
            )}
            {data && (
              <button
                className="px-4 py-2 rounded border border-gray-300 dark:border-gray-700"
                onClick={exportJSON}
              >
                Export JSON
              </button>
            )}
            {data && (
              <button
                className="px-4 py-2 rounded border border-gray-300 dark:border-gray-700"
                onClick={exportMarkdown}
              >
                Export Markdown
              </button>
            )}
            {data && (
              <button
                className="px-4 py-2 rounded border border-gray-300 dark:border-gray-700"
                onClick={exportSarif}
              >
                Export SARIF
              </button>
            )}
            {data && (
              <button
                className="px-4 py-2 rounded border border-gray-300 dark:border-gray-700 disabled:opacity-50"
                onClick={exportPDF}
                disabled={pdfLoading}
              >
                {pdfLoading ? 'Exporting PDF…' : 'Export PDF'}
              </button>
            )}
          </div>
          {error && <p className="text-red-600 text-sm">{error}</p>}
        </div>

        {/* Loading skeletons */}
        {loading && (
          <div className="space-y-4">
            {/* Summary skeleton */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 pt-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="px-3 py-4 rounded border border-gray-200 dark:border-gray-800">
                  <div className="h-3 w-16 bg-gray-200 dark:bg-gray-800 animate-pulse mb-2" />
                  <div className="h-5 w-10 bg-gray-200 dark:bg-gray-800 animate-pulse" />
                </div>
              ))}
            </div>
            {/* File card skeletons */}
            {Array.from({ length: 5 }).map((_, i) => (
              <div key={i} className="pixel-card p-4">
                <div className="h-5 w-1/3 bg-gray-200 dark:bg-gray-800 animate-pulse mb-3" />
                <div className="h-3 w-1/2 bg-gray-200 dark:bg-gray-800 animate-pulse mb-4" />
                <div className="space-y-2">
                  {Array.from({ length: 3 }).map((__, j) => (
                    <div key={j} className="h-3 w-full bg-gray-200 dark:bg-gray-800 animate-pulse" />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}

        {data && !loading && (
          <>
            {/* Tabs */}
            <div className="mt-2 mb-2 border-b border-gray-200 dark:border-gray-800">
              <div className="flex gap-2">
                <button
                  className={`px-3 py-2 text-sm ${activeTab==='lint' ? 'pixel-button text-white rounded-t' : 'text-gray-700 dark:text-gray-300'}`}
                  onClick={() => setActiveTab('lint')}
                >
                  Lint
                </button>
                <button
                  className={`px-3 py-2 text-sm ${activeTab==='graphs' ? 'pixel-button text-white rounded-t' : 'text-gray-700 dark:text-gray-300'}`}
                  onClick={() => setActiveTab('graphs')}
                >
                  Graphs
                </button>
              </div>
            </div>

            {activeTab === 'graphs' && (
              <div className="pixel-card p-4 space-y-4">
                <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">Severity Distribution</h3>
                <SeverityDonut counts={overallSummary().counts as any} />
                <div className="mt-4">
                  <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100 mb-2">Top issue hotspots</h3>
                  <ul className="text-sm space-y-1">
                    {data.results
                      .map(r => ({
                        file: r.filename,
                        count: r.findings.filter((f: any) => ['critical','high','medium','low'].includes(String(f.severity||'').toLowerCase())).length,
                      }))
                      .sort((a,b) => b.count - a.count)
                      .slice(0, 5)
                      .map((it, idx) => (
                        <li key={idx} className="flex items-center justify-between border border-gray-200 dark:border-gray-800 rounded px-2 py-1">
                          <span className="truncate mr-2" title={it.file}>{it.file}</span>
                          <span className="text-xs text-gray-600 dark:text-gray-400">{it.count} issues</span>
                        </li>
                      ))}
                  </ul>
                </div>
                {/* New graphs */}
                <DependencyGraph data={data as any} />
                <RiskScores data={data as any} />
                <CallGraph data={data as any} />
                <ControlFlow data={data as any} />
                <div className="text-xs text-gray-500 dark:text-gray-400">More graphs coming soon: dependency/call graph, CFG, PR risk.</div>
              </div>
            )}

            {activeTab === 'lint' && (
              <div className="space-y-4">
                {filteredResults().map((r) => (
                  <div key={r.filename} className="pixel-card p-4">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <button
                          onClick={() => toggleCollapsed(r.filename)}
                          className="text-xs px-2 py-1 rounded border border-gray-300 dark:border-gray-700"
                        >
                          {collapsed[r.filename] ? 'Expand' : 'Collapse'}
                        </button>
                        <div className="text-sm font-semibold text-gray-800 dark:text-gray-100 truncate max-w-[60vw]" title={r.filename}>
                          {r.filename}
                        </div>
                      </div>
                    </div>

                    {!collapsed[r.filename] && (
                      <div className="mt-3 space-y-3">
                        <div className="flex items-center gap-1 text-[10px]">
                          {Object.entries(countsBySeverity(r)).map(([k,v]) => (
                            <span key={k} className={`px-1.5 py-0.5 rounded text-white ${v>0?'':'opacity-30'}`} style={{backgroundColor:
                              k==='critical'? '#b91c1c': k==='high'? '#dc2626': k==='medium'? '#f59e0b': '#10b981'}}>
                              {k[0].toUpperCase()+k.slice(1)}: {v}
                            </span>
                          ))}
                        </div>
                        <div>
                          <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">Findings</h3>
                          <ul className="space-y-1">
                            {r.findings.map((f: any, idx: number) => (
                              <li key={idx} className="text-sm text-gray-800 dark:text-gray-200">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="flex-1">
                                    <span className="px-1.5 py-0.5 mr-2 rounded text-white text-xs bg-gray-600">{f.severity}</span>
                                    <span className="font-semibold">{f.rule}</span>: {f.message}
                                    {typeof f.line === 'number' && <span className="ml-1 text-gray-500">(line {f.line}{typeof f.endLine === 'number' ? ` - ${f.endLine}` : ''})</span>}
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <button
                                      className="text-xs px-2 py-1 rounded border border-gray-300 dark:border-gray-700"
                                      onClick={async () => {
                                        setContextOpen(prev => ({ ...prev, [r.filename]: { ...(prev[r.filename]||{}), [idx]: !prev[r.filename]?.[idx] } }))
                                        const open = !contextOpen[r.filename]?.[idx]
                                        if (open && !findingContext[r.filename]?.[idx]) await loadFindingContext(r.filename, f, idx)
                                      }}
                                    >
                                      {contextOpen[r.filename]?.[idx] ? 'Hide code' : 'Show code'}
                                    </button>
                                    <button
                                      className="text-xs px-2 py-1 rounded border border-gray-300 dark:border-gray-700 disabled:opacity-50"
                                      disabled={!!genLoading[r.filename]?.[idx]}
                                      onClick={() => generateSuggestionForFinding(r.filename, f, idx)}
                                    >
                                      {genLoading[r.filename]?.[idx] ? 'Generating…' : 'Generate suggestion'}
                                    </button>
                                  </div>
                                </div>
                                {contextOpen[r.filename]?.[idx] && (
                                  <div className="mt-2">
                                    {contextLoading[r.filename]?.[idx] ? (
                                      <div className="text-xs text-gray-500">Loading…</div>
                                    ) : (
                                      <pre className="text-xs overflow-auto bg-gray-900 text-gray-100 p-2 rounded"><code>{findingContext[r.filename]?.[idx]?.snippet}</code></pre>
                                    )}
                                  </div>
                                )}
                              </li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <h3 className="text-sm font-medium text-gray-700 dark:text-gray-300 mb-2">AI Suggestions</h3>
                          <ul className="space-y-2">
                            {r.suggestions.map((s: any, idx: number) => (
                              <li key={idx} className="text-sm text-gray-800 dark:text-gray-200 border border-gray-200 dark:border-gray-800 rounded p-2">
                                <div className="font-semibold mb-1 flex items-center justify-between gap-2">
                                  <span>{(s.type || 'improvement').toUpperCase()}: {s.message}</span>
                                  {s.suggestedCode && (
                                    <button className="text-xs px-2 py-1 border rounded border-gray-300 dark:border-gray-600" onClick={() => copyText(s.suggestedCode)}>
                                      Copy code
                                    </button>
                                  )}
                                </div>
                                {s.explanation && <div className="text-xs text-gray-600 dark:text-gray-400 mb-2">{s.explanation}</div>}
                                {/* Current vs Suggested view */}
                                <div className="space-y-2">
                                  {typeof s.line === 'number' && (
                                    <div>
                                      <button
                                        className="text-xs px-2 py-1 rounded border border-gray-300 dark:border-gray-700"
                                        onClick={async () => {
                                          setContextOpenSug(prev => ({ ...prev, [r.filename]: { ...(prev[r.filename]||{}), [idx]: !prev[r.filename]?.[idx] } }))
                                          const open = !contextOpenSug[r.filename]?.[idx]
                                          if (open && !suggestionContext[r.filename]?.[idx]) await loadSuggestionContext(r.filename, s, idx)
                                        }}
                                      >
                                        {contextOpenSug[r.filename]?.[idx] ? 'Hide current code' : 'Show current code'}
                                      </button>
                                      {s.suggestedCode && (
                                        <button
                                          className="ml-2 text-xs px-2 py-1 rounded border border-gray-300 dark:border-gray-700"
                                          onClick={() => setDiffOpenSug(prev => ({ ...prev, [r.filename]: { ...(prev[r.filename]||{}), [idx]: !prev[r.filename]?.[idx] } }))}
                                        >
                                          {diffOpenSug[r.filename]?.[idx] ? 'Hide diff' : 'View diff'}
                                        </button>
                                      )}
                                      {contextOpenSug[r.filename]?.[idx] && (
                                        <div className="mt-2 grid grid-cols-1 md:grid-cols-2 gap-2">
                                          <div>
                                            <div className="text-xs text-gray-500 mb-1">Current</div>
                                            {contextLoadingSug[r.filename]?.[idx] ? (
                                              <div className="text-xs text-gray-500">Loading…</div>
                                            ) : (
                                              <pre className="text-xs overflow-auto bg-gray-900 text-gray-100 p-2 rounded"><code>{suggestionContext[r.filename]?.[idx]?.snippet}</code></pre>
                                            )}
                                          </div>
                                          {s.suggestedCode && (
                                            <div>
                                              <div className="text-xs text-gray-500 mb-1">Suggested</div>
                                              <pre className="text-xs overflow-auto bg-gray-900 text-gray-100 p-2 rounded"><code>{s.suggestedCode}</code></pre>
                                            </div>
                                          )}
                                        </div>
                                      )}
                                      {diffOpenSug[r.filename]?.[idx] && s.suggestedCode && (
                                        <div className="mt-2">
                                          {contextLoadingSug[r.filename]?.[idx]
                                            ? <div className="text-xs text-gray-500">Loading…</div>
                                            : renderUnifiedDiff(suggestionContext[r.filename]?.[idx]?.snippet || '', s.suggestedCode)
                                          }
                                        </div>
                                      )}
                                      {s.suggestedCode && (
                                        <div className="mt-2">
                                          <button
                                            className="text-xs px-2 py-1 rounded border border-gray-300 dark:border-gray-700 disabled:opacity-50"
                                            disabled={applyLoading[r.filename]?.[idx] || !token || !repoFullName}
                                            onClick={() => applySuggestion(r.filename, s, idx)}
                                          >
                                            {applyLoading[r.filename]?.[idx] ? 'Applying…' : 'Apply & Push'}
                                          </button>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                  {!s.line && s.suggestedCode && (
                                    <pre className="text-xs overflow-auto bg-gray-900 text-gray-100 p-2 rounded"><code>{s.suggestedCode}</code></pre>
                                  )}
                                </div>
                                {typeof s.line === 'number' && <div className="text-xs text-gray-500 mt-1">Line {s.line}{typeof s.endLine === 'number' ? ` - ${s.endLine}` : ''}</div>}
                              </li>
                            ))}
                          </ul>
                          {/* Code search in this file */}
                          <div className="mt-4 border-t border-gray-200 dark:border-gray-800 pt-3">
                            <div className="flex items-center gap-2">
                              <input
                                className="flex-1 px-2 py-1 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm"
                                placeholder="Quick search in this file"
                                value={codeQuery[r.filename] || ''}
                                onChange={(e) => setCodeQuery(prev => ({ ...prev, [r.filename]: e.target.value }))}
                              />
                              <button
                                className="px-2 py-1 text-xs rounded border border-gray-300 dark:border-gray-700 disabled:opacity-50"
                                onClick={() => searchInFile(r.filename)}
                                disabled={!codeQuery[r.filename]}
                              >
                                {codeLoading[r.filename] ? 'Searching…' : 'Search'}
                              </button>
                            </div>
                            {codeLoading[r.filename] && (
                              <div className="space-y-2">
                                {Array.from({ length: 2 }).map((_, i) => (
                                  <div key={i} className="p-2 rounded border border-gray-200 dark:border-gray-800">
                                    <div className="h-3 w-1/5 bg-gray-200 dark:bg-gray-800 animate-pulse mb-2" />
                                    <div className="h-3 w-full bg-gray-200 dark:bg-gray-800 animate-pulse" />
                                  </div>
                                ))}
                              </div>
                            )}
                            {codeHits[r.filename]?.length ? (
                              <div className="space-y-2">
                                {codeHits[r.filename].map((m, idx) => (
                                  <div key={idx} className="p-2 rounded border border-gray-200 dark:border-gray-800">
                                    <div className="text-xs text-gray-500">Line {m.line}</div>
                                    <pre className="text-xs whitespace-pre-wrap">{m.snippet}</pre>
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <div className="text-xs text-gray-500">{codeQuery[r.filename] ? (codeLoading[r.filename] ? 'Searching…' : 'No matches') : 'Enter query to search file contents'}</div>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* Hidden container for html2pdf generation */}
        <div ref={pdfContainerRef} style={{ position: 'fixed', left: -9999, top: -9999 }} />
      </div>
    </div>
  )
}
