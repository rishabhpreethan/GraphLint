import { NextRequest, NextResponse } from 'next/server'
export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Replace lines [startLine, endLine] (1-based inclusive) in content with suggestedCode
function applyPatchByLines(content: string, startLine: number, endLine: number, suggestedCode: string) {
  const lines = content.split(/\r?\n/)
  const insert = suggestedCode.replace(/\r\n/g, '\n').split('\n')
  const s = Math.max(1, startLine)
  const e = Math.max(s, endLine)
  const before = lines.slice(0, s - 1)
  const after = lines.slice(e)
  const result = [...before, ...insert, ...after].join('\n')
  return result
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json()
    const {
      repoFullName, // "owner/repo"
      token,
      filename,
      baseRef, // ref/branch to read from
      targetBranch, // branch to write to; if omitted, uses baseRef
      startLine,
      endLine,
      suggestedCode,
      commitMessage,
    } = body as {
      repoFullName: string
      token: string
      filename: string
      baseRef: string
      targetBranch?: string
      startLine: number
      endLine: number
      suggestedCode: string
      commitMessage?: string
    }

    if (!repoFullName || !token || !filename || !baseRef || !startLine || !endLine || !suggestedCode) {
      return NextResponse.json({ error: 'Missing required fields' }, { status: 400 })
    }

    const [owner, repo] = repoFullName.split('/')
    const branch = targetBranch || baseRef

    // 1) Get the file content and sha at baseRef (or targetBranch if exists)
    const getRes = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/contents/${encodeURIComponent(filename)}?ref=${encodeURIComponent(branch)}`,
      { headers: { Authorization: `token ${token}` } }
    )

    if (!getRes.ok) {
      const text = await getRes.text()
      return NextResponse.json({ error: `Failed to fetch file: ${text}` }, { status: getRes.status })
    }

    const getJson: any = await getRes.json()
    const sha: string = getJson.sha
    const currentContent = Buffer.from(getJson.content || '', 'base64').toString('utf-8')

    // 2) Apply patch
    const updated = applyPatchByLines(currentContent, startLine, endLine, suggestedCode)

    // 3) Commit update via Contents API
    const putRes = await fetch(
      `https://api.github.com/repos/${owner}/${repo}/contents/${encodeURIComponent(filename)}`,
      {
        method: 'PUT',
        headers: {
          Authorization: `token ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: commitMessage || `Apply AI suggestion to ${filename} (${startLine}-${endLine})`,
          content: Buffer.from(updated, 'utf-8').toString('base64'),
          sha,
          branch,
        }),
      }
    )

    if (!putRes.ok) {
      const text = await putRes.text()
      return NextResponse.json({ error: `Failed to commit: ${text}` }, { status: putRes.status })
    }

    const putJson = await putRes.json()
    return NextResponse.json({ ok: true, commit: putJson.commit?.sha, content: putJson.content })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Unexpected error' }, { status: 500 })
  }
}
