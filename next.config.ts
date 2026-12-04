import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Pin the project root (prevents Next.js picking up lockfiles from parent folders).
  turbopack: { root: process.cwd() },
  // Headless Chrome packages used by the Website Audit must not be bundled.
  serverExternalPackages: ['@sparticuz/chromium', 'playwright-core'],
  // The serverless Chromium binary is read from disk at runtime, so Vercel must be told to upload it.
  outputFileTracingIncludes: { '/api/audit': ['./node_modules/@sparticuz/chromium/bin/**', './node_modules/playwright-core/**', './node_modules/axe-core/axe.min.js'] },
};

export default nextConfig;
