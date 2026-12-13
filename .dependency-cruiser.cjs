// Package boundaries from AGENTS.md section 4 and spec 000 R4.
// Overlaps the ESLint rules on packages/core on purpose: this layer also sees resolved
// workspace paths and catches cycles, which ESLint cannot.

const NETWORK_OR_DB_MODULES = [
  '@supabase/',
  'pg',
  'grammy',
  'undici',
  'axios',
  'node-fetch',
  'ky',
  'got',
  'openai',
  '@anthropic-ai/',
  '@google/genai',
  '@google/generative-ai',
];

// Matches both a resolved path (node_modules/<name>) and a bare, possibly unresolved, specifier.
const networkOrDbPath = `(^|node_modules/)(${NETWORK_OR_DB_MODULES.map((name) =>
  name.endsWith('/') ? name.replace('/', '\\/') : `${name}($|/)`,
).join('|')})`;

/** @type {import('dependency-cruiser').IConfiguration} */
module.exports = {
  forbidden: [
    {
      name: 'no-circular',
      comment: 'Circular dependencies make packages impossible to reason about or test alone.',
      severity: 'error',
      from: {},
      to: { circular: true },
    },
    {
      name: 'packages-not-to-apps',
      comment: 'Dependencies flow apps -> packages only (AGENTS.md section 4).',
      severity: 'error',
      from: { path: '^packages/' },
      to: { path: '^apps/' },
    },
    {
      name: 'core-not-to-workspace',
      comment: 'packages/core depends on no other workspace package (AGENTS.md section 4).',
      severity: 'error',
      from: { path: '^packages/core/' },
      to: { path: '^(packages/(?!core/)|apps/|@htr/)' },
    },
    {
      name: 'core-not-to-network-or-db',
      comment: 'packages/core is pure business logic: no network or database I/O.',
      severity: 'error',
      from: { path: '^packages/core/' },
      to: { path: networkOrDbPath },
    },
    {
      name: 'core-not-to-node-network',
      comment: 'packages/core is pure business logic: no network I/O.',
      severity: 'error',
      from: { path: '^packages/core/' },
      to: { dependencyTypes: ['core'], path: '^(node:)?(http|https|http2|net|tls|dgram)$' },
    },
    {
      name: 'format-no-dependencies',
      comment:
        'packages/format imports no workspace package and has no runtime dependency: only Intl, ' +
        'so web and bot render identical text (spec 000 R4, docs/design/tokens.md). Tests may use vitest.',
      severity: 'error',
      from: { path: '^packages/format/', pathNot: '(\\.test\\.ts$|^packages/format/tests/)' },
      to: { pathNot: '^packages/format/' },
    },
  ],
  options: {
    doNotFollow: { path: 'node_modules' },
    exclude: { path: '(^|/)(\\.next|dist|coverage|playwright-report|test-results)/' },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: 'tsconfig.json' },
  },
};
