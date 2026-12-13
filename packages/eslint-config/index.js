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
      files: ['apps/worker/**'],
      rules: { 'no-console': 'off' },
    },
    prettier,
  );
}
