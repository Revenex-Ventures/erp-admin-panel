import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { supabase } from './supabase';
import type { Profile } from './types';

// The panel is operated by the school's ERP administrator. The backend's staff()
// set is PRINCIPAL + ADMIN; ACCOUNTANT is excluded deliberately: it only has
// fee/payment reads, so the panel would render mostly empty for it.
const STAFF_ROLES = ['PRINCIPAL', 'ADMIN'];

interface AuthState {
  loading: boolean;
  profile: Profile | null;
  schoolName: string;
  sessionName: string;
  notStaff: boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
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
  const [notStaff, setNotStaff] = useState(false);

  const apply = useCallback(async () => {
    const { profile: p, schoolName: s, sessionName: a } = await loadProfile();
    if (p && !STAFF_ROLES.includes(p.role)) {
      setNotStaff(true);
      setProfile(null);
      return;
    }
    setNotStaff(false);
    setProfile(p);
    setSchoolName(s);
    setSessionName(a);
  }, []);

  useEffect(() => {
    apply().finally(() => setLoading(false));
    const { data: sub } = supabase.auth.onAuthStateChange(() => { apply(); });
    return () => sub.subscription.unsubscribe();
  }, [apply]);

  const signIn = useCallback(async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) return error.message;
    const { data: userData } = await supabase.auth.getUser();
    if (userData.user) {
      const { data: profiles } = await supabase.from('profiles').select('*').eq('id', userData.user.id).limit(1);
      const p = profiles?.[0] as Profile | undefined;
      if (!p) return 'No school profile is linked to this account.';
      if (!STAFF_ROLES.includes(p.role)) {
        await supabase.auth.signOut();
        return 'This panel is for the school\'s ERP administrator (Admin or Principal accounts).';
      }
    }
    return null;
  }, []);

  const signOut = useCallback(async () => { await supabase.auth.signOut(); }, []);
  const refreshProfile = useCallback(async () => { await apply(); }, [apply]);

  return (
    <Ctx.Provider value={{ loading, profile, schoolName, sessionName, notStaff, signIn, signOut, refreshProfile }}>
      {children}
    </Ctx.Provider>
  );
}
