// Lightweight adapters to transform analysis output into visualization-friendly shapes.
// Safe to use even if certain fields are missing in the analysis results.

export type Severity = 'critical' | 'high' | 'medium' | 'low'

export type AnalysisFinding = {
  rule: string
  message: string
  severity?: Severity | string
  line?: number
  endLine?: number
  filePath?: string
  [k: string]: any
}

export type FileResult = {
  filename: string
  language: string
  findings: AnalysisFinding[]
  suggestions: any[]
  metrics?: Record<string, any>
  graphs?: {
    // optional shapes that static analyzer may provide in future
    dependencies?: { imports: string[]; exports?: string[] }
    calls?: Array<{ from: string; to: string }>
    cfg?: any
  }
}

export type AnalysisResult = {
  results: FileResult[]
}

export function severityCounts(data: AnalysisResult) {
  const counts = { critical: 0, high: 0, medium: 0, low: 0 }
  data?.results?.forEach(r => {
    r.findings?.forEach(f => {
      const s = String(f.severity || '').toLowerCase() as Severity
      if (s in counts) (counts as any)[s]++
    })
  })
  return counts
}

export function hotspots(data: AnalysisResult, topN = 5) {
  const arr = data?.results?.map(r => ({
    file: r.filename,
    count: (r.findings || []).filter(f => ['critical','high','medium','low']
      .includes(String(f.severity||'').toLowerCase())).length,
  })) || []
  return arr.sort((a,b) => b.count - a.count).slice(0, topN)
}

export type GraphNode = { id: string; label?: string; weight?: number }
export type GraphEdge = { from: string; to: string; weight?: number }

// Best-effort dependency graph based on simple co-occurrence or optional analyzer metadata.
export function buildDependencyGraph(data: AnalysisResult): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodes: GraphNode[] = []
  const edges: GraphEdge[] = []
  const byFile = new Map<string, FileResult>()
  data?.results?.forEach(r => byFile.set(r.filename, r))

  // nodes
  for (const r of data?.results || []) {
    nodes.push({ id: r.filename, label: r.filename })
  }

  // edges from optional analyzer graphs.dependencies.imports if present
  for (const r of data?.results || []) {
    const imports = r.graphs?.dependencies?.imports || []
    for (const imp of imports) {
      // if imported file exists in results, link it
      if (byFile.has(imp)) edges.push({ from: r.filename, to: imp })
    }
  }

  return { nodes, edges }
}

// Minimal SARIF 2.1.0 export from findings
export function toSarif(data: AnalysisResult) {
  const runs = [{
    tool: {
      driver: {
        name: 'GraphLint',
        informationUri: 'https://example.com/graphlint',
        rules: [] as any[],
      },
    },
    results: [] as any[],
  }]

  const ruleIndex = new Map<string, number>()

  data?.results?.forEach(r => {
    r.findings?.forEach(f => {
      const ruleId = f.rule || 'unknown-rule'
      if (!ruleIndex.has(ruleId)) {
        ruleIndex.set(ruleId, runs[0].tool.driver.rules.length)
        runs[0].tool.driver.rules.push({
          id: ruleId,
          name: ruleId,
          shortDescription: { text: ruleId },
          fullDescription: { text: ruleId },
          defaultConfiguration: { level: mapSeverityToSarifLevel(String(f.severity || '')) },
        })
      }
      runs[0].results.push({
        ruleId,
        ruleIndex: ruleIndex.get(ruleId),
        level: mapSeverityToSarifLevel(String(f.severity || '')),
        message: { text: f.message },
        locations: [{
          physicalLocation: {
            artifactLocation: { uri: r.filename },
            region: {
              startLine: typeof f.line === 'number' ? f.line : 1,
              endLine: typeof f.endLine === 'number' ? f.endLine : (typeof f.line === 'number' ? f.line : 1),
            },
          },
        }],
      })
    })
  })

  return {
    $schema: 'https://json.schemastore.org/sarif-2.1.0.json',
    version: '2.1.0',
    runs,
  }
}

function mapSeverityToSarifLevel(sev: string) {
  const s = sev.toLowerCase()
  if (s === 'critical' || s === 'high') return 'error'
  if (s === 'medium') return 'warning'
  if (s === 'low') return 'note'
  return 'none'
}
