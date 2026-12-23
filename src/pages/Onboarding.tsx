import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../auth';
import * as api from '../api';
import { ErrorBox, Field, Spinner, useAsync } from '../components/ui';
import { supabase } from '../supabase';
import type { SchoolOnboardingRequest } from '../types';

const LABEL: Record<SchoolOnboardingRequest['state'], string> = {
  SUBMITTED: 'Awaiting operator review',
  APPROVED: 'Approved, activation pending',
  REJECTED: 'Rejected, you can correct and resubmit',
  ACTIVATED: 'School activated',
};

interface FormValues {
  schoolId: string; schoolName: string; sessionId: string; sessionName: string;
  principalName: string; ownershipEvidence: string;
}

const blank: FormValues = {
  schoolId: '', schoolName: '', sessionId: '', sessionName: '', principalName: '', ownershipEvidence: '',
};

export default function Onboarding() {
  const { loading, needsOnboarding, profile, signOut, refreshProfile } = useAuth();
  const request = useAsync(() => api.mySchoolOnboardingRequest(), []);
  const email = useAsync(async () => (await supabase.auth.getUser()).data.user?.email ?? '', []);

  if (loading) return <Spinner />;
  if (profile) return <Navigate to="/" replace />;
  if (!needsOnboarding) return <Navigate to="/login" replace />;

  return (
    <div className="login-wrap">
      <div className="login-card" style={{ maxWidth: 760 }}>
        <div className="brand">
          <div className="name">School onboarding</div>
          <div className="sub">Operator-reviewed request</div>
        </div>
        <div className="note-box" style={{ fontSize: 13 }}>
          Proposed synthetic procedure, not an adopted school policy. Submitting a request does not create a
          school or an account. A different, independent operator must review the ownership evidence, approve it,
          and activate the school. You will be able to sign in after activation.
        </div>
        {email.data && <p className="muted" style={{ fontSize: 13 }}>Signed in as {email.data}</p>}
        {request.loading ? <Spinner /> : request.error ? (
          <><ErrorBox message={request.error} /><button className="btn" onClick={request.reload}>Try again</button></>
        ) : request.data ? (
          <RequestStatus request={request.data} onSubmitted={request.reload} onRefreshProfile={refreshProfile} />
        ) : (
          <RequestForm initial={blank} email={email.data ?? ''} onSubmitted={request.reload} />
        )}
        <button type="button" className="btn" style={{ width: '100%', marginTop: 12 }} onClick={() => signOut()}>
          Sign out
        </button>
      </div>
    </div>
  );
}

function RequestStatus({ request, onSubmitted, onRefreshProfile }: {
  request: SchoolOnboardingRequest; onSubmitted: () => void; onRefreshProfile: () => Promise<void>;
}) {
  return (
    <div>
      <h3 style={{ marginBottom: 6 }}>{LABEL[request.state]}</h3>
      <p className="muted" style={{ fontSize: 13 }}>Request version {request.version}. School ID {request.school_id}, session {request.session_id}.</p>
      <dl style={{ display: 'grid', gridTemplateColumns: 'max-content 1fr', gap: '4px 12px', fontSize: 14 }}>
        <dt>School</dt><dd style={{ margin: 0 }}>{request.school_name}</dd>
        <dt>Academic session</dt><dd style={{ margin: 0 }}>{request.session_name}</dd>
        <dt>Principal</dt><dd style={{ margin: 0 }}>{request.principal_name} ({request.principal_email})</dd>
        <dt>Ownership evidence</dt><dd style={{ margin: 0 }}>{request.ownership_evidence}</dd>
      </dl>
      {request.state === 'REJECTED' && (
        <>
          <p className="hint" role="status">Reason: {request.decision_note || 'No reason recorded.'}</p>
          <RequestForm
            key={`${request.id}:${request.version}`}
            initial={{
              schoolId: request.school_id, schoolName: request.school_name,
              sessionId: request.session_id, sessionName: request.session_name,
              principalName: request.principal_name, ownershipEvidence: request.ownership_evidence,
            }}
            email={request.principal_email}
            onSubmitted={onSubmitted}
          />
        </>
      )}
      {request.state === 'ACTIVATED' && (
        <div className="actions" style={{ justifyContent: 'flex-start' }}>
          <button className="btn primary" onClick={() => void onRefreshProfile()}>Check again and continue</button>
        </div>
      )}
    </div>
  );
}

function RequestForm({ initial, email, onSubmitted }: {
  initial: FormValues; email: string; onSubmitted: () => void;
}) {
  const [form, setForm] = useState<FormValues>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const set = (key: keyof FormValues, value: string) => setForm({ ...form, [key]: value });
  const valid = form.schoolName.trim().length >= 3 && form.sessionName.trim().length >= 3
    && form.principalName.trim().length >= 3 && form.ownershipEvidence.trim().length >= 8
    && /^[a-z0-9][a-z0-9_-]{2,63}$/.test(form.schoolId)
    && /^[a-z0-9][a-z0-9_-]{2,95}$/.test(form.sessionId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true); setError(null); setNotice(null);
    try {
      const r = await api.submitSchoolOnboarding({
        schoolId: form.schoolId, schoolName: form.schoolName.trim(),
        sessionId: form.sessionId, sessionName: form.sessionName.trim(),
        principalName: form.principalName.trim(), ownershipEvidence: form.ownershipEvidence.trim(),
      });
      setNotice(r.created ? 'Request submitted for operator review.'
        : r.reopened ? 'Corrected request submitted for operator review.'
        : 'This request is already pending operator review.');
      onSubmitted();
    } catch (err) {
      setError((err as Error).message);
    } finally { setBusy(false); }
  }

  return (
    <form onSubmit={submit}>
      <ErrorBox message={error} />
      {notice && <p className="hint" role="status">{notice}</p>}
      <div className="grid-2">
        <Field label="School name (required)"><input value={form.schoolName} maxLength={160} disabled={busy} onChange={(e) => set('schoolName', e.target.value)} /></Field>
        <Field label="School ID (required)"><input value={form.schoolId} maxLength={64} disabled={busy} placeholder="lowercase, 3-64 letters, digits, - or _" onChange={(e) => set('schoolId', e.target.value)} /></Field>
        <Field label="Academic session name (required)"><input value={form.sessionName} maxLength={100} disabled={busy} onChange={(e) => set('sessionName', e.target.value)} /></Field>
        <Field label="Session ID (required)"><input value={form.sessionId} maxLength={96} disabled={busy} placeholder="lowercase, 3-96 letters, digits, - or _" onChange={(e) => set('sessionId', e.target.value)} /></Field>
        <Field label="Principal name (required)"><input value={form.principalName} maxLength={120} disabled={busy} onChange={(e) => set('principalName', e.target.value)} /></Field>
        <Field label="Principal email"><input value={email} readOnly disabled /></Field>
      </div>
      <Field label="Ownership evidence (required, 8-500 characters)">
        <textarea rows={3} value={form.ownershipEvidence} maxLength={500} disabled={busy}
          placeholder="Reference the document or attestation the operator can verify." onChange={(e) => set('ownershipEvidence', e.target.value)} />
      </Field>
      <p className="muted" style={{ fontSize: 12 }}>
        The request is stored with your confirmed sign-in email. Only you can read it; the operator reads it with the
        service role. Nothing is published to other schools.
      </p>
      <div className="actions" style={{ justifyContent: 'flex-start' }}>
        <button className="btn primary" type="submit" disabled={busy || !valid}>{busy ? 'Submitting.' : 'Submit request'}</button>
      </div>
    </form>
  );
}
