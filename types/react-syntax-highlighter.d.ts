declare module 'react-syntax-highlighter' {
  import * as React from 'react'
  export interface SyntaxHighlighterProps {
    language?: string
    style?: any
    customStyle?: React.CSSProperties
    wrapLongLines?: boolean
    children?: React.ReactNode
  }
  export class Prism extends React.Component<SyntaxHighlighterProps> {}
  export class LightAsync extends React.Component<SyntaxHighlighterProps> {}
  export class Light extends React.Component<SyntaxHighlighterProps> {}
  const SyntaxHighlighter: React.ComponentType<SyntaxHighlighterProps>
  export default SyntaxHighlighter
}

declare module 'react-syntax-highlighter/dist/esm/styles/prism' {
  const styles: Record<string, any>
  export const oneDark: any
  export default styles
}
