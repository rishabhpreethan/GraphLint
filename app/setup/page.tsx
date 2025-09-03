export default function Setup() {
  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="mb-8">
          <h1 className="text-3xl font-bold text-gray-900 dark:text-white">
            GitHub App Setup
          </h1>
          <p className="mt-2 text-gray-600 dark:text-gray-300">
            Follow these steps to connect your repositories to GraphLint
          </p>
        </div>

        <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-8">
          <div className="space-y-8">
            {/* Step 1 */}
            <div className="flex">
              <div className="flex-shrink-0">
                <div className="flex items-center justify-center w-8 h-8 bg-blue-600 rounded-full">
                  <span className="text-white font-semibold">1</span>
                </div>
              </div>
              <div className="ml-4">
                <h3 className="text-lg font-medium text-gray-900 dark:text-white">
                  Create GitHub App
                </h3>
                <div className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                  <p className="mb-4">
                    Go to your GitHub Settings → Developer settings → GitHub Apps → New GitHub App
                  </p>
                  <div className="bg-gray-50 dark:bg-gray-700 rounded-md p-4">
                    <h4 className="font-medium mb-2">Required Configuration:</h4>
                    <ul className="space-y-1 text-sm">
                      <li><strong>GitHub App name:</strong> GraphLint (or your choice)</li>
                      <li><strong>Homepage URL:</strong> https://your-app.vercel.app</li>
                      <li><strong>Webhook URL:</strong> https://your-app.vercel.app/api/webhooks/github</li>
                      <li><strong>Webhook secret:</strong> Generate a secure random string</li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>

            {/* Step 2 */}
            <div className="flex">
              <div className="flex-shrink-0">
                <div className="flex items-center justify-center w-8 h-8 bg-blue-600 rounded-full">
                  <span className="text-white font-semibold">2</span>
                </div>
              </div>
              <div className="ml-4">
                <h3 className="text-lg font-medium text-gray-900 dark:text-white">
                  Set Permissions
                </h3>
                <div className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                  <div className="bg-gray-50 dark:bg-gray-700 rounded-md p-4">
                    <h4 className="font-medium mb-2">Repository Permissions:</h4>
                    <ul className="space-y-1 text-sm">
                      <li>• <strong>Contents:</strong> Read</li>
                      <li>• <strong>Pull requests:</strong> Read & Write</li>
                      <li>• <strong>Metadata:</strong> Read</li>
                    </ul>
                    <h4 className="font-medium mb-2 mt-4">Subscribe to Events:</h4>
                    <ul className="space-y-1 text-sm">
                      <li>• Pull request</li>
                      <li>• Pull request review</li>
                    </ul>
                  </div>
                </div>
              </div>
            </div>

            {/* Step 3 */}
            <div className="flex">
              <div className="flex-shrink-0">
                <div className="flex items-center justify-center w-8 h-8 bg-blue-600 rounded-full">
                  <span className="text-white font-semibold">3</span>
                </div>
              </div>
              <div className="ml-4">
                <h3 className="text-lg font-medium text-gray-900 dark:text-white">
                  Configure Environment Variables
                </h3>
                <div className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                  <p className="mb-4">
                    Add these environment variables to your Vercel project or .env.local:
                  </p>
                  <div className="bg-gray-900 rounded-md p-4 overflow-x-auto">
                    <pre className="text-green-400 text-xs">
{`GITHUB_APP_ID=your_app_id
GITHUB_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----
your_private_key_here
-----END PRIVATE KEY-----"
GITHUB_WEBHOOK_SECRET=your_webhook_secret
SUPABASE_URL=your_supabase_url
SUPABASE_ANON_KEY=your_supabase_anon_key
GEMINI_API_KEY=your_gemini_api_key
DATABASE_URL=your_database_url`}
                    </pre>
                  </div>
                </div>
              </div>
            </div>

            {/* Step 4 */}
            <div className="flex">
              <div className="flex-shrink-0">
                <div className="flex items-center justify-center w-8 h-8 bg-blue-600 rounded-full">
                  <span className="text-white font-semibold">4</span>
                </div>
              </div>
              <div className="ml-4">
                <h3 className="text-lg font-medium text-gray-900 dark:text-white">
                  Install & Test
                </h3>
                <div className="mt-2 text-sm text-gray-600 dark:text-gray-300">
                  <p className="mb-4">
                    Install the GitHub App on your repositories and create a test pull request.
                  </p>
                  <div className="bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800 rounded-md p-4">
                    <p className="text-blue-800 dark:text-blue-200">
                      <strong>💡 Tip:</strong> Check the Vercel function logs to see webhook events being processed.
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-gray-200 dark:border-gray-700">
            <div className="flex justify-between">
              <a
                href="https://github.com/settings/apps/new"
                target="_blank"
                rel="noopener noreferrer"
                className="bg-gray-900 hover:bg-gray-800 text-white px-4 py-2 rounded-md text-sm font-medium"
              >
                Create GitHub App →
              </a>
              <a
                href="/dashboard"
                className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-md text-sm font-medium"
              >
                Go to Dashboard
              </a>
            </div>
          </div>
        </div>

        {/* Additional Resources */}
        <div className="mt-8 bg-white dark:bg-gray-800 rounded-lg shadow p-6">
          <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-4">
            Additional Resources
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <a
              href="https://docs.github.com/en/developers/apps/building-github-apps/creating-a-github-app"
              target="_blank"
              rel="noopener noreferrer"
              className="block p-4 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700"
            >
              <h4 className="font-medium text-gray-900 dark:text-white">GitHub Apps Documentation</h4>
              <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">
                Official guide for creating and configuring GitHub Apps
              </p>
            </a>
            <a
              href="https://vercel.com/docs/concepts/projects/environment-variables"
              target="_blank"
              rel="noopener noreferrer"
              className="block p-4 border border-gray-200 dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-700"
            >
              <h4 className="font-medium text-gray-900 dark:text-white">Vercel Environment Variables</h4>
              <p className="text-sm text-gray-600 dark:text-gray-300 mt-1">
                How to configure environment variables in Vercel
              </p>
            </a>
          </div>
        </div>
      </div>
    </div>
  )
}
