import { describe, expect, it } from 'vitest';
import { requiresWebMfa } from './lib/webMfa';

describe('web authenticator gate by role (permanently disabled)', () => {
  it('uses password-only login for every role', () => {
    for (const role of ['ADMIN', 'PRINCIPAL', 'ACCOUNTANT', 'PARENT', 'STUDENT', 'TEACHER'] as const) {
      expect(requiresWebMfa(role)).toBe(false);
      expect(requiresWebMfa(role, true)).toBe(false);
    }
  });
});
