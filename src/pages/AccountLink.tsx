import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ErrorBox } from '../components/ui';
import { createAccountLinkClient, envConfigured, supabase } from '../supabase';
import { ACCOUNT_PATH, readAccountCallback, type AccountCallback } from '../lib/accountCallback';

const INVALID_LINK = 'This link is invalid, expired or already used. Request a password reset or contact your school.';
const EXPIRED_LINK = 'This link has expired or was already used. Request a new password reset and use the newest email.';
const PKCE_LINK = 'Open this link in the browser you used to request it, or request a new password reset.';

function passwordUpdateMessage(error: { code?: string; status?: number } | null): string {
  if (error?.code === 'weak_password') return 'This password does not meet the account policy. Use a unique password of at least 8 characters with letters, numbers and a symbol, then try again on this page.';
  if (error?.code === 'same_password') return 'Choose a password different from the previous one and try again on this page.';
  if (error?.code === 'insufficient_aal') return 'This account requires its authenticator before the password can be changed. If it is lost, ask another verified school administrator to reset the authenticator.';
  if (error?.code === 'reauthentication_needed' || error?.code === 'session_not_found') {
    return 'The recovery session is no longer valid. Request a new reset email and open its link in this browser.';
  }
  const code = error?.code && /^[a-z_]{2,64}$/.test(error.code) ? ` (error: ${error.code})` : '';
  return `The password could not be saved${code}. Try a different password with at least 8 characters on this page. If it still fails, request a new reset link.`;
}

function accountLinkMessage(link: AccountCallback | null): string {
  if (link?.kind !== 'error') return INVALID_LINK;
  if (link.code === 'otp_expired' || link.code === 'access_denied') return EXPIRED_LINK;
  if (link.code === 'pkce') return PKCE_LINK;
  return INVALID_LINK;
}

function passwordStrength(value: string): { label: string; color: string; hint: string } {
  if (!value) return { label: '', color: '', hint: 'Use at least 8 characters with letters, numbers and a symbol.' };
  const score = [value.length >= 8, /[a-z]/.test(value) && /[A-Z]/.test(value), /[0-9]/.test(value), /[^A-Za-z0-9]/.test(value)].filter(Boolean).length;
  if (value.length < 8 || score <= 1) return { label: 'Weak', color: '#b42318', hint: 'Add uppercase, lowercase, numbers and a symbol (8+ characters).' };
  if (score <= 2) return { label: 'Fair', color: '#b54708', hint: 'Adding a number or symbol makes your password stronger.' };
  return { label: 'Strong', color: '#067647', hint: 'Meets recommended strength.' };
}

function AccountCard({ title, children, showWebSignIn = true, completed = false }: { title: string; children: ReactNode; showWebSignIn?: boolean; completed?: boolean }) {
  return (
    <div className="login-wrap">
      <main className="login-card">
        <div className="login-brand" style={{ textAlign: 'center', marginBottom: 16 }}>
          <div className="brand-mark" aria-hidden="true" style={{ margin: '0 auto 8px', width: 44, height: 44, borderRadius: 10, background: '#1D4ED8', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, fontSize: 20 }}>R</div>
          <div style={{ fontSize: 13, fontWeight: 600, letterSpacing: '0.02em', color: '#475569' }}>Revenex ERP</div>
        </div>
        <h1>{title}</h1>
        {children}
        {showWebSignIn && (completed
          ? <p style={{ marginTop: 16 }}><a className="btn primary" style={{ display: 'inline-block', textAlign: 'center', textDecoration: 'none', width: '100%' }} href="/login">Continue to Sign In</a></p>
          : <p><a href="/login">Go to sign-in</a></p>)}
      </main>
    </div>
  );
}

function InlineResetForm({ buttonLabel = 'Request reset link' }: { buttonLabel?: string }) {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { error: failure } = await supabase.auth.resetPasswordForEmail(email.trim(), {
        redirectTo: new URL(ACCOUNT_PATH, window.location.origin).href,
      });
      if (failure) throw failure;
      setSent(true);
    } catch {
      setError('The reset could not be requested. Check your connection and try again shortly.');
    } finally {
      setBusy(false);
    }
  }

  return sent ? (
    <p role="status">If this address is registered, check your inbox for a password reset link and open the newest email in this browser.</p>
  ) : (
    <form onSubmit={send}>
      <ErrorBox message={error} />
      <div className="field">
        <label htmlFor="recovery-email">School email address</label>
        <input id="recovery-email" type="email" autoComplete="email" required maxLength={254}
          value={email} onChange={(event) => setEmail(event.target.value)} disabled={busy} />
      </div>
      <button className="btn primary" disabled={busy || !envConfigured}>{busy ? 'Requesting…' : buttonLabel}</button>
    </form>
  );
}

