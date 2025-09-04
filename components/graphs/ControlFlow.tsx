import React, { useMemo, useState } from 'react'
import { AnalysisResult as AdaptersAnalysisResult } from '@/lib/analysis/adapters'

// Render a coarse CFG per file as a sequence of nodes (since edges are trivial in our analyzer)
export default function ControlFlow({ data, size = 420 }: { data: AdaptersAnalysisResult; size?: number }) {
  const filesWithCfg = useMemo(() => (data?.results || []).filter(r => (r as any).graphs?.cfg?.length), [data])
  const [idx, setIdx] = useState(0)
  const file = filesWithCfg[idx] as any
  const nodes: Array<{ id: string; type: string; line: number; code: string }> = (file?.graphs?.cfg || [])

  const width = size
  const rowH = 32

  return (
    <div className="pixel-card p-4">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">Control flow (simplified)</h3>
        {filesWithCfg.length > 1 && (
          <select
            className="text-xs bg-transparent border border-gray-200 dark:border-gray-800 rounded px-1 py-0.5"
            value={idx}
            onChange={e => setIdx(Number(e.target.value))}
          >
            {filesWithCfg.map((r, i) => (
              <option value={i} key={r.filename}>{r.filename}</option>
            ))}
          </select>
        )}
      </div>

      {!file ? (
        <div className="text-xs text-gray-500">No CFG detected.</div>
      ) : nodes.length === 0 ? (
        <div className="text-xs text-gray-500">No control-flow nodes found in {file.filename}.</div>
      ) : (
        <svg width={width} height={Math.max(nodes.length * rowH + 10, 60)} className="bg-white dark:bg-gray-900 rounded border border-gray-200 dark:border-gray-800">
          {nodes.map((n, i) => (
            <g key={n.id}>
              <rect x={10} y={10 + i * rowH} width={width - 20} height={rowH - 6} rx={6} fill="#e5e7eb" />
              <text x={20} y={10 + i * rowH + 18} fontSize={10} fill="#334155">
                [{n.type}] line {n.line}: {short(n.code, 70)}
              </text>
            </g>
          ))}
        </svg>
      )}

      <div className="text-[10px] text-gray-500 mt-2">Simplified per-file CFG nodes from the static analyzer.</div>
    </div>
  )
}

function short(s: string, max = 80) {
  if (!s) return ''
  return s.length > max ? s.slice(0, max - 1) + '…' : s
}
