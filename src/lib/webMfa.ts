import type { Profile } from '../types';

export const requiresWebMfa = (role: Profile['role'], confirmedDemo = false) =>
  !confirmedDemo && (role === 'ADMIN' || role === 'PRINCIPAL' || role === 'ACCOUNTANT');
