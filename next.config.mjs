/** @type {import('next').NextConfig} */
const nextConfig = {
  // Self-contained server bundle (.next/standalone) for the Docker image on AWS: smaller and
  // faster to start than a full node_modules install. Render's `next start` is unaffected.
  output: 'standalone',
  poweredByHeader: false,
  async headers() {
    // Baseline security headers on every response. The CSP restricts only framing, plugins and
    // <base>, so it cannot break scripts, styles or third-party calls the app makes; HSTS is safe
    // because Caddy serves this host over HTTPS only and redirects plain HTTP.
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
    ];
  },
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
