// `pnpm db:seed` (spec 001 R2): loads config/seed/niches.yaml into the database. Prints one JSON line.
import process from 'node:process';
import { fileURLToPath } from 'node:url';

import { loadEnv } from '@htr/config';
import { loadNicheConfig } from '@htr/config/node';

import { createDbClient } from '../src/client';
import { runNicheSeed } from '../src/seed/run-seed';
import { SupabaseNicheSeedRepository } from '../src/supabase/seed-repository';

const SEED_FILE = fileURLToPath(new URL('../../../config/seed/niches.yaml', import.meta.url));

async function main(): Promise<void> {
  // The seed writes with the secret key, like the worker, so it reads the worker's variables.
  // A problem names the variable only, never its value (BR-503).
  const env = loadEnv('worker', process.env, { require: ['SUPABASE_URL', 'SUPABASE_SECRET_KEY'] });
  const url = env.SUPABASE_URL;
  const secretKey = env.SUPABASE_SECRET_KEY;
  if (url === undefined || secretKey === undefined) throw new Error('unreachable: required above');

  const config = await loadNicheConfig(SEED_FILE);
  const repository = new SupabaseNicheSeedRepository(createDbClient({ url, secretKey }));
  const result = await runNicheSeed(repository, config);
  process.stdout.write(`${JSON.stringify({ step: 'db:seed', status: 'succeeded', ...result })}\n`);
}

main().catch((error: unknown) => {
  const name = error instanceof Error ? error.name : 'Error';
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`${JSON.stringify({ step: 'db:seed', status: 'failed', name, message })}\n`);
  process.exitCode = 1;
});
