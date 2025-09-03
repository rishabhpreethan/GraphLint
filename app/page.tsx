import Link from 'next/link'
import Image from 'next/image'
import Logo from '../Graphlintlogo.png'

export default function Home() {
  return (
    <main className="flex min-h-[70vh] flex-col items-center justify-center py-16">
      <div className="z-10 max-w-5xl w-full items-center justify-between font-mono text-sm lg:flex">
        <p className="fixed left-0 top-0 flex w-full justify-center border-b border-gray-300 bg-gradient-to-b from-zinc-200 pb-6 pt-8 backdrop-blur-2xl dark:border-neutral-800 dark:bg-zinc-800/30 dark:from-inherit lg:static lg:w-auto  lg:rounded-xl lg:border lg:bg-gray-200 lg:p-4 lg:dark:bg-zinc-800/30">
          GraphLint&nbsp;
          <code className="font-mono font-bold">v0.1.0</code>
        </p>
      </div>

      <div className="relative flex place-items-center">
        <div className="text-center">
          <div className="flex items-center justify-center gap-3 mb-3">
            <Image src={Logo} alt="GraphLint" width={48} height={48} className="rounded invert dark:invert-0" />
          </div>
          <h1 className="text-5xl font-extrabold mb-4 tracking-tight">GraphLint</h1>
          <p className="text-lg text-gray-700 dark:text-gray-300 mb-8 max-w-2xl">
            Intelligent code review powered by static analysis, machine learning, and LLMs. 
            Get deep insights into your pull requests with AST parsing, call graph analysis, 
            dead code detection, and AI-powered suggestions.
          </p>
          <div className="flex gap-4 justify-center">
            <Link 
              href="/analyze" 
              className="pixel-button hover:opacity-95 text-white font-semibold py-2 px-4 rounded"
            >
              Analyze PR
            </Link>
          </div>
        </div>
      </div>

      <div className="mt-12 grid text-center lg:max-w-5xl lg:w-full lg:grid-cols-4 lg:text-left gap-4">
        <div className="group pixel-card px-5 py-4 transition-transform hover:scale-[1.01]">
          <h2 className="mb-3 text-2xl font-semibold">
            Static Analysis{' '}
            <span className="inline-block transition-transform group-hover:translate-x-1 motion-reduce:transform-none">
              →
            </span>
          </h2>
          <p className="m-0 max-w-[30ch] text-sm opacity-50">
            AST parsing, CFG building, call graph analysis, and dead code detection.
          </p>
        </div>

        <div className="group pixel-card px-5 py-4 transition-transform hover:scale-[1.01]">
          <h2 className="mb-3 text-2xl font-semibold">
            AI Suggestions{' '}
            <span className="inline-block transition-transform group-hover:translate-x-1 motion-reduce:transform-none">
              →
            </span>
          </h2>
          <p className="m-0 max-w-[30ch] text-sm opacity-50">
            RAG-powered LLM suggestions with context from similar code patterns.
          </p>
        </div>

        <div className="group pixel-card px-5 py-4 transition-transform hover:scale-[1.01]">
          <h2 className="mb-3 text-2xl font-semibold">
            Visualizations{' '}
            <span className="inline-block transition-transform group-hover:translate-x-1 motion-reduce:transform-none">
              →
            </span>
          </h2>
          <p className="m-0 max-w-[30ch] text-sm opacity-50">
            Interactive call graphs, complexity metrics, and acceptance analytics.
          </p>
        </div>

        <div className="group pixel-card px-5 py-4 transition-transform hover:scale-[1.01]">
          <h2 className="mb-3 text-2xl font-semibold">
            Serverless{' '}
            <span className="inline-block transition-transform group-hover:translate-x-1 motion-reduce:transform-none">
              →
            </span>
          </h2>
          <p className="m-0 max-w-[30ch] text-sm opacity-50">
            Stateless and serverless for free Vercel deploys. No database required.
          </p>
        </div>
      </div>
    </main>
  )
}
