import type { HotThresholds } from '@htr/core';
import { z } from 'zod';

// BR-205 defaults, used when app_settings.thresholds is missing (spec 003 plan P1).
export const DEFAULT_HOT_THRESHOLDS = { instant: 80, digest: 50 } as const;

const hotScore = z.int().min(0).max(100);
export const thresholdsSchema = z.strictObject({ instant: hotScore, digest: hotScore });

/** A one-sided override: the seed YAML and the niches table may set only one side (null = unset). */
export type ThresholdOverride =
  { instant?: number | null | undefined; digest?: number | null | undefined } | null | undefined;

export function checkThresholdOrder(
  thresholds: HotThresholds,
  path: (string | number)[],
  ctx: z.RefinementCtx,
): void {
  // BR-205: instant must sit strictly above digest or the hot levels overlap.
  if (thresholds.instant <= thresholds.digest) {
    ctx.addIssue({
      code: 'custom',
      path,
      message: `thresholds.instant (${thresholds.instant}) must be greater than thresholds.digest (${thresholds.digest})`,
    });
  }
}

/** Each side falls back to the defaults on its own (plan P1). */
export function effectiveThresholds(
  defaults: HotThresholds,
  override: ThresholdOverride,
): HotThresholds {
  return {
    instant: override?.instant ?? defaults.instant,
    digest: override?.digest ?? defaults.digest,
  };
}

const resolvedSchema = thresholdsSchema.superRefine((thresholds, ctx) => {
  checkThresholdOrder(thresholds, [], ctx);
});

export class HotThresholdsError extends Error {
  constructor(details: string) {
    super(`Invalid app_settings.thresholds: ${details}`);
    this.name = 'HotThresholdsError';
  }
}

/**
 * Validates the raw value of app_settings.thresholds (the seed writes it from
 * defaults.thresholds). Missing value or side falls back to the BR-205 defaults; the merged pair
 * must keep instant above digest.
 */
export function resolveHotThresholds(value: unknown): HotThresholds {
  let provided: z.output<ReturnType<typeof thresholdsSchema.partial>> = {};
  if (value !== undefined && value !== null) {
    const parsed = thresholdsSchema.partial().safeParse(value);
    if (!parsed.success) throw new HotThresholdsError(z.prettifyError(parsed.error));
    provided = parsed.data;
  }
  const result = resolvedSchema.safeParse(effectiveThresholds(DEFAULT_HOT_THRESHOLDS, provided));
  if (!result.success) throw new HotThresholdsError(z.prettifyError(result.error));
  return result.data;
}
