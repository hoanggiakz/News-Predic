import { describe, expect, it } from 'vitest';

import { isItemFresh } from './freshness';

const NOW = new Date('2026-12-16T10:00:00Z');

describe('isItemFresh', () => {
  it('BR-201: an item exactly 72 hours old is still fresh', () => {
    expect(isItemFresh(new Date('2026-12-13T10:00:00Z'), NOW, 72)).toBe(true);
  });

  it('BR-201: an item 72 hours and one second old is stale', () => {
    expect(isItemFresh(new Date('2026-12-13T09:59:59Z'), NOW, 72)).toBe(false);
  });

  it('BR-201: an item dated after now is fresh', () => {
    expect(isItemFresh(new Date('2026-12-16T10:05:00Z'), NOW, 72)).toBe(true);
  });

  it('BR-201: the age limit comes from the caller', () => {
    const published = new Date('2026-12-15T10:00:00Z');
    expect(isItemFresh(published, NOW, 24)).toBe(true);
    expect(isItemFresh(published, NOW, 23)).toBe(false);
  });

  it('BR-201: compares instants, whatever offset the source wrote', () => {
    // 17:00 in Ho Chi Minh City (UTC+7) on 13 Dec is 10:00 UTC: exactly 72 hours before NOW.
    expect(isItemFresh(new Date('2026-12-13T17:00:00+07:00'), NOW, 72)).toBe(true);
    expect(isItemFresh(new Date('2026-12-13T16:59:59+07:00'), NOW, 72)).toBe(false);
  });
});
