import { NextRequest, NextResponse } from 'next/server'

export const maxDuration = 60

export async function POST(_req: NextRequest, _ctx: { params: { id: string } }) {
  return NextResponse.json(
    { error: 'Deprecated: DB-backed route removed. Use /api/publish with PAT (stateless).' },
    { status: 410 }
  )
}
