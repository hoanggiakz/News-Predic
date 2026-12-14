import { describe, expect, it } from 'vitest';

import { resolveScanStatus } from './scan-status';

describe('resolveScanStatus', () => {
  it('is succeeded when every call succeeded', () => {
    expect(resolveScanStatus({ failedCalls: 0, itemCount: 120, quotaExhausted: false })).toBe(
      'succeeded',
    );
  });

  it('is succeeded when every call succeeded even if they returned no items', () => {
    expect(resolveScanStatus({ failedCalls: 0, itemCount: 0, quotaExhausted: false })).toBe(
      'succeeded',
    );
  });

  it('BR-105: is partial when a call failed but other calls brought items', () => {
    expect(resolveScanStatus({ failedCalls: 1, itemCount: 80, quotaExhausted: false })).toBe(
      'partial',
    );
  });

  it('BR-105: is failed when calls failed and no item came in', () => {
    expect(resolveScanStatus({ failedCalls: 3, itemCount: 0, quotaExhausted: false })).toBe(
      'failed',
    );
  });

  it('BR-102: is partial when the scan stopped on quotaExceeded', () => {
    expect(resolveScanStatus({ failedCalls: 0, itemCount: 40, quotaExhausted: true })).toBe(
      'partial',
    );
    expect(resolveScanStatus({ failedCalls: 0, itemCount: 0, quotaExhausted: true })).toBe(
      'partial',
    );
  });
});
