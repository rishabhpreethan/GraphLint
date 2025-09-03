// Deprecated: DB-backed PR processing is removed in stateless mode.
// Use the stateless flow via `/api/analyze-pr` and `/api/publish` with a GitHub PAT instead.

export interface ProcessPROptions {
  owner: string
  repo: string
  pullNumber: number
  installationId: number
}

export class PRProcessor {
  constructor(_installationId: number) {
    throw new Error(
      'PRProcessor is deprecated in stateless mode. Use /api/analyze-pr for on-demand analysis.'
    )
  }

  // Keep method signatures to avoid import/type breakages, but make them fail fast.
  async processPR(_options: ProcessPROptions): Promise<never> {
    throw new Error(
      'processPR is deprecated. Use /api/analyze-pr with a GitHub PAT (stateless).'
    )
  }
}
