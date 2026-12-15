import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type { Database } from './database.types';

export type { Database } from './database.types';

export type DbClient = SupabaseClient<Database>;

export type DbClientOptions = {
  url: string;
  /** Secret key (sb_secret_…): runs as service_role and bypasses RLS, so server side only. */
  secretKey: string;
};

/**
 * Spec 001 R7: the worker's database client. It never reads the environment; the caller passes
 * values already validated by @htr/config, so tests and jobs control exactly what it gets.
 */
export function createDbClient({ url, secretKey }: DbClientOptions): DbClient {
  return createClient<Database>(url, secretKey, {
    // A job is a short-lived CLI with no signed-in user: nothing to persist or refresh.
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
