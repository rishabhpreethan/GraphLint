export default function Dashboard() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-50 dark:bg-gray-900 px-6">
      <div className="max-w-2xl text-center">
        <h1 className="text-3xl font-bold text-gray-900 dark:text-white">Dashboard Deprecated</h1>
        <p className="mt-3 text-gray-600 dark:text-gray-300">
          The legacy database-backed dashboard has been removed in stateless mode.
        </p>
        <p className="mt-2 text-gray-600 dark:text-gray-300">
          Use the <span className="font-semibold">/analyze</span> page to run on-demand PR analysis with a GitHub PAT.
        </p>
      </div>
    </div>
  )
}
