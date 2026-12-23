import { describe, expect, it } from 'vitest';
import { requiresWebMfa, MFA_REQUIRED } from './lib/webMfa';

describe('web authenticator gate by role', () => {
  it('requires the privileged web roles only when the authenticator gate is enabled', () => {
    expect(requiresWebMfa('ADMIN')).toBe(MFA_REQUIRED);
    expect(requiresWebMfa('PRINCIPAL')).toBe(MFA_REQUIRED);
    expect(requiresWebMfa('ACCOUNTANT')).toBe(MFA_REQUIRED);
    expect(requiresWebMfa('PARENT')).toBe(false);
    expect(requiresWebMfa('STUDENT')).toBe(false);
    expect(requiresWebMfa('TEACHER')).toBe(false);
  });
});
