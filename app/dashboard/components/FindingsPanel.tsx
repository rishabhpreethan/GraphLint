"use client"

import React, { useEffect, useMemo, useState } from 'react'

type PRItem = {
  id: string
  number: number
  title: string
  repoFullName: string
}

export default function FindingsPanel({ prs }: { prs: PRItem[] }) {
  const [selectedId, setSelectedId] = useState<string>(prs[0]?.id || '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [data, setData] = useState<{
    findings: any[]
    summary: { total: number; byType: Record<string, number>; bySeverity: Record<string, number>; byFile: Record<string, number> }
  } | null>(null)

  const currentPR = useMemo(() => prs.find(p => p.id === selectedId), [prs, selectedId])

  useEffect(() => {
    if (!selectedId) return
    setLoading(true)
    setError(null)
    fetch(`/api/pull-requests/${selectedId}/findings`)
      .then(async (res) => {
        if (!res.ok) throw new Error(await res.text())
        return res.json()
      })
      .then((json) => setData(json))
      .catch((e) => setError(e.message || 'Failed to load findings'))
      .finally(() => setLoading(false))
  }, [selectedId])

  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg shadow mt-8">
      <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">Pull Request Findings</h2>
        <div className="flex items-center space-x-2">
          <label className="text-sm text-gray-600 dark:text-gray-300">Select PR</label>
          <select
            className="text-sm bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded px-2 py-1 text-gray-900 dark:text-white"
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
          >
            {prs.map((pr) => (
              <option key={pr.id} value={pr.id}>
                {pr.repoFullName} • #{pr.number} {pr.title}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="p-6">
        {!selectedId && <p className="text-sm text-gray-500 dark:text-gray-400">No PRs available.</p>}
        {loading && <p className="text-sm text-gray-500 dark:text-gray-400">Loading findings…</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}

        {data && !loading && !error && (
          <div className="space-y-6">
            {/* Summary */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <SummaryCard title="Total Findings" value={data.summary.total} color="bg-yellow-500" />
              <SummaryCard title="High/Critical" value={(data.summary.bySeverity['high'] || 0) + (data.summary.bySeverity['critical'] || 0)} color="bg-red-500" />
              <SummaryCard title="Medium" value={data.summary.bySeverity['medium'] || 0} color="bg-orange-500" />
              <SummaryCard title="Low" value={data.summary.bySeverity['low'] || 0} color="bg-green-500" />
            </div>

            {/* Findings table */}
            <div className="overflow-auto border border-gray-200 dark:border-gray-700 rounded">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700 text-sm">
                <thead className="bg-gray-50 dark:bg-gray-900">
                  <tr>
                    <Th>Severity</Th>
                    <Th>Type</Th>
                    <Th>Rule</Th>
                    <Th>Message</Th>
                    <Th>File</Th>
                    <Th>Line</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                  {data.findings.slice(0, 200).map((f: any) => (
                    <tr key={f.id} className="hover:bg-gray-50 dark:hover:bg-gray-900">
                      <Td><SeverityBadge s={f.severity} /></Td>
                      <Td>{f.type}</Td>
                      <Td><code className="text-xs">{f.rule}</code></Td>
                      <Td className="max-w-xl truncate" title={f.message}>{f.message}</Td>
                      <Td className="truncate max-w-xs">{f.file?.filename || '-'}</Td>
                      <Td>{f.line ?? '-'}</Td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function Th({ children, className = '', ...rest }: React.ThHTMLAttributes<HTMLTableHeaderCellElement>) {
  return (
    <th
      className={`px-3 py-2 text-left font-medium text-gray-700 dark:text-gray-200 ${className}`}
      {...rest}
    >
      {children}
    </th>
  )
}
function Td({ children, className = '', ...rest }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return (
    <td className={`px-3 py-2 text-gray-900 dark:text-gray-100 ${className}`} {...rest}>
      {children}
    </td>
  )
}

function SummaryCard({ title, value, color }: { title: string; value: number; color: string }) {
  return (
    <div className="bg-white dark:bg-gray-800 rounded shadow p-4 border border-gray-200 dark:border-gray-700">
      <div className="flex items-center">
        <div className={`w-8 h-8 ${color} rounded-md`} />
        <div className="ml-3">
          <p className="text-xs text-gray-500 dark:text-gray-400">{title}</p>
          <p className="text-xl font-semibold text-gray-900 dark:text-white">{value}</p>
        </div>
      </div>
    </div>
  )
}

function SeverityBadge({ s }: { s: string }) {
  const map: Record<string, string> = {
    critical: 'bg-red-600',
    high: 'bg-red-500',
    medium: 'bg-orange-500',
    low: 'bg-green-600',
  }
  const cls = map[s] || 'bg-gray-500'
  return <span className={`text-white text-xs px-2 py-0.5 rounded ${cls}`}>{s}</span>
}
