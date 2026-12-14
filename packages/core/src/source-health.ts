import { getQuotaDate } from './quota';

// BR-105: a source failing this many scans in a row needs the admin's attention.
export const SOURCE_FAILING_ALERT_THRESHOLD = 3;

// Marker stored in lastError when a category has no trending chart (plan spec 001 Q5).
export const UNSUPPORTED_CATEGORY_ERROR = 'unsupported_category';

export type SourceHealth = {
  sourceKey: string;
  consecutiveFailures: number;
  lastSuccessAt: Date | null;
  lastFailureAt: Date | null;
  lastError: string | null;
};

export type SourceCallOutcome =
  | { kind: 'success' }
  /** `error` must already be free of secrets (BR-503). */
  | { kind: 'failure'; error: string }
  | { kind: 'unsupported_category' };

function emptyHealth(sourceKey: string): SourceHealth {
  return {
    sourceKey,
    consecutiveFailures: 0,
    lastSuccessAt: null,
    lastFailureAt: null,
    lastError: null,
  };
}

/** BR-105: the health of `sourceKey` after one call, given its previous state (null if never seen). */
export function nextSourceHealth(
  previous: SourceHealth | null,
  sourceKey: string,
  outcome: SourceCallOutcome,
  now: Date,
): SourceHealth {
  const base = previous ?? emptyHealth(sourceKey);
  switch (outcome.kind) {
    case 'success':
      return { ...base, consecutiveFailures: 0, lastSuccessAt: now };
    case 'failure':
      return {
        ...base,
        consecutiveFailures: base.consecutiveFailures + 1,
        lastFailureAt: now,
        lastError: outcome.error,
      };
    case 'unsupported_category':
      // Not a source failure: the chart simply does not exist, so the failure count is untouched.
      return { ...base, lastFailureAt: now, lastError: UNSUPPORTED_CATEGORY_ERROR };
  }
}

/** BR-105: whether the source has failed enough scans in a row to alert the admin. */
export function shouldAlertSourceFailing(
  health: SourceHealth,
  threshold: number = SOURCE_FAILING_ALERT_THRESHOLD,
): boolean {
  return health.consecutiveFailures >= threshold;
}

/**
 * Spec 001 R8: warn about an unsupported category once per quota day. `previous` is the state
 * before this call; it already holds today's marker if an earlier scan today warned.
 */
export function shouldWarnUnsupportedCategory(previous: SourceHealth | null, now: Date): boolean {
  if (previous?.lastError !== UNSUPPORTED_CATEGORY_ERROR || previous.lastFailureAt === null) {
    return true;
  }
  return getQuotaDate(previous.lastFailureAt) !== getQuotaDate(now);
}
