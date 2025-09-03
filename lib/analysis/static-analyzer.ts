import * as acorn from 'acorn'
import jsx from 'acorn-jsx'
import * as walk from 'acorn-walk'
import { Project, SourceFile, SyntaxKind } from 'ts-morph'

export interface Finding {
  type: 'ast_issue' | 'security_issue' | 'dead_code' | 'complexity' | 'style'
  severity: 'low' | 'medium' | 'high' | 'critical'
  rule: string
  message: string
  line?: number
  column?: number
  endLine?: number
  endColumn?: number
  confidence: number
}

export interface CallGraphNode {
  name: string
  type: 'function' | 'method' | 'class'
  line: number
  column: number
  calls: string[]
  calledBy: string[]
}

export interface ControlFlowNode {
  id: string
  type: 'entry' | 'exit' | 'statement' | 'condition' | 'loop'
  line: number
  code: string
  successors: string[]
  predecessors: string[]
}

export class StaticAnalyzer {
  private project: Project

  constructor() {
    this.project = new Project({
      useInMemoryFileSystem: true,
      compilerOptions: {
        allowJs: true,
        checkJs: false,
      },
    })
  }

  async analyzeCode(content: string, filename: string, language: string): Promise<{
    findings: Finding[]
    callGraph: CallGraphNode[]
    cfg: ControlFlowNode[]
    metrics: {
      cyclomaticComplexity: number
      linesOfCode: number
      maintainabilityIndex: number
    }
  }> {
    const findings: Finding[] = []
    let callGraph: CallGraphNode[] = []
    let cfg: ControlFlowNode[] = []
    let metrics = {
      cyclomaticComplexity: 1,
      linesOfCode: content.split('\n').length,
      maintainabilityIndex: 100,
    }

    try {
      if (language === 'javascript') {
        const result = await this.analyzeJavaScript(content, filename)
        findings.push(...result.findings)
        callGraph = result.callGraph
        cfg = result.cfg
        metrics = result.metrics
      } else if (language === 'typescript') {
        const result = await this.analyzeTypeScript(content, filename)
        findings.push(...result.findings)
        callGraph = result.callGraph
        cfg = result.cfg
        metrics = result.metrics
      } else if (language === 'python') {
        findings.push(...this.analyzePython(content, filename))
      }

      // Add general code quality checks
      findings.push(...this.analyzeCodeQuality(content, filename))

    } catch (error) {
      console.error(`Analysis error for ${filename}:`, error)
      findings.push({
        type: 'ast_issue',
        severity: 'low',
        rule: 'parse_error',
        message: `Failed to parse file: ${error instanceof Error ? error.message : 'Unknown error'}`,
        confidence: 1.0,
      })
    }

    return { findings, callGraph, cfg, metrics }
  }

