import type { NextConfig } from 'next';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(self), geolocation=(), payment=()' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  agentRules: false,
  reactStrictMode: true,
  // The app only: tests and scripts are checked by `npm run typecheck`, and leaving them out keeps the build inside a small host's memory.
  // A host with 512 MB cannot hold the type checker; there BUILD_SKIP_TYPECHECK=1 relies on CI having run it on the same commit.
  typescript: { tsconfigPath: 'tsconfig.build.json', ignoreBuildErrors: process.env.BUILD_SKIP_TYPECHECK === '1' },
  distDir: process.env.NEXT_DIST_DIR || '.next',
  serverExternalPackages: ['mongodb', 'cloudinary', 'sharp', '@node-rs/argon2'],
  outputFileTracingIncludes: { '/api/media/**': ['./seed-assets/**'] },
  experimental: { serverActions: { bodySizeLimit: '1mb' } },
  async headers() {
    return [{ source: '/(.*)', headers: securityHeaders }];
  },
};
export default nextConfig;
