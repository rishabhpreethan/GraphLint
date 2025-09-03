"use client"

import React, { useEffect, useMemo, useState } from 'react'
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter'
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism'

type PRItem = {
  id: string
  number: number
  title: string
  repoFullName: string
}

export default function SuggestionsPanel({ prs }: { prs: PRItem[] }) {
  const [selectedId, setSelectedId] = useState<string>(prs[0]?.id || '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [data, setData] = useState<{
    suggestions: any[]
    summary: { total: number; byType: Record<string, number>; published: number }
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [typeFilter, setTypeFilter] = useState<string>('all')
  const [statusFilter, setStatusFilter] = useState<'all' | 'draft' | 'published'>('all')
  const [selected, setSelected] = useState<Set<string>>(new Set())

  const currentPR = useMemo(() => prs.find(p => p.id === selectedId), [prs, selectedId])

  const load = async () => {
    if (!selectedId) return
    setLoading(true)
    setError(null)
    try {
      const res = await fetch(`/api/pull-requests/${selectedId}/suggestions`)
      if (!res.ok) throw new Error(await res.text())
      setData(await res.json())
    } catch (e: any) {
      setError(e?.message || 'Failed to load suggestions')
    } finally {
      setLoading(false)
    }
  }
  const prUrl = useMemo(() => {
    if (!currentPR) return null
    // repoFullName like owner/name
    return `https://github.com/${currentPR.repoFullName}/pull/${currentPR.number}`
  }, [currentPR])

  const detectLanguage = (filename?: string): string => {
    if (!filename) return 'tsx'
    const ext = filename.split('.').pop()?.toLowerCase()
    const map: Record<string, string> = {
      js: 'javascript', jsx: 'jsx', ts: 'typescript', tsx: 'tsx',
      py: 'python', java: 'java', go: 'go', rb: 'ruby', php: 'php',
      rs: 'rust', cpp: 'cpp', c: 'c', cs: 'csharp', sh: 'bash',
      yaml: 'yaml', yml: 'yaml', json: 'json', html: 'html', css: 'css', scss: 'scss'
    }
    return map[ext || ''] || 'tsx'
  }

  const toggleSelect = (id: string, checked: boolean) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (checked) next.add(id); else next.delete(id)
      return next
    })
  }

  const clearSelection = () => setSelected(new Set())

  const filteredSuggestions = useMemo(() => {
    const items = data?.suggestions || []
    return items.filter((s: any) => {
      if (typeFilter !== 'all' && s.type !== typeFilter) return false
      if (statusFilter === 'draft' && s.isPublished) return false
      if (statusFilter === 'published' && !s.isPublished) return false
      return true
    })
  }, [data, typeFilter, statusFilter])

  const allVisibleIds = useMemo(() => filteredSuggestions.map((s: any) => s.id), [filteredSuggestions])
  const allVisibleSelected = useMemo(() => allVisibleIds.every(id => selected.has(id)) && allVisibleIds.length > 0, [allVisibleIds, selected])
  const toggleSelectAllVisible = (checked: boolean) => {
    setSelected(prev => {
      const next = new Set(prev)
      if (checked) allVisibleIds.forEach(id => next.add(id)); else allVisibleIds.forEach(id => next.delete(id))
      return next
    })
  }

  useEffect(() => { load() }, [selectedId])

  const generate = async () => {
    if (!selectedId) return
    setBusy(true)
    try {
      const res = await fetch(`/api/pull-requests/${selectedId}/generate-suggestions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ limit: 12 }),
      })
      if (!res.ok) throw new Error(await res.text())
      await load()
    } catch (e: any) {
      setError(e?.message || 'Failed to generate suggestions')
    } finally {
      setBusy(false)
    }
  }

  const publish = async (ids?: string[]) => {
    if (!selectedId) return
    setBusy(true)
    try {
      const res = await fetch(`/api/pull-requests/${selectedId}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(ids && ids.length ? { suggestionIds: ids } : { publishAll: true }),
      })
      if (!res.ok) throw new Error(await res.text())
      await load()
    } catch (e: any) {
      setError(e?.message || 'Failed to publish suggestions')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="bg-white dark:bg-gray-800 rounded-lg shadow mt-8">
      <div className="px-6 py-4 border-b border-gray-200 dark:border-gray-700 flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-white">AI Suggestions</h2>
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
          {prUrl && (
            <a href={prUrl} target="_blank" rel="noreferrer" className="text-xs text-blue-600 hover:underline">Open PR</a>
          )}
        </div>
        <div className="flex items-center space-x-2">
          <button onClick={generate} disabled={busy} className="text-sm px-3 py-1.5 rounded bg-blue-600 text-white disabled:opacity-50">Generate</button>
          <button onClick={() => publish()} disabled={busy} className="text-sm px-3 py-1.5 rounded bg-green-600 text-white disabled:opacity-50">Publish All</button>
        </div>
      </div>

      <div className="p-6">
        {loading && <p className="text-sm text-gray-500 dark:text-gray-400">Loading…</p>}
        {error && <p className="text-sm text-red-600">{error}</p>}

        {data && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-4">
              <Badge label="Total" value={data.summary.total} color="bg-gray-600" />
              <Badge label="Published" value={data.summary.published} color="bg-green-600" />
              {Object.entries(data.summary.byType).map(([k, v]) => (
                <Badge key={k} label={k} value={v as number} color="bg-indigo-600" />
              ))}
            </div>

            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <label className="text-sm text-gray-700 dark:text-gray-200">Type</label>
                <select
                  className="text-sm bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded px-2 py-1 text-gray-900 dark:text-white"
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                >
                  <option value="all">All</option>
                  {Object.keys(data.summary.byType).map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-sm text-gray-700 dark:text-gray-200">Status</label>
                <select
                  className="text-sm bg-gray-50 dark:bg-gray-900 border border-gray-300 dark:border-gray-700 rounded px-2 py-1 text-gray-900 dark:text-white"
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as any)}
                >
                  <option value="all">All</option>
                  <option value="draft">Draft</option>
                  <option value="published">Published</option>
                </select>
              </div>
              <div className="flex-1" />
              <button
                onClick={() => publish(Array.from(selected))}
                disabled={busy || selected.size === 0}
                className="text-sm px-3 py-1.5 rounded bg-green-700 text-white disabled:opacity-50"
              >
                Publish Selected ({selected.size})
              </button>
              <button
                onClick={clearSelection}
                disabled={selected.size === 0}
                className="text-sm px-3 py-1.5 rounded bg-gray-600 text-white disabled:opacity-50"
              >
                Clear Selection
              </button>
            </div>

            <div className="overflow-auto border border-gray-200 dark:border-gray-700 rounded">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700 text-sm">
                <thead className="bg-gray-50 dark:bg-gray-900">
                  <tr>
                    <Th>
                      <input
                        type="checkbox"
                        checked={allVisibleSelected}
                        onChange={(e) => toggleSelectAllVisible(e.target.checked)}
                      />
                    </Th>
                    <Th>Type</Th>
                    <Th>Message</Th>
                    <Th>File</Th>
                    <Th>Line</Th>
                    <Th>Status</Th>
                    <Th>Actions</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200 dark:divide-gray-700">
                  {filteredSuggestions.slice(0, 500).map((s: any) => (
                    <tr key={s.id} className="hover:bg-gray-50 dark:hover:bg-gray-900">
                      <Td>
                        <input
                          type="checkbox"
                          checked={selected.has(s.id)}
                          onChange={(e) => toggleSelect(s.id, e.target.checked)}
                        />
                      </Td>
                      <Td>{s.type}</Td>
                      <Td className="max-w-2xl">
                        <div className="truncate" title={s.message}>{s.message}</div>
                        {s.suggestedCode && (
                          <details className="mt-1">
                            <summary className="cursor-pointer text-xs text-blue-600">View suggested code</summary>
                            <div className="mt-1 p-2 bg-gray-100 dark:bg-gray-900 rounded text-xs overflow-auto">
                              <SyntaxHighlighter
                                language={detectLanguage(s.file?.filename)}
                                style={oneDark}
                                customStyle={{ background: 'transparent', margin: 0 }}
                                wrapLongLines
                              >
                                {s.suggestedCode}
                              </SyntaxHighlighter>
                            </div>
                          </details>
                        )}
                      </Td>
                      <Td className="truncate max-w-xs">{s.file?.filename || '-'}</Td>
                      <Td>{s.line ?? '-'}</Td>
                      <Td>{s.isPublished ? 'Published' : 'Draft'}</Td>
                      <Td>
                        <button
                          onClick={() => publish([s.id])}
                          disabled={busy || s.isPublished}
                          className="text-xs px-2 py-1 rounded bg-green-600 text-white disabled:opacity-50"
                        >
                          Publish
                        </button>
                      </Td>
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
    <th className={`px-3 py-2 text-left font-medium text-gray-700 dark:text-gray-200 ${className}`} {...rest}>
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

function Badge({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex items-center space-x-2">
      <span className={`inline-flex items-center px-2 py-1 rounded text-white text-xs ${color}`}>{label}</span>
      <span className="text-sm text-gray-900 dark:text-gray-100 font-semibold">{value}</span>
    </div>
  )
}
