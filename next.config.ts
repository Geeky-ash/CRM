import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  // Type errors still fail the build; no ESLint config yet.
  eslint: { ignoreDuringBuilds: true },
};

export default nextConfig;
