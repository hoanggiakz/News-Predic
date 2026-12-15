import { fileURLToPath } from 'node:url';

import { loadNicheConfig } from '@htr/config/node';

import { loadJobEnv } from './env';
import { CliUsageError, buildJobLog, parseCliArgs } from './jobs';

// Until the dashboard owns niche config (spec 007), the seed file is the source of truth.
const NICHE_CONFIG_PATH = fileURLToPath(
  new URL('../../../config/seed/niches.yaml', import.meta.url),
);

const EXIT_FAILURE = 1;
const EXIT_USAGE = 2;

// One JSON object per line so log collectors can parse every line on its own.
function writeLine(stream: NodeJS.WritableStream, entry: object): void {
  stream.write(`${JSON.stringify(entry)}\n`);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function main(argv: readonly string[]): Promise<number> {
  const startedAt = new Date();

  let args;
  try {
    args = parseCliArgs(argv);
  } catch (error) {
    if (!(error instanceof CliUsageError)) throw error;
    writeLine(process.stderr, { status: 'usage_error', error: error.message });
    return EXIT_USAGE;
  }

  try {
    // Spec 001 R10: fail before any work when a variable this job needs is missing. The error
    // names variables only, never values (BR-503).
    loadJobEnv(args.job, args.dryRun);
  } catch (error) {
    writeLine(process.stderr, { job: args.job, status: 'config_error', error: messageOf(error) });
    return EXIT_FAILURE;
  }

  try {
    await loadNicheConfig(NICHE_CONFIG_PATH);
  } catch (error) {
    writeLine(process.stderr, { job: args.job, status: 'config_error', error: messageOf(error) });
    return EXIT_FAILURE;
  }

  writeLine(process.stdout, buildJobLog(args.job, 'noop', startedAt, new Date()));
  return 0;
}

try {
  process.exitCode = await main(process.argv.slice(2));
} catch (error) {
  writeLine(process.stderr, { status: 'failed', error: messageOf(error) });
  process.exitCode = EXIT_FAILURE;
}
