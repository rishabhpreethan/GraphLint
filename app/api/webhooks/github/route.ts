import { NextRequest, NextResponse } from 'next/server'

// Note: We avoid initializing @octokit/webhooks at module load to prevent build-time
// secret requirements. We validate the signature manually below.

// Webhooks are disabled in stateless mode (no DB or GitHub App required)

export async function POST(_request: NextRequest) {
  return NextResponse.json(
    { error: 'Deprecated: Webhooks are disabled in stateless mode. Use /analyze with a PAT.' },
    { status: 410 }
  )
}

// The legacy handlers are removed to avoid DB usage

// (removed)

// (removed)

// (removed)
