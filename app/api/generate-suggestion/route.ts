import { NextRequest, NextResponse } from 'next/server'
import { GitHubPATClient } from '@/lib/github-pat'
import { EmbeddingService, chunkText, cosineSimilarity } from '@/lib/embeddings'
import { GoogleGenerativeAI } from '@google/generative-ai'

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { repoFullName, token, filename, ref, finding } = body as {
      repoFullName: string
      token: string
      filename: string
      ref: string
      finding: any
    }
    if (!repoFullName || !token || !filename || !ref || !finding) {
      return NextResponse.json({ error: 'repoFullName, token, filename, ref, and finding are required' }, { status: 400 })
    }
    if (!process.env.GEMINI_API_KEY) {
      return NextResponse.json({ error: 'Server missing GEMINI_API_KEY' }, { status: 500 })
    }

    const [owner, repo] = repoFullName.split('/')
    if (!owner || !repo) return NextResponse.json({ error: 'Invalid repoFullName' }, { status: 400 })

    const gh = new GitHubPATClient(token)
    const content = await gh.getFileContent(owner, repo, filename, ref)
    if (!content) return NextResponse.json({ error: 'Unable to fetch file content' }, { status: 404 })

    const chunks = chunkText(content).slice(0, 10)
    const embedder = new EmbeddingService()

    // Rank relevant chunks by similarity to finding
    const query = `${finding.type || ''} ${finding.rule || ''} ${finding.message || ''}`.slice(0, 500)
    const [qVec] = await embedder.embedTexts([query])
    const chunkVecs = await embedder.embedTexts(chunks.map(c => c.text))
    const ranked = chunks
      .map((c, i) => ({ content: c.text, start: c.start, end: c.end, score: cosineSimilarity(qVec as unknown as number[], chunkVecs[i] as unknown as number[]) }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 3)

    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY as string)
    const gemini = genAI.getGenerativeModel({ model: 'gemini-1.5-flash', generationConfig: { responseMimeType: 'application/json' } as any })
    const instruction = `You are an expert code reviewer. Propose one concise, actionable fix.
Return STRICT JSON only with keys: type (improvement|fix|refactor|security), message, explanation, suggestedCode, line (number|null), endLine (number|null), confidence (0..1).`

    const prompt = [
      `Finding: [${finding.severity}] ${finding.type} (${finding.rule}) - ${finding.message}`,
      finding.line ? `Line: ${finding.line}` : '',
      `Context snippets (top matches):`,
      ...ranked.map((c, i) => `#${i + 1} ${filename}\n${c.content}`),
      `Respond with JSON only.`,
    ].filter(Boolean).join('\n\n')

    const res = await gemini.generateContent([{ text: instruction } as any, { text: prompt } as any] as any)
    const jsonText = (await (res as any).response).text() || '{}'
    let suggestion: any = null
    try { suggestion = JSON.parse(jsonText) } catch { suggestion = null }
    if (!suggestion) return NextResponse.json({ error: 'Model did not return valid JSON' }, { status: 502 })

    suggestion.file = filename
    return NextResponse.json({ suggestion })
  } catch (e: any) {
    const status = e?.status || e?.response?.status
    if (status) return NextResponse.json({ error: e?.message || 'Upstream error' }, { status })
    console.error('generate-suggestion error', e)
    return NextResponse.json({ error: e?.message || 'Internal error' }, { status: 500 })
  }
}
