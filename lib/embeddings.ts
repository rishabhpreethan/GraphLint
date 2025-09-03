import { GoogleGenerativeAI } from '@google/generative-ai'

export type EmbeddingModel = 'text-embedding-004'

export class EmbeddingService {
  private gemini: ReturnType<typeof GoogleGenerativeAI.prototype.getGenerativeModel>
  private geminiModel = 'text-embedding-004'

  constructor(_model: EmbeddingModel = 'text-embedding-004') {
    if (!process.env.GEMINI_API_KEY) {
      throw new Error('GEMINI_API_KEY is not set')
    }
    const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
    this.gemini = genAI.getGenerativeModel({ model: this.geminiModel })
  }

  async embedTexts(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return []

    // Use small batches to avoid quotas
    const BATCH_SIZE = 32
    const all: number[][] = []
    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const slice = texts.slice(i, i + BATCH_SIZE)
      for (const t of slice) {
        const res = await this.gemini.embedContent({
          content: { role: 'user', parts: [{ text: t }] },
        } as any)
        const vec: number[] = (res.embedding?.values || []) as unknown as number[]
        all.push(vec)
      }
    }
    return all
  }
}

export function chunkText(content: string, maxChars = 2000, overlap = 200): { text: string; start: number; end: number; index: number }[] {
  const chunks: { text: string; start: number; end: number; index: number }[] = []
  if (!content) return chunks
  let i = 0
  let idx = 0
  while (i < content.length) {
    const end = Math.min(content.length, i + maxChars)
    const text = content.slice(i, end)
    chunks.push({ text, start: i, end, index: idx++ })
    if (end === content.length) break
    i = Math.max(0, end - overlap)
  }
  return chunks
}

export function cosineSimilarity(a: number[], b: number[]): number {
  let dot = 0
  let na = 0
  let nb = 0
  const n = Math.min(a.length, b.length)
  for (let i = 0; i < n; i++) {
    const va = a[i]
    const vb = b[i]
    dot += va * vb
    na += va * va
    nb += vb * vb
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb)
  return denom === 0 ? 0 : dot / denom
}
