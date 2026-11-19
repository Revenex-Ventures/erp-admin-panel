import React, { useState } from 'react';
import { useAuth } from '../auth';
import { envConfigured } from '../supabase';
import { ErrorBox } from '../components/ui';

export default function Login() {
  const { signIn } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const err = await signIn(email.trim(), password);
    setBusy(false);
    if (err) setError(err);
  }

  return (
    <div className="login-wrap">
      <div className="login-card">
        <div className="brand">
          <div className="mark">R</div>
          <div className="name">Revenex ERP</div>
          <div className="sub">For the school's ERP administrator - Admin or Principal sign in</div>
        </div>
        {!envConfigured && (
          <div className="note-box">
            Missing configuration. Copy <code>.env.example</code> to <code>.env.local</code> and fill in your
            Supabase URL and publishable key, then restart the dev server.
          </div>
        )}
        <ErrorBox message={error} />
        <form onSubmit={submit}>
          <div className="field">
            <label>Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </div>
          <div className="field">
            <label>Password</label>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </div>
          <button className="btn primary" style={{ width: '100%', marginTop: 6 }} disabled={busy || !envConfigured}>
            {busy ? 'Signing in…' : 'Sign in'}
          </button>
        </form>
      </div>
    </div>
  );
}
