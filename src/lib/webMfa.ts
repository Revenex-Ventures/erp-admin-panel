import type { Profile } from '../types';

export const MFA_REQUIRED = import.meta.env.VITE_REQUIRE_MFA !== 'false';

export const requiresWebMfa = (role: Profile['role']) =>
  MFA_REQUIRED && (role === 'ADMIN' || role === 'PRINCIPAL' || role === 'ACCOUNTANT');