export function RequestPasswordReset() {
  return (
    <AccountCard title="Password recovery">
      <InlineResetForm />
    </AccountCard>
  );
}

// Once the one-time secret is used, keep only the action so a password-policy retry is possible
// without retaining the token in memory.
function withoutSecret(link: AccountCallback): AccountCallback {
  if (link.kind === 'otp') return { kind: 'otp', type: link.type, token: '' };
  if (link.kind === 'session') return { kind: 'session', type: link.type, accessToken: '', refreshToken: '' };
  return link;
}

export function AccountLink() {
  const [link, setLink] = useState<AccountCallback | null>(() => readAccountCallback(window.location.hash, window.location.search));
  const [password, setPassword] = useState('');
  const [email, setEmail] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [factorId, setFactorId] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [androidOnly, setAndroidOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const client = useRef<ReturnType<typeof createAccountLinkClient> | null>(null);
  const account = useRef<string | null>(null);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    // Drop the token from the address bar/history as soon as the component mounts.
    window.history.replaceState(window.history.state, '', ACCOUNT_PATH);
    return () => {
      mounted.current = false;
      const auth = client.current?.auth;
      if (auth) void auth.signOut({ scope: 'local' }).catch(() => {});
    };
  }, []);

  async function verify(auth: ReturnType<typeof createAccountLinkClient>['auth']): Promise<string | null> {
    if (link?.kind === 'otp') {
      if (!link.token) return null;
      const { data, error: verifyError } = await auth.verifyOtp({ token_hash: link.token, type: link.type });
      if (verifyError || !data.session || !data.user) return null;
      return data.user.id;
    }
    if (link?.kind === 'session') {
      if (!link.accessToken || !link.refreshToken) return null;
      const { data, error: sessionError } = await auth.setSession({
        access_token: link.accessToken,
        refresh_token: link.refreshToken,
      });
      if (sessionError || !data.session || !data.user) return null;
      return data.user.id;
    }
    return null;
  }

  async function verifyAccount(event: FormEvent) {
    event.preventDefault();
    if (busy || !link || link.kind === 'error') return;
    setBusy(true);
    setError(null);
    try {
      const auth = (client.current ??= createAccountLinkClient()).auth;
      const userId = account.current ?? await verify(auth);
      if (!userId) { setLink(null); return; }
      const { data: current, error: userError } = await auth.getUser();
      if (userError || !current.user || current.user.id !== userId) { setLink(null); return; }
      account.current = userId;
      if (!current.user.email || current.user.email.toLowerCase() !== email.trim().toLowerCase()) {
        setError('Enter the registered email address for this recovery link.');
        return;
      }
      setVerifiedEmail(current.user.email);
      setLink(withoutSecret(link));
    } catch {
      setError('The account service could not verify this link. Check your connection and try again.');
    } finally { if (mounted.current) setBusy(false); }
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (password !== confirmation) {
      setError('Enter the same password in both fields.');
      return;
    }
    if (!link || link.kind === 'error') return;
    setBusy(true);
    setError(null);
    try {
      const auth = (client.current ??= createAccountLinkClient()).auth;
      if (!account.current || !verifiedEmail) return;
      if (!mounted.current) return;
      const { data: current } = await auth.getUser();
      if (!mounted.current) return;
      if (!current.user || current.user.id !== account.current || current.user.email?.toLowerCase() !== verifiedEmail.toLowerCase()) {
        setLink(null);
        return;
      }
      if (factorId) {
        if (!/^[0-9]{6}$/.test(mfaCode)) {
          setError('Enter the six-digit code from this account’s authenticator.');
          return;
        }
        const { data: challenge, error: challengeError } = await auth.mfa.challenge({ factorId });
        if (challengeError || !challenge) {
          setError('Could not start authenticator verification. Try again or contact your school administrator.');
          return;
        }
        const { error: factorError } = await auth.mfa.verify({ factorId, challengeId: challenge.id, code: mfaCode });
        setMfaCode('');
        if (factorError) {
          setError('Authenticator code was not accepted. Enter the current code and try again.');
          return;
        }
        setFactorId(null);
      }
      const { data, error: updateError } = await auth.updateUser({ password });
      if (updateError || data.user?.id !== account.current) {
        if (updateError?.code === 'insufficient_aal') {
          const { data: factors, error: listError } = await auth.mfa.listFactors();
          const totp = factors?.totp?.find((factor) => factor.status === 'verified');
          if (!listError && totp) setFactorId(totp.id);
        }
        setError(passwordUpdateMessage(updateError));
        return;
      }
      // Use the authenticated user's own profile to guide them to the right client.
      // A missing profile stays on the generic sign-in path; routing still enforces roles.
      try {
        const { data: profiles } = await client.current!.from('profiles').select('role').eq('id', account.current).limit(1);
        const role = profiles?.[0]?.role;
        setAndroidOnly(role === 'STUDENT' || role === 'TEACHER');
      } catch {
        // Password update already succeeded. Role lookup only affects guidance.
      }
      setPassword('');
      setConfirmation('');
      setSaved(true);
      await auth.signOut({ scope: 'local' }).catch(() => {});
      client.current = null;
      account.current = null;
    } catch {
      setError('The account service could not confirm the update. Check your connection before retrying.');
    } finally {
      if (mounted.current) setBusy(false);
      else await client.current?.auth.signOut({ scope: 'local' }).catch(() => {});
    }
  }

  const title = saved
    ? 'Password Successfully Updated'
    : link && link.kind !== 'error'
      ? (!verifiedEmail
        ? 'Verify your account'
        : 'Set your new password')
      : 'Set your account password';
  const strength = passwordStrength(password);

  return (
    <AccountCard title={title} showWebSignIn={!saved || !androidOnly} completed={saved}>
      {saved ? (
        <div role="status" style={{ textAlign: 'center' }}>
          <div aria-hidden="true" style={{ margin: '0 auto 12px', width: 40, height: 40, borderRadius: '50%', background: '#dcfce7', color: '#15803d', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 22, fontWeight: 700 }}>✓</div>
          <p>{androidOnly
            ? 'Password successfully updated. Open the Revenex Android app and sign in with your new password.'
            : 'Password successfully updated. Sign in to your school portal with your new password.'}</p>
        </div>
      ) :
        !link || link.kind === 'error' ? <>
          <ErrorBox message={accountLinkMessage(link)} />
          <InlineResetForm buttonLabel="Send new reset link" />
        </> : !verifiedEmail ? (
          <form onSubmit={verifyAccount}>
            <p>Enter the registered email address associated with this link.</p>
            <ErrorBox message={error} />
            <div className="field"><label htmlFor="account-email">Email address</label>
              <input id="account-email" type="email" autoComplete="email" required value={email}
                onChange={(event) => setEmail(event.target.value)} disabled={busy} /></div>
            <button className="btn primary" disabled={busy || !envConfigured}>{busy ? 'Verifying…' : 'Set Password'}</button>
          </form>
        ) : (
          <form onSubmit={save}>
            <p role="status">Account verified: {verifiedEmail}</p>
            <ErrorBox message={error} />
            <div className="field">
              <label htmlFor="account-password">New password</label>
              <div className="password-entry">
                <input id="account-password" type={showPassword ? 'text' : 'password'} autoComplete="new-password" required minLength={8}
                  value={password} onChange={(event) => setPassword(event.target.value)} disabled={busy} />
                <button type="button" className="password-visibility" aria-label={showPassword ? 'Hide new password' : 'Show new password'}
                  aria-pressed={showPassword} onClick={() => setShowPassword((current) => !current)} disabled={busy}>
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                    <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />
                    {!showPassword && <path d="M3 21 21 3" />}
                  </svg>
                </button>
              </div>
              <p className="hint" style={strength.color ? { color: strength.color } : undefined}>
                {strength.label ? `Strength: ${strength.label} — ${strength.hint}` : strength.hint}
              </p>
            </div>
            <div className="field">
              <label htmlFor="account-confirmation">Confirm password</label>
              <div className="password-entry">
                <input id="account-confirmation" type={showConfirmation ? 'text' : 'password'} autoComplete="new-password" required minLength={8}
                  value={confirmation} onChange={(event) => setConfirmation(event.target.value)} disabled={busy} />
                <button type="button" className="password-visibility" aria-label={showConfirmation ? 'Hide confirmation password' : 'Show confirmation password'}
                  aria-pressed={showConfirmation} onClick={() => setShowConfirmation((current) => !current)} disabled={busy}>
                  <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                    <path d="M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />
                    {!showConfirmation && <path d="M3 21 21 3" />}
                  </svg>
                </button>
              </div>
            </div>
            {factorId && <div className="field">
              <label htmlFor="account-mfa-code">Authenticator code</label>
              <input id="account-mfa-code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6}
                value={mfaCode} onChange={(event) => setMfaCode(event.target.value.replace(/\D/g, ''))} disabled={busy} required />
              <p className="hint">If this authenticator is lost, a different verified school administrator must reset it. Another password email will not bypass MFA.</p>
            </div>}
            <button className="btn primary" disabled={busy || !envConfigured}>{busy ? 'Saving…' : 'Update Password'}</button>
          </form>
        )}
    </AccountCard>
  );
}
