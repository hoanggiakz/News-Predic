// Conventional Commits (AGENTS.md section 7). Scopes are suggestions from spec 000 R6, so an
// unknown scope only warns.
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'scope-enum': [
      1,
      'always',
      ['web', 'worker', 'core', 'sources', 'ai', 'bot', 'db', 'config', 'format', 'docs', 'ci'],
    ],
  },
};
