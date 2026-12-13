import { z } from 'zod';

// BR-504: business time zone; the only default the env layer supplies.
export const DEFAULT_APP_TIMEZONE = 'Asia/Ho_Chi_Minh';

function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    // Intl throws RangeError for unknown zones; that is the validation signal, not a failure.
    return false;
  }
}

const url = z.url({ protocol: /^https?$/ });
const secret = z.string().min(1);
const telegramChatId = z.string().regex(/^-?\d+$/);
const timezone = z.string().refine(isValidTimeZone).default(DEFAULT_APP_TIMEZONE);

// Every variable is optional in spec 000; each later spec drops `.optional()` for its own variables.
const webEnvSchema = z.object({
  SUPABASE_URL: url.optional(),
  SUPABASE_ANON_KEY: secret.optional(),
  // Server side only: must never reach a client bundle.
  SUPABASE_SERVICE_ROLE_KEY: secret.optional(),
  TELEGRAM_BOT_TOKEN: secret.optional(),
  TELEGRAM_WEBHOOK_SECRET: secret.optional(),
  APP_TIMEZONE: timezone,
});

const workerEnvSchema = z.object({
  SUPABASE_URL: url.optional(),
  SUPABASE_SERVICE_ROLE_KEY: secret.optional(),
  YOUTUBE_API_KEY: secret.optional(),
  // BR-107: stays optional until Meta approves threads_keyword_search.
  THREADS_ACCESS_TOKEN: secret.optional(),
  TELEGRAM_BOT_TOKEN: secret.optional(),
  TELEGRAM_ADMIN_CHAT_ID: telegramChatId.optional(),
  LLM_API_KEY: secret.optional(),
  LLM_MODEL: secret.optional(),
  APP_TIMEZONE: timezone,
});

export const envSchemas = {
  web: webEnvSchema,
  worker: workerEnvSchema,
} as const;

export type AppName = keyof typeof envSchemas;
export type Env<A extends AppName> = z.output<(typeof envSchemas)[A]>;
export type EnvVarName<A extends AppName> = keyof Env<A> & string;

export type EnvProblem = { name: string; reason: 'missing' | 'invalid' };

/** Carries only variable names and reasons, never values (BR-503). */
export class EnvValidationError extends Error {
  readonly problems: readonly EnvProblem[];

  constructor(app: AppName, problems: readonly EnvProblem[]) {
    const list = problems.map((p) => `${p.name} (${p.reason})`).join(', ');
    super(`Invalid environment for ${app}: ${list}`);
    this.name = 'EnvValidationError';
    this.problems = problems;
  }
}

export type LoadEnvOptions<A extends AppName> = {
  /** Variables to treat as required on top of the schema; lets tests and later specs tighten the contract. */
  require?: readonly EnvVarName<A>[];
};

export function loadEnv<A extends AppName>(
  app: A,
  source: Readonly<Record<string, string | undefined>> = process.env,
  options: LoadEnvOptions<A> = {},
): Env<A> {
  const schema = envSchemas[app];
  const names = Object.keys(schema.shape);

  // Only this app's variables are read; an empty string from a .env file means "not set".
  const input: Record<string, string | undefined> = {};
  for (const name of names) {
    const value = source[name];
    input[name] = value === '' ? undefined : value;
  }

  const problems: EnvProblem[] = [];
  for (const name of options.require ?? []) {
    if (input[name] === undefined) problems.push({ name, reason: 'missing' });
  }

  const result = schema.safeParse(input);
  if (!result.success) {
    // BR-503: build the report from issue paths only, so no value can leak into logs.
    for (const issue of result.error.issues) {
      const name = String(issue.path[0]);
      if (problems.some((p) => p.name === name)) continue;
      problems.push({ name, reason: input[name] === undefined ? 'missing' : 'invalid' });
    }
  }

  if (problems.length > 0 || !result.success) throw new EnvValidationError(app, problems);
  // TS cannot narrow envSchemas[app] by the generic A, so the parsed union is re-tied to A here.
  return result.data as Env<A>;
}
