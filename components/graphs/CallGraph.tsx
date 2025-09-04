import React, { useMemo, useState } from 'react'
import { AnalysisResult as AdaptersAnalysisResult } from '@/lib/analysis/adapters'

// Renders a simple function call graph for one file from results.graphs.calls
// Shows a file selector if multiple files have call edges.
export default function CallGraph({ data, size = 420 }: { data: AdaptersAnalysisResult; size?: number }) {
  const filesWithCalls = useMemo(() => {
    return (data?.results || []).filter(r => (r as any).graphs?.calls?.length)
  }, [data])

  const [idx, setIdx] = useState(0)
  const file = filesWithCalls[idx] as any
  const edges: Array<{ from: string; to: string }> = file?.graphs?.calls || []

  // Build nodes from edges
  const nodeIds = Array.from(new Set(edges.flatMap(e => [e.from, e.to])))
  const nodes = nodeIds.map((id) => ({ id }))

  // Circular layout with adaptive canvas size
  const n = nodes.length
  const dynSize = Math.max(size, 320 + Math.ceil(Math.max(0, n - 12) / 12) * 160)
  const pad = 48
  const rad = Math.max(40, (dynSize / 2) - pad)
  const pos: Record<string, { x: number; y: number }> = {}
  nodes.forEach((node, i) => {
    const angle = (i / Math.max(1, n)) * Math.PI * 2
    const x = dynSize / 2 + rad * Math.cos(angle)
    const y = dynSize / 2 + rad * Math.sin(angle)
    pos[node.id] = { x, y }
  })

  return (
    <div className="pixel-card p-4">
      <div className="flex items-center justify-between mb-2">
        <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">Function call graph</h3>
        {filesWithCalls.length > 1 && (
          <select
            className="text-xs bg-transparent border border-gray-200 dark:border-gray-800 rounded px-1 py-0.5"
            value={idx}
            onChange={e => setIdx(Number(e.target.value))}
          >
            {filesWithCalls.map((r, i) => (
              <option value={i} key={r.filename}>{r.filename}</option>
            ))}
          </select>
        )}
      </div>

      {!file ? (
        <div className="text-xs text-gray-500">No call graph detected.</div>
      ) : edges.length === 0 ? (
        <div className="text-xs text-gray-500">No intra-file function calls found in {file.filename}.</div>
      ) : (
        <svg width={dynSize} height={dynSize} className="bg-white dark:bg-gray-900 rounded border border-gray-200 dark:border-gray-800">
          <defs>
            <marker id="arrow-call" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
              <path d="M 0 0 L 10 5 L 0 10 z" fill="#94a3b8" />
            </marker>
          </defs>
          <g stroke="#94a3b8" strokeOpacity={0.6} strokeWidth={1}>
            {edges.map((e, i) => {
              const a = pos[e.from]
              const b = pos[e.to]
              if (!a || !b) return null
              return <line key={i} x1={a.x} y1={a.y} x2={b.x} y2={b.y} markerEnd="url(#arrow-call)" />
            })}
          </g>
          <g>
            {nodes.map((node, i) => {
              const p = pos[node.id]
              const angle = (i / Math.max(1, n)) * Math.PI * 2
              const labelR = 10 + 8
              const tx = p.x + Math.cos(angle) * labelR
              const ty = p.y + Math.sin(angle) * labelR
              return (
                <g key={node.id}>
                  <circle cx={p.x} cy={p.y} r={8} fill="#6366f1" />
                  <text x={tx} y={ty} fontSize={10} fill="#334155" className="select-none">{short(node.id, 22)}</text>
                </g>
              )
            })}
          </g>
        </svg>
      )}

      <div className="text-[10px] text-gray-500 mt-2">Shows intra-file function calls detected by the analyzer.</div>
    </div>
  )
}

function short(s: string, max = 30) {
  if (!s) return ''
  return s.length > max ? s.slice(0, max - 1) + '…' : s
}
