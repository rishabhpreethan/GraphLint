import { NextRequest, NextResponse } from 'next/server'

export const maxDuration = 60 // Vercel serverless cap hint

export async function POST(_req: NextRequest, _ctx: { params: { id: string } }) {
  return NextResponse.json(
    { error: 'Deprecated: DB-backed route removed. Use /api/analyze-pr (stateless) for suggestions at runtime.' },
    { status: 410 }
  )
}
