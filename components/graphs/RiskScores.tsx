import React from 'react'
import { AnalysisResult as AdaptersAnalysisResult } from '@/lib/analysis/adapters'

// Compute a simple file-level risk score.
// Weights: critical=5, high=3, medium=2, low=1. Add small boosts from CC and LOC.
function scoreOf(r: any) {
  const weights: Record<string, number> = { critical: 5, high: 3, medium: 2, low: 1 }
  const counts = { critical: 0, high: 0, medium: 0, low: 0 }
  for (const f of r.findings || []) {
    const s = String(f.severity || '').toLowerCase()
    if (s in counts) (counts as any)[s]++
  }
  const base = counts.critical * weights.critical + counts.high * weights.high + counts.medium * weights.medium + counts.low * weights.low
  const cc = Number(r.metrics?.cyclomaticComplexity || 0)
  const loc = Number(r.metrics?.linesOfCode || 0)
  // Keep boosts small so findings dominate
  const boost = Math.min(5, cc / 10) + Math.min(5, loc / 500)
  return Math.round((base + boost) * 10) / 10
}

export default function RiskScores({ data, topN = 8 }: { data: AdaptersAnalysisResult; topN?: number }) {
  const items = (data?.results || []).map(r => ({ file: r.filename, score: scoreOf(r) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topN)

  const max = items.length ? Math.max(...items.map(i => i.score)) : 0

  return (
    <div className="pixel-card p-4">
      <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100 mb-2">Top risky files</h3>
      {!items.length ? (
        <div className="text-xs text-gray-500">No files to score.</div>
      ) : (
        <ul className="space-y-2">
          {items.map((it) => (
            <li key={it.file} className="flex items-center gap-2">
              <div className="w-2/3 truncate" title={it.file}>{it.file}</div>
              <div className="flex-1 h-3 bg-gray-200 dark:bg-gray-800 rounded">
                <div
                  className="h-3 bg-amber-500 rounded"
                  style={{ width: max > 0 ? `${(it.score / max) * 100}%` : '0%' }}
                />
              </div>
              <div className="w-12 text-right text-xs tabular-nums">{it.score.toFixed(1)}</div>
            </li>
          ))}
        </ul>
      )}
      <div className="text-[10px] text-gray-500 mt-2">Heuristic score weighted by severity, complexity, and LOC.</div>
    </div>
  )
}
