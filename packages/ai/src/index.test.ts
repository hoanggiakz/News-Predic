import { describe, expect, it } from 'vitest';

import { PACKAGE_NAME } from './index';

describe('@htr/ai', () => {
  it('exposes its package name', () => {
    expect(PACKAGE_NAME).toBe('@htr/ai');
  });
});