  private async analyzeJavaScript(content: string, filename: string): Promise<{
    findings: Finding[]
    callGraph: CallGraphNode[]
    cfg: ControlFlowNode[]
    metrics: {
      cyclomaticComplexity: number
      linesOfCode: number
      maintainabilityIndex: number
    }
  }> {
    const findings: Finding[] = []
    const callGraph: CallGraphNode[] = []
    const cfg: ControlFlowNode[] = []

    try {
      // Parse with Acorn + JSX to support React .jsx/.tsx syntax
      const Parser = (acorn as any).Parser ? (acorn as any).Parser.extend(jsx()) : (acorn as any).parse
      const ast = (Parser.parse ? Parser : acorn as any).parse(content, {
        ecmaVersion: 'latest',
        sourceType: 'module',
        locations: true,
        allowHashBang: true,
      })

      // Ensure acorn-walk knows about JSX node types to prevent baseVisitor[type] errors
      const baseAny: any = { ...(walk as any).base }
      const noop = () => {}
      const jsxTypes = [
        'JSXElement',
        'JSXFragment',
        'JSXOpeningElement',
        'JSXClosingElement',
        'JSXText',
        'JSXAttribute',
        'JSXIdentifier',
        'JSXExpressionContainer',
        'JSXSpreadAttribute',
        'JSXMemberExpression',
        'JSXNamespacedName',
      ]
      jsxTypes.forEach((t) => { if (!baseAny[t]) baseAny[t] = noop })

      // Build call graph
      const functions = new Map<string, CallGraphNode>()
      const currentFunction: string[] = []

      walk.ancestor(ast as any, {
        FunctionDeclaration(node: any) {
          const name = node.id?.name || 'anonymous'
          const funcNode: CallGraphNode = {
            name,
            type: 'function',
            line: node.loc?.start.line || 0,
            column: node.loc?.start.column || 0,
            calls: [],
            calledBy: [],
          }
          functions.set(name, funcNode)
          currentFunction.push(name)
        },
        
        FunctionExpression(node: any) {
          const name = node.id?.name || `anonymous_${node.loc?.start.line}`
          const funcNode: CallGraphNode = {
            name,
            type: 'function',
            line: node.loc?.start.line || 0,
            column: node.loc?.start.column || 0,
            calls: [],
            calledBy: [],
          }
          functions.set(name, funcNode)
          currentFunction.push(name)
        },

        CallExpression: (node: any) => {
          const callee = this.getCalleeString(node.callee)
          if (callee && currentFunction.length > 0) {
            const caller = currentFunction[currentFunction.length - 1]
            const callerNode = functions.get(caller)
            if (callerNode && !callerNode.calls.includes(callee)) {
              callerNode.calls.push(callee)
            }
          }
        },
      })

      // Convert to array
      callGraph.push(...Array.from(functions.values()))

      // Build CFG (simplified)
      let nodeId = 0
      const cfgNodes = new Map<string, ControlFlowNode>()
      
      walk.simple(ast as any, {
        Statement(node: any) {
          const id = `node_${nodeId++}`
          const cfgNode: ControlFlowNode = {
            id,
            type: 'statement',
            line: node.loc?.start.line || 0,
            code: content.slice(node.start, node.end).substring(0, 50),
            successors: [],
            predecessors: [],
          }
          cfgNodes.set(id, cfgNode)
        },
      })

      cfg.push(...Array.from(cfgNodes.values()))

      // Calculate metrics
      let complexity = 1
      let operators = 0
      let operands = 0

      walk.simple(ast, {
        IfStatement() { complexity++ },
        WhileStatement() { complexity++ },
        ForStatement() { complexity++ },
        SwitchCase() { complexity++ },
        CatchClause() { complexity++ },
        ConditionalExpression() { complexity++ },
        LogicalExpression() { complexity++ },
        
        BinaryExpression() { operators++ },
        UnaryExpression() { operators++ },
        Identifier() { operands++ },
        Literal() { operands++ },
      })

      const linesOfCode = content.split('\n').filter(line => line.trim()).length
      const maintainabilityIndex = Math.max(0, 171 - 5.2 * Math.log(operators + operands) - 0.23 * complexity - 16.2 * Math.log(linesOfCode))

      // Static analysis findings
      findings.push(...this.checkJavaScriptPatterns(ast, content))

      // Complexity threshold finding
      if (complexity > 10) {
        findings.push({
          type: 'complexity',
          severity: complexity > 20 ? 'high' : 'medium',
          rule: 'cyclomatic_complexity',
          message: `High cyclomatic complexity: ${complexity}`,
          line: 1,
          column: 1,
          confidence: 0.9,
        })
      }

      return {
        findings,
        callGraph,
        cfg,
        metrics: {
          cyclomaticComplexity: complexity,
          linesOfCode,
          maintainabilityIndex,
        },
      }
    } catch (error) {
      throw new Error(`JavaScript analysis failed: ${error instanceof Error ? error.message : 'Unknown error'}`)
    }
  }

