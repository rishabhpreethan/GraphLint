import { NextRequest, NextResponse } from 'next/server'

export async function POST(_req: NextRequest) {
  return NextResponse.json(
    { error: 'Deprecated: DB-backed code search removed. Use /api/analyze-pr and client-side filtering.' },
    { status: 410 }
  )
}
