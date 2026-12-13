import { describe, expect, it } from 'vitest';

import { PACKAGE_NAME } from './index';

describe('@htr/config', () => {
  it('exposes its package name', () => {
    expect(PACKAGE_NAME).toBe('@htr/config');
  });
});