  private async analyzeTypeScript(content: string, filename: string): Promise<{
    findings: Finding[]
    callGraph: CallGraphNode[]
    cfg: ControlFlowNode[]
    metrics: {
      cyclomaticComplexity: number
      linesOfCode: number
      maintainabilityIndex: number
    }
  }> {
    const findings: Finding[] = []
    const callGraph: CallGraphNode[] = []
    const cfg: ControlFlowNode[] = []

    // Set up an in-memory TS project and file
    const sourceFile: SourceFile = this.project.createSourceFile(filename, content, { overwrite: true })

    // Collect functions and calls
    const functions: CallGraphNode[] = []
    const callMap: Record<string, Set<string>> = {}

    sourceFile.forEachDescendant((node) => {
      if (node.getKind() === SyntaxKind.FunctionDeclaration) {
        const fn = node.asKindOrThrow(SyntaxKind.FunctionDeclaration)
        const name = fn.getName() || `anonymous_${fn.getStartLineNumber()}`
        functions.push({
          name,
          type: 'function',
          line: fn.getStartLineNumber(),
          column: fn.getNonWhitespaceStart() - sourceFile.getPos(),
          calls: [],
          calledBy: [],
        })
        callMap[name] = new Set<string>()
      }
    })

    // Simple call extraction: look for CallExpressions inside functions
    sourceFile.forEachDescendant((node) => {
      if (node.getKind() === SyntaxKind.CallExpression) {
        const callExpr = node.asKindOrThrow(SyntaxKind.CallExpression)
        const exprText = callExpr.getExpression().getText()
        // find enclosing function
        const fn = callExpr.getFirstAncestorByKind(SyntaxKind.FunctionDeclaration)
        if (fn) {
          const caller = fn.getName() || `anonymous_${fn.getStartLineNumber()}`
          callMap[caller]?.add(exprText)
        }
      }
    })

    // Push call graph
    const fnIndex: Record<string, CallGraphNode> = {}
    functions.forEach((f) => { fnIndex[f.name] = f })
    Object.entries(callMap).forEach(([caller, callees]) => {
      const node = fnIndex[caller]
      if (node) node.calls.push(...Array.from(callees))
      Array.from(callees).forEach((callee) => {
        if (fnIndex[callee] && !fnIndex[callee].calledBy.includes(caller)) {
          fnIndex[callee].calledBy.push(caller)
        }
      })
    })
    callGraph.push(...functions)

    // Very simplified CFG: one node per top-level statement
    let nodeId = 0
    sourceFile.getStatements().forEach((stmt) => {
      cfg.push({
        id: `node_${nodeId++}`,
        type: 'statement',
        line: stmt.getStartLineNumber(),
        code: stmt.getText().slice(0, 50),
        successors: [],
        predecessors: [],
      })
    })

    // Complexity: count control-flow constructs
    let complexity = 1
    const controlKinds = [
      SyntaxKind.IfStatement,
      SyntaxKind.WhileStatement,
      SyntaxKind.ForStatement,
      SyntaxKind.ForOfStatement,
      SyntaxKind.ForInStatement,
      SyntaxKind.CaseClause,
      SyntaxKind.CatchClause,
      SyntaxKind.ConditionalExpression,
      SyntaxKind.BinaryExpression,
    ]
    sourceFile.forEachDescendant((node) => {
      if (controlKinds.includes(node.getKind() as any)) complexity++
    })

    const linesOfCode = content.split('\n').filter(l => l.trim()).length
    const maintainabilityIndex = Math.max(0, 171 - 0.23 * complexity - 16.2 * Math.log(linesOfCode + 1))

    // TS-specific findings
    // any type
    sourceFile.forEachDescendant((node) => {
      if ((node as any).getType && (node as any).getType().getText() === 'any') {
        findings.push({
          type: 'style',
          severity: 'medium',
          rule: 'no_explicit_any',
          message: 'Avoid using explicit any; prefer stricter typing',
          line: node.getStartLineNumber(),
          confidence: 0.8,
        })
      }
    })

    // Non-null assertions
    sourceFile.getDescendantsOfKind(SyntaxKind.NonNullExpression).forEach((nn) => {
      findings.push({
        type: 'style',
        severity: 'low',
        rule: 'no_non_null',
        message: 'Avoid non-null assertion operator (!) when possible',
        line: nn.getStartLineNumber(),
        confidence: 0.7,
      })
    })

    // Complexity threshold finding
    if (complexity > 10) {
      findings.push({
        type: 'complexity',
        severity: complexity > 20 ? 'high' : 'medium',
        rule: 'cyclomatic_complexity',
        message: `High cyclomatic complexity: ${complexity}`,
        line: 1,
        column: 1,
        confidence: 0.9,
      })
    }

    return {
      findings,
      callGraph: callGraph,
      cfg,
      metrics: {
        cyclomaticComplexity: complexity,
        linesOfCode,
        maintainabilityIndex,
      },
    }
  }

  private getCalleeString(callee: any): string {
    if (callee.type === 'Identifier') {
      return callee.name
    } else if (callee.type === 'MemberExpression') {
      const object = this.getCalleeString(callee.object)
      const property = callee.property.name || callee.property.value
      return `${object}.${property}`
    }
    return 'unknown'
  }

