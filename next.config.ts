import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // Docker runs the standalone server; Vercel builds its own output (VERCEL=1 during its builds).
  output: process.env.VERCEL ? undefined : 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  // Type errors still fail the build; no ESLint config yet.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
