import { EmbeddingService, cosineSimilarity } from '@/lib/embeddings'
import { GoogleGenerativeAI } from '@google/generative-ai'

export type FindingLite = {
  id: string
  type: string
  severity: string
  rule: string
  message: string
  line?: number | null
  fileId?: string | null
}

export type RetrievedChunk = {
  fileId: string
  filename: string
  content: string
  score: number
  start?: number
  end?: number
}

export class RAGService {
  private embedder: EmbeddingService
  private gemini: ReturnType<typeof GoogleGenerativeAI.prototype.getGenerativeModel>

  constructor() {
    this.embedder = new EmbeddingService()
    if (!process.env.GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is not set')
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
    // Use a fast and cost-effective model for suggestions
    this.gemini = genAI.getGenerativeModel({
      model: 'gemini-1.5-flash',
      generationConfig: { responseMimeType: 'application/json' } as any,
    })
  }

  async retrieveContextForFinding(_pullRequestId: string, finding: FindingLite, _topK = 3): Promise<RetrievedChunk[]> {
    // Stateless mode: no DB. We skip retrieval and rely on the finding message itself.
    // Optionally, we could derive minimal context from the finding in the future.
    void finding
    return []
  }

  async generateSuggestionForFinding(pullRequestId: string, finding: FindingLite): Promise<{
    type: string
    message: string
    explanation?: string
    suggestedCode?: string
    line?: number | null
    endLine?: number | null
    confidence: number
  } | null> {
    const context = await this.retrieveContextForFinding(pullRequestId, finding, 3)
    const instruction = `You are an expert code reviewer. Propose actionable, concise fixes.
Return STRICT JSON only with keys: type (improvement|fix|refactor|security), message, explanation, suggestedCode, line (number|null), endLine (number|null), confidence (0..1).`
    const prompt = [
      `Finding: [${finding.severity}] ${finding.type} (${finding.rule}) - ${finding.message}`,
      finding.line ? `Line: ${finding.line}` : '',
      `Context snippets (top matches):`,
      ...context.map((c, i) => `#${i + 1} ${c.filename} [score=${c.score.toFixed(3)}]\n${c.content}`),
      `Respond with JSON only.`,
    ].filter(Boolean).join('\n\n')

    // Retry wrapper for transient Gemini errors
    const runWithRetry = async <T>(fn: () => Promise<T>, attempts = 3, baseDelayMs = 500): Promise<T> => {
      let lastErr: any
      for (let i = 0; i < attempts; i++) {
        try {
          return await fn()
        } catch (e: any) {
          lastErr = e
          const status = e?.status || e?.response?.status
          // Retry on rate limit or 5xx
          if (status === 429 || (typeof status === 'number' && status >= 500)) {
            const delay = baseDelayMs * Math.pow(2, i)
            await new Promise(r => setTimeout(r, delay))
            continue
          }
          break
        }
      }
      throw lastErr
    }

    const res = await runWithRetry(() => this.gemini.generateContent([
      { text: instruction },
      { text: prompt },
    ] as any))
    const jsonText = (await (res as any).response).text() || '{}'

    try {
      const parsed = JSON.parse(jsonText)
      return {
        type: parsed.type || 'improvement',
        message: parsed.message || finding.message,
        explanation: parsed.explanation || undefined,
        suggestedCode: parsed.suggestedCode || undefined,
        line: parsed.line ?? finding.line ?? null,
        endLine: parsed.endLine ?? null,
        confidence: Math.max(0, Math.min(1, Number(parsed.confidence ?? 0.7))),
      }
    } catch (e) {
      return null
    }
  }
}
