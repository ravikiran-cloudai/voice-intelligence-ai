import type {NextConfig} from 'next';

// Where the FastAPI backend runs. Override with BACKEND_URL=http://host:port npm run dev
const BACKEND_URL = process.env.BACKEND_URL ?? 'http://127.0.0.1:8000';

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,

  // The browser calls same-origin paths; Next.js proxies them to FastAPI.
  // This avoids CORS and keeps the backend unchanged.
  async rewrites() {
    return [
      {source: '/persisted', destination: `${BACKEND_URL}/persisted`},
      {source: '/persisted/:path*', destination: `${BACKEND_URL}/persisted/:path*`},
      {source: '/health', destination: `${BACKEND_URL}/health`},
      {source: '/docs', destination: `${BACKEND_URL}/docs`},
      {source: '/openapi.json', destination: `${BACKEND_URL}/openapi.json`},
    ];
  },

  experimental: {
    // Transcribing or analyzing a long meeting can take minutes; the default proxy timeout is 30 s.
    proxyTimeout: 10 * 60 * 1000,
  },
};

export default nextConfig;
