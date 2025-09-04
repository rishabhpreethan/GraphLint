import React from 'react'

type SeverityCounts = {
  critical: number
  high: number
  medium: number
  low: number
}

function pct(part: number, total: number) {
  return total > 0 ? (part / total) * 100 : 0
}

export default function SeverityDonut({ counts, size = 140 }: { counts: SeverityCounts; size?: number }) {
  const total = counts.critical + counts.high + counts.medium + counts.low
  const c = counts
  const pCrit = pct(c.critical, total)
  const pHigh = pct(c.high, total)
  const pMed = pct(c.medium, total)
  const pLow = 100 - (pCrit + pHigh + pMed)

  const gradient = `conic-gradient(#b91c1c 0 ${pCrit}%, #dc2626 ${pCrit}% ${pCrit + pHigh}%, #f59e0b ${pCrit + pHigh}% ${pCrit + pHigh + pMed}%, #10b981 ${pCrit + pHigh + pMed}% 100%)`

  return (
    <div className="flex items-center gap-4">
      <div
        className="rounded-full"
        style={{
          width: size,
          height: size,
          background: gradient,
          position: 'relative',
        }}
      >
        <div
          className="rounded-full bg-white dark:bg-gray-900"
          style={{
            position: 'absolute',
            inset: '18%',
          }}
        />
      </div>
      <div className="text-xs space-y-1">
        <div className="flex items-center gap-2"><span className="inline-block w-3 h-3 rounded-sm" style={{background:'#b91c1c'}} /> Critical: {c.critical}</div>
        <div className="flex items-center gap-2"><span className="inline-block w-3 h-3 rounded-sm" style={{background:'#dc2626'}} /> High: {c.high}</div>
        <div className="flex items-center gap-2"><span className="inline-block w-3 h-3 rounded-sm" style={{background:'#f59e0b'}} /> Medium: {c.medium}</div>
        <div className="flex items-center gap-2"><span className="inline-block w-3 h-3 rounded-sm" style={{background:'#10b981'}} /> Low: {c.low}</div>
        <div className="text-[11px] text-gray-500 dark:text-gray-400">Total: {total}</div>
      </div>
    </div>
  )
}
