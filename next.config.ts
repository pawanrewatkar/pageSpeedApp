import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Pin the project root (prevents Next.js picking up lockfiles from parent folders).
  turbopack: { root: process.cwd() },
  // Headless Chrome packages used by the Website Audit must not be bundled.
  serverExternalPackages: ['@sparticuz/chromium', 'playwright-core'],
};

export default nextConfig;
