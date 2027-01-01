import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';
import { OAUTH_CALLBACK_PATH } from './lib/accountCallback';
import { SCHOOL_ONBOARDING_ENABLED } from './lib/featureFlags';
import { requiresWebMfa } from './lib/webMfa';
import { confirmedDemoBackend } from './lib/demoBackend';
import type { Profile } from './types';

const WEB_ROLES = ['PRINCIPAL', 'ADMIN', 'ACCOUNTANT', 'PARENT'];
const ROLE_ERROR = 'This web portal is for Admin, Principal, Accountant and Parent accounts.';

// 'ok' = signed in at the required assurance level; 'enroll' = no TOTP factor yet;
// 'challenge' = factor exists, code not yet entered this session.
export type MfaStage = 'none' | 'enroll' | 'challenge' | 'ok';

interface AuthState {
  loading: boolean;
  profile: Profile | null;
  schoolName: string;
  sessionName: string;
  needsOnboarding: boolean;
  notStaff: boolean;
  authError: string | null;
  mfaStage: MfaStage;
  demoMode: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signInWithSchoolId: (schoolCode: string, loginId: string, password: string) => Promise<string | null>;
  signInWithGoogle: () => Promise<string | null>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const Ctx = createContext<AuthState>(null as unknown as AuthState);
export const useAuth = () => useContext(Ctx);

async function loadProfile(): Promise<{ profile: Profile | null; schoolName: string; sessionName: string }> {
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return { profile: null, schoolName: '', sessionName: '' };
  const { data: profiles } = await supabase.from('profiles').select('*').eq('id', user.id).limit(1);
  const profile = (profiles?.[0] as Profile | undefined) ?? null;
  if (!profile) return { profile: null, schoolName: '', sessionName: '' };
  const [{ data: school }, { data: session }] = await Promise.all([
    supabase.from('schools').select('name').eq('id', profile.school_id).limit(1),
    supabase.from('academic_sessions').select('name').eq('school_id', profile.school_id).eq('id', profile.session_id).limit(1),
  ]);
  return {
    profile,
    schoolName: (school?.[0] as { name: string } | undefined)?.name ?? profile.school_id,
    sessionName: (session?.[0] as { name: string } | undefined)?.name ?? profile.session_id,
  };
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [schoolName, setSchoolName] = useState('');
  const [sessionName, setSessionName] = useState('');
  const [needsOnboarding, setNeedsOnboarding] = useState(false);
  const [notStaff, setNotStaff] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [mfaStage, setMfaStage] = useState<MfaStage>('none');
  const [demoMode, setDemoMode] = useState(false);

  const needsRetry = useRef(false);
  const authRevision = useRef(0);
  const apply = useCallback(async () => {
    const revision = ++authRevision.current;
    needsRetry.current = false;
    try {
      const timeout = new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('timeout')), 6000);
      });
      const { profile: p, schoolName: s, sessionName: a } = await Promise.race([loadProfile(), timeout]);
      const { data: sess } = await supabase.auth.getSession();
      if (revision !== authRevision.current || (p && p.id !== sess.session?.user.id)) return;
      if (sess.session && !p) {
        // Signed in (e.g. via Google) but no school membership. The proposed
        // operator-reviewed onboarding surface is gated off unless explicitly enabled.
        setProfile(null);
        setMfaStage('none');
        if (SCHOOL_ONBOARDING_ENABLED) {
          setNeedsOnboarding(true);
          setAuthError(null);
          return;
        }
        // Otherwise refuse server-side data and drop the session.
        setNeedsOnboarding(false);
        setAuthError('No school profile is linked to this account. Ask your school administrator to create one.');
        await supabase.auth.signOut();
        return;
      }
      if (p && (p.deactivated_at || !WEB_ROLES.includes(p.role))) {
        setNotStaff(true);
        setProfile(null);
        setMfaStage('none');
        setAuthError(p.deactivated_at ? 'This school account is deactivated.' : ROLE_ERROR);
        await supabase.auth.signOut();
        return;
      }
      const demo = p ? await confirmedDemoBackend() : false;
      const mfaRequired = p ? requiresWebMfa(p.role, demo) : false;
      const aal = mfaRequired ? (await supabase.auth.mfa.getAuthenticatorAssuranceLevel()).data : null;
      if (revision !== authRevision.current) return;
      setNotStaff(false);
      setNeedsOnboarding(false);
      if (p) setAuthError(null);
      setProfile(p);
      setDemoMode(demo);
      setSchoolName(s);
      setSessionName(a);
      if (!p) { setMfaStage('none'); return; }
      if (!mfaRequired) { setMfaStage('ok'); return; }
      if (aal?.currentLevel === 'aal2') setMfaStage('ok');
      else if (aal?.nextLevel === 'aal2') setMfaStage('challenge');
      else setMfaStage('enroll');
    } catch {
      if (revision === authRevision.current) {
        setProfile(null);
        setMfaStage('none');
        needsRetry.current = true;
        setAuthError('School sign-in could not be verified. Try again.');
      }
    } finally {
      if (revision === authRevision.current) setLoading(false);
    }
  }, []);
  const invalidateAuthLoad = useCallback(() => { authRevision.current++; }, []);
  useEffect(() => {
    // Supabase emits INITIAL_SESSION after restoring storage. Only the most recent
    // auth lookup can release the initial route guard.
    const { data: sub } = supabase.auth.onAuthStateChange(() => { void apply(); });
    const retry = () => { if (needsRetry.current) void apply(); };
    window.addEventListener('online', retry);
    return () => { window.removeEventListener('online', retry); invalidateAuthLoad(); sub.subscription.unsubscribe(); };
  }, [apply, invalidateAuthLoad]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return error.message;
    const { data: userData } = await supabase.auth.getUser();
    if (userData.user) {
      const { data: profiles } = await supabase.from('profiles').select('*').eq('id', userData.user.id).limit(1);
      const p = profiles?.[0] as Profile | undefined;
      if (!p) return SCHOOL_ONBOARDING_ENABLED ? null : 'No school profile is linked to this account.';
      if (p.deactivated_at || !WEB_ROLES.includes(p.role)) {
        await supabase.auth.signOut();
        return p.deactivated_at ? 'This school account is deactivated.' : ROLE_ERROR;
      }
    }
    return null;
  }, []);

  const signInWithGoogle = useCallback(async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}${OAUTH_CALLBACK_PATH}` },
    });
    return error ? error.message : null;
  }, []);

  const signInWithSchoolId = useCallback(async (schoolCode: string, loginId: string, password: string) => {
    const { data, error } = await supabase.functions.invoke('login-id', {
      body: { school_code: schoolCode.trim(), login_id: loginId.trim(), password },
    });
    if (error || !data?.access_token || !data?.refresh_token) return 'School Code, ID or password is incorrect.';
    const accepted = await supabase.auth.setSession({ access_token: data.access_token, refresh_token: data.refresh_token });
    return accepted.error?.message ?? null;
  }, []);

  const signOut = useCallback(async () => { await supabase.auth.signOut(); }, []);
  const refreshProfile = useCallback(async () => { await apply(); }, [apply]);

  return (
    <Ctx.Provider value={{ loading, profile, schoolName, sessionName, needsOnboarding, notStaff, authError, mfaStage, demoMode, signIn, signInWithSchoolId, signInWithGoogle, signOut, refreshProfile }}>
      {children}
    </Ctx.Provider>
  );
}
