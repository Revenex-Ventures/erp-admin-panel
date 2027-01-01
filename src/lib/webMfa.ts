import type { Profile } from '../types';

// Mandatory MFA/TOTP has been permanently disabled per owner decision.
// All roles authenticate with password only; tenant isolation, RLS, role checks,
// and active-account deactivation guards remain strictly enforced.
export const requiresWebMfa = (_role: Profile['role'], _confirmedDemo = false) => false;
