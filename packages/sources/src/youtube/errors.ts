import type { YoutubeOperation } from '@htr/core';

/**
 * Base for every YouTube failure. Carries the units the failed call still cost, so callers can
 * record quota even when a call throws. BR-503: no field ever holds the API key or a request URL.
 */
export class YoutubeError extends Error {
  readonly operation: YoutubeOperation;
  /** Not readonly: a multi-page call adds the units of its earlier pages before rethrowing. */
  unitsUsed: number;

  constructor(message: string, operation: YoutubeOperation, unitsUsed: number) {
    super(message);
    this.name = 'YoutubeError';
    this.operation = operation;
    this.unitsUsed = unitsUsed;
  }
}

/** Any API or transport failure not covered by the two specific errors below. */
export class YoutubeApiError extends YoutubeError {
  /** HTTP status, or null when no response arrived (network error, timeout). */
  readonly status: number | null;
  /** Google's error reason (e.g. keyInvalid, backendError), or a local one such as network_error. */
  readonly reason: string;

  constructor(
    message: string,
    details: {
      operation: YoutubeOperation;
      unitsUsed: number;
      status: number | null;
      reason: string;
    },
  ) {
    super(message, details.operation, details.unitsUsed);
    this.name = 'YoutubeApiError';
    this.status = details.status;
    this.reason = details.reason;
  }
}

/** BR-102: YouTube refused the call because the daily quota is spent. Never retried. */
export class QuotaExceededError extends YoutubeError {
  constructor(operation: YoutubeOperation) {
    super(`YouTube quota exceeded during ${operation}`, operation, 0);
    this.name = 'QuotaExceededError';
  }
}

/** Spec 001 R4: the category has no mostPopular chart in this region; the caller logs and skips. */
export class UnsupportedCategoryError extends YoutubeError {
  readonly categoryId: string;

  constructor(categoryId: string, unitsUsed: number) {
    super(`YouTube has no mostPopular chart for category ${categoryId}`, 'videos.list', unitsUsed);
    this.name = 'UnsupportedCategoryError';
    this.categoryId = categoryId;
  }
}
