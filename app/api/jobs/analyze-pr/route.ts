import { NextRequest, NextResponse } from 'next/server'

export async function POST(_request: NextRequest) {
  return NextResponse.json(
    { error: 'Deprecated: DB-backed job queue removed. Use /api/analyze-pr directly (stateless).' },
    { status: 410 }
  )
}
