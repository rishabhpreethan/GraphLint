/** @type {import('next').NextConfig} */
const nextConfig = {
  experimental: {
    serverComponentsExternalPackages: ['acorn', 'ts-morph']
  },
  env: {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
  },
  webpack: (config, { isServer }) => {
    // Avoid resolving Node-only modules in client bundles (used by ts-morph)
    config.resolve = config.resolve || {}
    config.resolve.fallback = {
      ...(config.resolve.fallback || {}),
      'perf_hooks': false,
      'source-map-support': false,
      fs: false,
      path: false,
      module: false,
    }
    return config
  }
}

module.exports = nextConfig
