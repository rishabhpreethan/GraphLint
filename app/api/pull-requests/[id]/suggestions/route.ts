import { NextRequest, NextResponse } from 'next/server'

export async function GET(_req: NextRequest, _ctx: { params: { id: string } }) {
  return NextResponse.json(
    { error: 'Deprecated: DB-backed route removed. Use /api/analyze-pr and /api/publish (stateless).' },
    { status: 410 }
  )
}