  private checkJavaScriptPatterns(ast: any, content: string): Finding[] {
    const findings: Finding[] = []

    // Ensure walker base covers JSX node types
    const baseAny: any = { ...(walk as any).base }
    const noop = () => {}
    ;[
      'JSXElement',
      'JSXFragment',
      'JSXOpeningElement',
      'JSXClosingElement',
      'JSXText',
      'JSXAttribute',
      'JSXIdentifier',
      'JSXExpressionContainer',
      'JSXSpreadAttribute',
      'JSXMemberExpression',
      'JSXNamespacedName',
    ].forEach((t) => { if (!baseAny[t]) baseAny[t] = noop })

    walk.simple(ast as any, {
      CallExpression(node: any) {
        // Check for eval usage
        if (node.callee.name === 'eval') {
          findings.push({
            type: 'security_issue',
            severity: 'high',
            rule: 'no_eval',
            message: 'Use of eval() is dangerous and should be avoided',
            line: node.loc?.start.line,
            column: node.loc?.start.column,
            confidence: 1.0,
          })
        }

        // Check for console.log in production
        if (node.callee.type === 'MemberExpression' && 
            node.callee.object.name === 'console' && 
            node.callee.property.name === 'log') {
          findings.push({
            type: 'style',
            severity: 'low',
            rule: 'no_console',
            message: 'Console.log statements should be removed in production',
            line: node.loc?.start.line,
            column: node.loc?.start.column,
            confidence: 0.8,
          })
        }
      },

      VariableDeclarator(node: any) {
        // Check for unused variables (simplified)
        if (node.id.name && !content.includes(node.id.name + '.') && 
            !content.includes(node.id.name + '(') && 
            content.split(node.id.name).length === 2) {
          findings.push({
            type: 'dead_code',
            severity: 'medium',
            rule: 'unused_variable',
            message: `Variable '${node.id.name}' is declared but never used`,
            line: node.loc?.start.line,
            column: node.loc?.start.column,
            confidence: 0.7,
          })
        }
      },

      AssignmentExpression(node: any) {
        // Dangerous innerHTML assignment
        if (node.left?.type === 'MemberExpression' && node.left.property?.name === 'innerHTML') {
          findings.push({
            type: 'security_issue',
            severity: 'high',
            rule: 'no_innerhtml',
            message: 'Avoid assigning to innerHTML; may lead to XSS',
            line: node.loc?.start.line,
            column: node.loc?.start.column,
            confidence: 0.8,
          })
        }
      },
    }, baseAny as any)

    // Insecure randomness
    if (/Math\.random\s*\(/.test(content)) {
      findings.push({
        type: 'security_issue',
        severity: 'medium',
        rule: 'insecure_random',
        message: 'Math.random() is not cryptographically secure',
        line: 1,
        confidence: 0.6,
      })
    }

    return findings
  }

  private analyzePython(content: string, filename: string): Finding[] {
    const findings: Finding[] = []

    // Simple Python pattern matching (would use a proper Python AST parser in production)
    const lines = content.split('\n')
    
    lines.forEach((line, index) => {
      const lineNum = index + 1
      
      // Check for security issues
      if (line.includes('eval(') || line.includes('exec(')) {
        findings.push({
          type: 'security_issue',
          severity: 'high',
          rule: 'dangerous_eval',
          message: 'Use of eval() or exec() is dangerous',
          line: lineNum,
          confidence: 1.0,
        })
      }

      // Check for SQL injection patterns
      if (line.includes('execute(') && line.includes('%s')) {
        findings.push({
          type: 'security_issue',
          severity: 'high',
          rule: 'sql_injection',
          message: 'Potential SQL injection vulnerability',
          line: lineNum,
          confidence: 0.8,
        })
      }

      // Requests without timeout
      if (/requests\.(get|post|put|delete)\(/.test(line) && !/timeout\s*=/.test(line)) {
        findings.push({
          type: 'style',
          severity: 'low',
          rule: 'requests_timeout',
          message: 'Network calls should set a timeout',
          line: lineNum,
          confidence: 0.6,
        })
      }

      // Check for print statements
      if (line.trim().startsWith('print(')) {
        findings.push({
          type: 'style',
          severity: 'low',
          rule: 'no_print',
          message: 'Print statements should be replaced with proper logging',
          line: lineNum,
          confidence: 0.6,
        })
      }
    })

    return findings
  }

  private analyzeCodeQuality(content: string, filename: string): Finding[] {
    const findings: Finding[] = []
    const lines = content.split('\n')

    lines.forEach((line, index) => {
      const lineNum = index + 1
      
      // Check line length
      if (line.length > 120) {
        findings.push({
          type: 'style',
          severity: 'low',
          rule: 'line_too_long',
          message: `Line exceeds 120 characters (${line.length})`,
          line: lineNum,
          confidence: 1.0,
        })
      }

      // Check for TODO/FIXME comments
      if (line.includes('TODO') || line.includes('FIXME')) {
        findings.push({
          type: 'style',
          severity: 'low',
          rule: 'todo_comment',
          message: 'TODO/FIXME comment found',
          line: lineNum,
          confidence: 1.0,
        })
      }

      // Check for hardcoded secrets (basic patterns)
      const secretPatterns = [
        /password\s*=\s*["'][^"']+["']/i,
        /api[_-]?key\s*=\s*["'][^"']+["']/i,
        /secret\s*=\s*["'][^"']+["']/i,
        /token\s*=\s*["'][^"']+["']/i,
      ]

      secretPatterns.forEach(pattern => {
        if (pattern.test(line)) {
          findings.push({
            type: 'security_issue',
            severity: 'critical',
            rule: 'hardcoded_secret',
            message: 'Potential hardcoded secret detected',
            line: lineNum,
            confidence: 0.8,
          })
        }
      })
    })

    return findings
  }
}
