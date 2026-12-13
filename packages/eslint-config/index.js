import js from '@eslint/js';
import prettier from 'eslint-config-prettier/flat';
import { defineConfig, globalIgnores } from 'eslint/config';
import tseslint from 'typescript-eslint';

/**
 * Shared flat config for the whole monorepo.
 * @param {{ rootDir: string }} options rootDir anchors the TypeScript project service.
 */
export function createConfig({ rootDir }) {
  return defineConfig(
    globalIgnores([
      '**/.next/',
      '**/dist/',
      '**/coverage/',
      '**/playwright-report/',
      '**/test-results/',
      '**/next-env.d.ts',
      // Local runtime files a VS Code extension writes; git-ignored and not project code.
      '.github/modernize/',
    ]),
    js.configs.recommended,
    tseslint.configs.recommendedTypeChecked,
    {
      languageOptions: {
        parserOptions: {
          projectService: true,
          tsconfigRootDir: rootDir,
        },
      },
      rules: {
        '@typescript-eslint/no-explicit-any': 'error',
        '@typescript-eslint/ban-ts-comment': [
          'error',
          {
            'ts-ignore': true,
            'ts-nocheck': true,
            'ts-expect-error': 'allow-with-description',
            minimumDescriptionLength: 10,
          },
        ],
        '@typescript-eslint/no-floating-promises': 'error',
        // Debug logging must not ship; the worker is the only place that logs (structured JSON).
        'no-console': ['error', { allow: ['warn', 'error'] }],
      },
    },
    {
      // Plain JS config files are not part of any tsconfig, so type-aware rules cannot run on them.
      files: ['**/*.js', '**/*.cjs', '**/*.mjs'],
      extends: [tseslint.configs.disableTypeChecked],
    },
    {
      // Declared by hand to avoid adding the `globals` package for a few tool config files.
      files: ['**/*.cjs'],
      languageOptions: {
        sourceType: 'commonjs',
        globals: { module: 'writable', require: 'readonly', __dirname: 'readonly' },
      },
    },
    {
      files: ['apps/worker/**'],
      rules: { 'no-console': 'off' },
    },
    {
      // packages/core holds pure business rules: no I/O, so every rule stays testable with fixtures.
      files: ['packages/core/**'],
      rules: {
        'no-restricted-imports': [
          'error',
          {
            patterns: [
              {
                group: ['@htr/*'],
                message: 'packages/core must not depend on other workspace packages.',
              },
              {
                group: [
                  '@supabase/*',
                  'pg',
                  'grammy',
                  'undici',
                  'axios',
                  'node-fetch',
                  'ky',
                  'got',
                  'openai',
                  '@anthropic-ai/*',
                  '@google/genai',
                  '@google/generative-ai',
                  'http',
                  'https',
                  'net',
                  'tls',
                  'dgram',
                  'node:http',
                  'node:https',
                  'node:net',
                  'node:tls',
                  'node:dgram',
                ],
                message: 'packages/core must not do network or database I/O.',
              },
            ],
          },
        ],
        'no-restricted-globals': [
          'error',
          ...['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource'].map((name) => ({
            name,
            message: 'packages/core must not do network I/O.',
          })),
        ],
      },
    },
    prettier,
  );
}
