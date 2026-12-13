import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // The repo-root AGENTS.md is the single rule source for agents; stop next dev writing its own.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },
  turbopack: {
    rules: {
      '*.css': {
        loaders: ['@tailwindcss/turbopack'],
        as: '*.css',
      },
    },
  },
};

export default nextConfig;
