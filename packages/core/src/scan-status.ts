// data-model.md scans.status.
export const SCAN_STATUSES = ['running', 'succeeded', 'partial', 'failed'] as const;
export type ScanStatus = (typeof SCAN_STATUSES)[number];
export type FinalScanStatus = Exclude<ScanStatus, 'running'>;

export type ScanOutcome = {
  /** Source calls that failed after retries. Skipped calls and unsupported categories do not count. */
  failedCalls: number;
  /** Valid items collected in this scan. */
  itemCount: number;
  /** True when YouTube reported quotaExceeded and the scan stopped early. */
  quotaExhausted: boolean;
};

/**
 * Spec 001 R5 step 6 and R6: every call succeeded → succeeded; some failed but data came in →
 * partial; nothing came in → failed. A quota stop always ends partial: the scan did what it could.
 */
export function resolveScanStatus({
  failedCalls,
  itemCount,
  quotaExhausted,
}: ScanOutcome): FinalScanStatus {
  if (quotaExhausted) return 'partial';
  if (failedCalls === 0) return 'succeeded';
  return itemCount > 0 ? 'partial' : 'failed';
}
