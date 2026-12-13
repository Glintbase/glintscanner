/** @type {import('next').NextConfig} */
const nextConfig = {
  // Self-contained server bundle (.next/standalone) for the Docker image on AWS: smaller and
  // faster to start than a full node_modules install. Render's `next start` is unaffected.
  output: 'standalone',
  async rewrites() {
    // Local fallback storage proxy — only in development
    if (process.env.NODE_ENV === 'production' && process.env.ENABLE_FALLBACK_STORAGE !== 'true') {
      return [];
    }
    if (process.env.DISABLE_FALLBACK_STORAGE === 'true') {
      return [];
    }
    return [
      {
        source: '/api/fallback-storage/:path*',
        destination: 'http://127.0.0.1:8000/api/fallback-storage/:path*',
      },
    ];
  },
};

export default nextConfig;
