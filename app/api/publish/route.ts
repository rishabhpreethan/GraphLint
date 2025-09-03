import { NextRequest, NextResponse } from 'next/server'
import { GitHubPATClient } from '@/lib/github-pat'

async function withRetry<T>(fn: () => Promise<T>, attempts = 3, base = 400): Promise<T> {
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

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const { repoFullName, pullNumber, token, bodyText, comments } = body as {
      repoFullName: string
      pullNumber: number
      token: string
      bodyText?: string
      comments?: Array<{ path: string; line: number; body: string }>
    }

    if (!repoFullName || !pullNumber || !token) {
      return NextResponse.json({ error: 'repoFullName, pullNumber, token are required' }, { status: 400 })
    }
    const [owner, repo] = repoFullName.split('/')
    if (!owner || !repo) return NextResponse.json({ error: 'Invalid repoFullName' }, { status: 400 })

    const gh = new GitHubPATClient(token)

    const results: any = { review: null, comments: [] as any[], errors: [] as any[] }

    if (bodyText || (comments && comments.length > 0)) {
      try {
        results.review = await withRetry(() => gh.createReview(owner, repo, Number(pullNumber), bodyText || '', 'COMMENT', comments || []))
      } catch (e: any) {
        results.errors.push({ stage: 'createReview', message: e?.message || 'failed' })
      }
    }

    return NextResponse.json(results)
  } catch (e: any) {
    console.error('publish error', e)
    return NextResponse.json({ error: e?.message || 'Internal error' }, { status: 500 })
  }
}
