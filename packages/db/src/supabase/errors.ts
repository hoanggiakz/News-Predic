/** What supabase-js reports for a failed query; only these fields are ever read. */
type QueryError = { message: string; code?: string };

/**
 * A failed database call. Holds PostgREST's message and code only, never the URL or key (BR-503),
 * so the worker can log it as is.
 */
export class DbError extends Error {
  readonly operation: string;
  readonly code: string | null;

  constructor(operation: string, cause: QueryError) {
    super(`${operation} failed: ${cause.message}`);
    this.name = 'DbError';
    this.operation = operation;
    this.code = cause.code ?? null;
  }
}

/** Returns the rows of a query, or throws a DbError: supabase-js returns errors instead. */
export function rowsOf<T>(
  operation: string,
  result: { data: T[] | null; error: QueryError | null },
): T[] {
  if (result.error) throw new DbError(operation, result.error);
  return result.data ?? [];
}

/** For writes whose rows are not needed. */
export function ensureOk(operation: string, result: { error: QueryError | null }): void {
  if (result.error) throw new DbError(operation, result.error);
}

/** For `count: 'exact', head: true` queries. */
export function countOf(
  operation: string,
  result: { count: number | null; error: QueryError | null },
): number {
  if (result.error) throw new DbError(operation, result.error);
  if (result.count === null) throw new DbError(operation, { message: 'no count returned' });
  return result.count;
}
