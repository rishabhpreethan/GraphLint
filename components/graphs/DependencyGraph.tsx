import React from 'react'
import { buildDependencyGraph, AnalysisResult as AdaptersAnalysisResult } from '@/lib/analysis/adapters'

// Simple circular layout dependency graph using SVG.
// No external deps; suitable for small/medium projects.
export default function DependencyGraph({ data, size = 420 }: { data: AdaptersAnalysisResult; size?: number }) {
  const raw = buildDependencyGraph(data)
  const isCode = (id: string) => /\.(ts|tsx|js|jsx|mjs|cjs|py)$/i.test(id)
  const nodes = raw.nodes.filter(n => isCode(n.id))
  const edgeSet = raw.edges.filter(e => isCode(e.from) && isCode(e.to))
  const n = nodes.length
  // Circular layout with adaptive canvas size and radius based on node count
  const dynSize = Math.max(size, 320 + Math.ceil(Math.max(0, n - 12) / 12) * 160)
  const pad = 48
  const r = Math.max(40, (dynSize / 2) - pad)

  // derive per-file issue counts and severity color
  const issueMap = new Map<string, { count: number; color: string }>()
  for (const r of data?.results || []) {
    let count = 0
    let sevRank = 0 // 0 none, 1 low, 2 medium, 3 high, 4 critical
    for (const f of r.findings || []) {
      const s = String(f.severity || '').toLowerCase()
      count++
      const rank = s === 'critical' ? 4 : s === 'high' ? 3 : s === 'medium' ? 2 : s === 'low' ? 1 : 0
      if (rank > sevRank) sevRank = rank
    }
    const color = sevRank === 4 ? '#b91c1c' : sevRank === 3 ? '#dc2626' : sevRank === 2 ? '#f59e0b' : sevRank === 1 ? '#10b981' : '#64748b'
    issueMap.set(r.filename, { count, color })
  }

  // map node id -> position
  const pos: Record<string, { x: number; y: number }> = {}
  nodes.forEach((node, i) => {
    const angle = (i / Math.max(1, n)) * Math.PI * 2
    const x = dynSize / 2 + r * Math.cos(angle)
    const y = dynSize / 2 + r * Math.sin(angle)
    pos[node.id] = { x, y }
  })

  const maxCount = Math.max(1, ...Array.from(issueMap.values()).map(v => v.count || 0))

  return (
    <div className="pixel-card p-4">
      <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100 mb-2">Dependency graph</h3>
      {n === 0 ? (
        <div className="text-xs text-gray-500">No files to graph.</div>
      ) : (
        <>
          <svg width={dynSize} height={dynSize} className="bg-white dark:bg-gray-900 rounded border border-gray-200 dark:border-gray-800">
            <defs>
              <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                <path d="M 0 0 L 10 5 L 0 10 z" fill="#94a3b8" />
              </marker>
            </defs>
            {/* edges */}
            <g stroke="#94a3b8" strokeOpacity={0.6} strokeWidth={1}>
              {edgeSet.map((e, idx) => {
                const a = pos[e.from]
                const b = pos[e.to]
                if (!a || !b) return null
                return <line key={idx} x1={a.x} y1={a.y} x2={b.x} y2={b.y} markerEnd="url(#arrow)" />
              })}
            </g>
            {/* nodes */}
            <g>
              {nodes.map((node, i) => {
                const p = pos[node.id]
                const stats = issueMap.get(node.id) || { count: 0, color: '#64748b' }
                const rNode = Math.max(5, Math.min(16, 6 + Math.sqrt(stats.count)))
                const angle = (i / Math.max(1, n)) * Math.PI * 2
                const labelR = rNode + 10
                const tx = p.x + Math.cos(angle) * labelR
                const ty = p.y + Math.sin(angle) * labelR
                return (
                  <g key={node.id}>
                    <circle cx={p.x} cy={p.y} r={rNode} fill={stats.color} />
                    <text x={tx} y={ty} fontSize={10} fill="#334155" className="select-none">
                      {short(node.label || node.id)}
                    </text>
                  </g>
                )
              })}
            </g>
          </svg>
          {edgeSet.length === 0 && (
            <div className="text-[10px] text-gray-500 mt-2">
              No import edges detected; nodes are sized by issue count and colored by highest severity.
            </div>
          )}
        </>
      )}
      <div className="text-[10px] text-gray-500 mt-2 flex items-center gap-3">
        <span><span className="inline-block w-3 h-3 rounded-sm" style={{background:'#b91c1c'}} /> critical</span>
        <span><span className="inline-block w-3 h-3 rounded-sm" style={{background:'#dc2626'}} /> high</span>
        <span><span className="inline-block w-3 h-3 rounded-sm" style={{background:'#f59e0b'}} /> medium</span>
        <span><span className="inline-block w-3 h-3 rounded-sm" style={{background:'#10b981'}} /> low</span>
        <span><span className="inline-block w-3 h-3 rounded-sm" style={{background:'#64748b'}} /> none</span>
      </div>
    </div>
  )
}

function short(s: string, max = 30) {
  if (!s) return ''
  return s.length > max ? s.slice(0, max - 3) + '…' : s
}
