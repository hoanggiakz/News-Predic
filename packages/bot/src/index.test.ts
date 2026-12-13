import { describe, expect, it } from 'vitest';

import { PACKAGE_NAME } from './index';

describe('@htr/bot', () => {
  it('exposes its package name', () => {
    expect(PACKAGE_NAME).toBe('@htr/bot');
  });
});
