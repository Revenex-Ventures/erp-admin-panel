import React, { useEffect, useState } from 'react';
import { useAuth } from '../auth';
import { Link } from 'react-router-dom';
import { isolatedDemoEndpoint } from '../lib/demoBackend';
import { supabase, envConfigured } from '../supabase';
import { ErrorBox } from '../components/ui';

// Second step of sign-in: enrol a TOTP authenticator (first time) or enter the 6-digit code.
function MfaStep() {
  const { mfaStage, refreshProfile, signOut } = useAuth();
  const [factorId, setFactorId] = useState<string | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function prepare() {
      if (mfaStage === 'enroll') {
        // Drop abandoned, never-verified factors so enrolment can be retried.
        const { data: list } = await supabase.auth.mfa.listFactors();
        for (const f of list?.all ?? []) {
          if (f.factor_type === 'totp' && f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id });
        }
        const { data, error: err } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Revenex admin ${Date.now()}` });
        if (cancelled) return;
        if (err || !data) { setError(err?.message ?? 'Could not start authenticator setup.'); return; }
        setFactorId(data.id);
        setQr(data.totp.qr_code);
        setSecret(data.totp.secret);
      } else if (mfaStage === 'challenge') {
        const { data, error: err } = await supabase.auth.mfa.listFactors();
        if (cancelled) return;
        const totp = data?.totp?.[0];
        if (err || !totp) { setError(err?.message ?? 'No authenticator is registered for this account.'); return; }
        setFactorId(totp.id);
      }
    }
    prepare();
    return () => { cancelled = true; };
  }, [mfaStage]);

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!factorId) return;
    setBusy(true);
    setError(null);
    const { data: ch, error: chErr } = await supabase.auth.mfa.challenge({ factorId });
    if (chErr || !ch) { setBusy(false); setError(chErr?.message ?? 'Could not start verification.'); return; }
    const { error: vErr } = await supabase.auth.mfa.verify({ factorId, challengeId: ch.id, code: code.trim() });
    if (vErr) { setBusy(false); setError(vErr.message); setCode(''); return; }
    await refreshProfile();
    setBusy(false);
  }

  return (
    <form onSubmit={verify}>
      <ErrorBox message={error} />
      {mfaStage === 'enroll' ? (
        <div className="note-box">
          Two-step verification is required. Scan this QR code with Google Authenticator, Authy or a similar app,
          then enter the 6-digit code it shows.
          {qr && <div style={{ textAlign: 'center', margin: '10px 0' }}><img src={qr} alt="Authenticator QR code" width={160} height={160} /></div>}
          {secret && <div>Cannot scan? Enter this key manually: <code>{secret}</code></div>}
        </div>
      ) : (
        <div className="note-box">Enter the 6-digit code from your authenticator app.</div>
      )}
      <div className="field">
        <label htmlFor="mfa-code">Authenticator code</label>
        <input id="mfa-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6}
          value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} required autoFocus />
      </div>
      <button className="btn primary" style={{ width: '100%', marginTop: 6 }} disabled={busy || !factorId || code.length !== 6}>
        {busy ? 'Verifying.' : 'Verify and continue'}
      </button>
      <button type="button" className="btn" style={{ width: '100%', marginTop: 8 }} onClick={() => signOut()}>
        Cancel and sign out
      </button>
    </form>
  );
}

export default function Login() {
  const { signIn, signInWithSchoolId, signInWithGoogle, mfaStage, profile, authError } = useAuth();
  const [email, setEmail] = useState('');
  const [schoolCode, setSchoolCode] = useState('RVXTEST');
  const [loginId, setLoginId] = useState('');
  const [schoolIdLogin, setSchoolIdLogin] = useState(false);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const mfaPending = Boolean(profile) && (mfaStage === 'enroll' || mfaStage === 'challenge');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const err = schoolIdLogin
      ? await signInWithSchoolId(schoolCode, loginId, password)
      : await signIn(email.trim(), password);
    setBusy(false);
    if (err) setError(err);
  }

  async function google() {
    setError(null);
    const err = await signInWithGoogle();
    if (err) setError(err);
  }

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="brand">
          <div className="mark">R</div>
          <div className="name">Revenex ERP</div>
          <div className="sub">Sign in to your school account</div>
        </div>
        {!envConfigured && (
          <div className="note-box">
            Missing configuration. Copy <code>.env.example</code> to <code>.env.local</code> and fill in your
            Supabase URL and publishable key, then restart the dev server.
          </div>
        )}
        {mfaPending ? (
          <MfaStep />
        ) : (
          <>
            <ErrorBox message={error ?? authError} />
            {isolatedDemoEndpoint && <button type="button" className="btn" onClick={() => setSchoolIdLogin(value => !value)}>
              {schoolIdLogin ? 'Sign in with email' : 'Sign in with school ID'}
            </button>}
            <form onSubmit={submit}>
              {schoolIdLogin ? <><div className="field">
                <label htmlFor="login-school-code">School code</label>
                <input id="login-school-code" value={schoolCode} onChange={(e) => setSchoolCode(e.target.value)} required autoFocus />
              </div><div className="field">
                <label htmlFor="login-id">Login ID</label>
                <input id="login-id" value={loginId} onChange={(e) => setLoginId(e.target.value)} required />
              </div></> : <div className="field">
                <label htmlFor="login-email">Email</label>
                <input id="login-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
              </div>}
              <div className="field">
                <label htmlFor="login-password">Password</label>
                <input id="login-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
              </div>
              <button className="btn primary" style={{ width: '100%', marginTop: 6 }} disabled={busy || !envConfigured}>
                {busy ? 'Signing in.' : 'Sign in'}
              </button>
            </form>
            {!isolatedDemoEndpoint && <button type="button" className="btn" style={{ width: '100%', marginTop: 10 }} disabled={!envConfigured} onClick={google}>
              Continue with Google
            </button>}
            <p><Link to="/auth/forgot">Forgot your password?</Link></p>
          </>
        )}
      </div>
    </div>
  );
}
