import { describe, expect, it } from 'vitest';
import { requiresWebMfa } from './lib/webMfa';

describe('web authenticator gate by role', () => {
  it('requires the privileged web roles except on a server-confirmed isolated demo', () => {
    expect(requiresWebMfa('ADMIN')).toBe(true);
    expect(requiresWebMfa('PRINCIPAL')).toBe(true);
    expect(requiresWebMfa('ACCOUNTANT')).toBe(true);
    expect(requiresWebMfa('ADMIN', true)).toBe(false);
    expect(requiresWebMfa('PRINCIPAL', true)).toBe(false);
    expect(requiresWebMfa('ACCOUNTANT', true)).toBe(false);
    expect(requiresWebMfa('PARENT')).toBe(false);
    expect(requiresWebMfa('STUDENT')).toBe(false);
    expect(requiresWebMfa('TEACHER')).toBe(false);
  });
});
