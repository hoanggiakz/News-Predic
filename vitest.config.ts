import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Each app and package is its own project; shared config packages have no tests.
    projects: ['apps/*', 'packages/*', '!packages/tsconfig', '!packages/eslint-config'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      include: ['apps/*/src/**', 'packages/*/src/**'],
    },
  },
});
