// Spec 001 §3.2: runs the Supabase CLI with the CLI-only variables from the repo's .env.local, so
// `link`, `db push` and `gen types` work without anyone opening or printing that file (BR-503).
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { URL, fileURLToPath } from 'node:url';
import { parseEnv } from 'node:util';

export const CLI_ENV_NAMES = [
  'SUPABASE_PROJECT_REF',
  'SUPABASE_ACCESS_TOKEN',
  'SUPABASE_DB_PASSWORD',
];

const ENV_FILE = fileURLToPath(new URL('../../../.env.local', import.meta.url));
const DB_DIR = fileURLToPath(new URL('..', import.meta.url));
// Where `supabase link` records the linked project.
const LINKED_REF_FILE = join(DB_DIR, 'supabase', '.temp', 'project-ref');
// Generated types can be large; the default 1 MiB buffer is too small.
const MAX_STDOUT_BYTES = 64 * 1024 * 1024;

/**
 * BR-503: the CLI gets only its own three variables from the file, never the app's secrets.
 * A variable already set in the environment (as in CI) wins over the file.
 */
export function buildCliEnv(baseEnv, fileEnv) {
  const env = { ...baseEnv };
  for (const name of CLI_ENV_NAMES) {
    if (!env[name] && fileEnv[name]) env[name] = fileEnv[name];
  }
  return env;
}

/** Names only: a value must never reach the terminal. */
export function missingCliEnvNames(env) {
  return CLI_ENV_NAMES.filter((name) => !env[name]);
}

/** A leading `--out=<path>` sends the CLI's stdout to that file, written only on success. */
export function parseArgs(argv) {
  const [first, ...rest] = argv;
  if (first?.startsWith('--out=')) return { out: first.slice('--out='.length), cliArgs: rest };
  return { out: undefined, cliArgs: argv };
}

function readFileEnv() {
  return existsSync(ENV_FILE) ? parseEnv(readFileSync(ENV_FILE, 'utf8')) : {};
}

function runCli(args, env, captureStdout = false) {
  const cli = join(
    dirname(createRequire(import.meta.url).resolve('supabase/package.json')),
    'dist',
    'supabase.js',
  );
  return spawnSync(process.execPath, [cli, ...args], {
    cwd: DB_DIR,
    env,
    stdio: captureStdout ? ['inherit', 'pipe', 'inherit'] : 'inherit',
    maxBuffer: MAX_STDOUT_BYTES,
  });
}

function linkIfNeeded(env) {
  const ref = env.SUPABASE_PROJECT_REF;
  const linked = existsSync(LINKED_REF_FILE) ? readFileSync(LINKED_REF_FILE, 'utf8').trim() : '';
  if (linked === ref) return 0;
  // The CLI reads SUPABASE_DB_PASSWORD from the environment, so the password is never an argument.
  return runCli(['link', '--project-ref', ref], env).status ?? 1;
}

function main() {
  const { out, cliArgs } = parseArgs(process.argv.slice(2));
  const env = buildCliEnv(process.env, readFileEnv());

  const missing = missingCliEnvNames(env);
  if (missing.length > 0) {
    process.stderr.write(`Set these in .env.local (Supabase CLI only): ${missing.join(', ')}\n`);
    return 1;
  }

  const linkStatus = linkIfNeeded(env);
  if (linkStatus !== 0) return linkStatus;

  const result = runCli(cliArgs, env, out !== undefined);
  if (result.status === 0 && out !== undefined) writeFileSync(join(DB_DIR, out), result.stdout);
  return result.status ?? 1;
}

if (import.meta.main) process.exitCode = main();
