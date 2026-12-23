import React, { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import { disablePush, enablePush, pushPermission, pushSupported } from '../lib/push';
import { Card, ErrorBox, Field, Modal, Spinner, useAsync } from '../components/ui';

export default function Settings() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const school = useAsync(() => api.getSchool(ctx.schoolId), [ctx.schoolId]);
  const schoolProfile = useAsync(() => api.getSchoolProfile(ctx.schoolId), [ctx.schoolId]);
  const sessions = useAsync(() => api.listSessions(ctx.schoolId), [ctx.schoolId]);

  const [profileOpen, setProfileOpen] = useState(false);
  const [datesOpen, setDatesOpen] = useState(false);
  const [pform, setPform] = useState({ address: '', phone: '', email: '', website: '' });
  const [dform, setDform] = useState({ starts: '', ends: '' });
  const [policyOpen, setPolicyOpen] = useState(false);
  const [polForm, setPolForm] = useState({ photoRequired: false, domicileMode: 'OPTIONAL', capacityMode: 'WARN', sectionCapacity: '0', admissionPrefix: 'ADM' });
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [pushBusy, setPushBusy] = useState(false);
  const [pushNotice, setPushNotice] = useState<string | null>(null);

  if (school.loading || schoolProfile.loading || sessions.loading) return <Spinner />;
  if (school.error) return <ErrorBox message={school.error} />;
  if (!school.data) return <ErrorBox message="School record not found" />;

  const sp = schoolProfile.data?.payload ?? {};
  const session = (sessions.data ?? []).find((s) => s.id === ctx.sessionId);
  const fmtDate = (d?: string | null) => (d ? new Date(d + 'T00:00:00').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : null);

  function openProfile() {
    setPform({ address: sp.address ?? '', phone: sp.phone ?? '', email: sp.email ?? '', website: sp.website ?? '' });
    setActionError(null);
    setProfileOpen(true);
  }

  function openDates() {
    setDform({ starts: session?.starts_on ?? '', ends: session?.ends_on ?? '' });
    setActionError(null);
    setDatesOpen(true);
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setActionError(null);
    try {
      const email = pform.email.trim();
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('Enter a valid email address');
      await api.saveSchoolProfile(ctx.schoolId, {
        address: pform.address.trim(), phone: pform.phone.trim(), email, website: pform.website.trim(),
      });
      setProfileOpen(false);
      schoolProfile.reload();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const pol = sp.policy ?? {};
  const polView = {
    photoRequired: pol.photoRequired ?? false, domicileMode: pol.domicileMode ?? 'OPTIONAL', capacityMode: pol.capacityMode ?? 'WARN',
    sectionCapacity: pol.sectionCapacity ?? 0, admissionPrefix: pol.admissionPrefix ?? 'ADM',
  };
  function openPolicy() {
    setPolForm({ ...polView, sectionCapacity: String(polView.sectionCapacity) });
    setActionError(null);
    setPolicyOpen(true);
  }
  async function savePolicy(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setActionError(null);
    try {
      const cap = Number(polForm.sectionCapacity);
      if (!Number.isInteger(cap) || cap < 0 || cap > 999) throw new Error('Section capacity must be a whole number from 0 to 999');
      await api.saveSchoolPolicy({
        photoRequired: polForm.photoRequired, domicileMode: polForm.domicileMode as 'OFF' | 'OPTIONAL' | 'REQUIRED',
        capacityMode: polForm.capacityMode as 'OFF' | 'WARN' | 'ENFORCE', sectionCapacity: cap, admissionPrefix: polForm.admissionPrefix.trim(),
      });
      setPolicyOpen(false);
      setNotice('Admissions policy saved.');
      schoolProfile.reload();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function saveDates(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setActionError(null);
    try {
      if (dform.starts && dform.ends && dform.starts > dform.ends) throw new Error('Start date must be on or before the end date');
      await api.updateSessionDates(ctx.schoolId, ctx.sessionId, dform.starts, dform.ends);
      setDatesOpen(false);
      sessions.reload();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function turnOnPush() {
    setPushBusy(true);
    setPushNotice(null);
    try {
      const result = await enablePush();
      if (result === 'granted') setPushNotice('Notifications are on for this browser.');
      else if (result === 'denied') setPushNotice('The browser blocked notifications. Allow them in site settings and try again.');
      else setPushNotice('Push is not configured for this build.');
    } catch (err) {
      setPushNotice((err as Error).message);
    } finally {
      setPushBusy(false);
    }
  }
  async function turnOffPush() {
    setPushBusy(true);
    setPushNotice(null);
    try {
      await disablePush();
      setPushNotice('Notifications are off for this browser.');
    } catch (err) {
      setPushNotice((err as Error).message);
    } finally {
      setPushBusy(false);
    }
  }
  const pushReady = pushSupported();
  const pushAllowed = pushPermission() === 'granted';

  const row = (k: string, v?: string | null) => (
    <div className="rows"><div className="row"><span className="muted" style={{ minWidth: 90 }}>{k}</span><span className="grow">{v || <span className="muted">Not set</span>}</span></div></div>
  );

  return (
    <div>
      <div className="toolbar">
        <div className="muted" style={{ fontSize: 13 }}>
          School profile details and academic-session dates. Changes save to the school's records; nothing here sends messages or moves money.
        </div>
      </div>

      <Card title="School profile" actions={<button className="btn" onClick={openProfile}>Edit</button>}>
        {row('Name', school.data.name)}
        {row('Address', sp.address)}
        {row('Phone', sp.phone)}
        {row('Email', sp.email)}
        {row('Website', sp.website)}
        <div className="hint" style={{ marginTop: 8 }}>The school name comes from the school's main record and is not editable here.</div>
      </Card>

      <Card title="Academic session" actions={<button className="btn" onClick={openDates} disabled={!session}>Edit dates</button>}>
        {row('Session', session?.name ?? ctx.sessionId)}
        {row('Starts', fmtDate(session?.starts_on))}
        {row('Ends', fmtDate(session?.ends_on))}
        <div className="hint" style={{ marginTop: 8 }}>Dates are saved on the academic-session record for {session?.name ?? ctx.sessionId}.</div>
      </Card>

      <Card title="Admissions policy" actions={<button className="btn" onClick={openPolicy}>Edit</button>}>
        {row('Photo', polView.photoRequired ? 'Required before an application can be submitted' : 'Optional')}
        {row('Domicile', polView.domicileMode === 'REQUIRED' ? 'State required before submitting' : polView.domicileMode === 'OFF' ? 'Not collected' : 'Optional')}
        {row('Section capacity', polView.sectionCapacity === 0 ? 'No limit set' : `${polView.sectionCapacity} students per section`)}
        {row('When a section is full', polView.capacityMode === 'ENFORCE' ? 'Block the allocation' : polView.capacityMode === 'OFF' ? 'Ignore capacity' : 'Warn, but allow')}
        {row('Admission number prefix', polView.admissionPrefix)}
        <div className="hint" style={{ marginTop: 8 }}>These are this school's own rules. Nothing here is a legal requirement; set them to match your school's approved admission policy.</div>
      </Card>
      <Card title="Browser notifications" actions={pushReady ? (
        <button className="btn" onClick={pushAllowed ? turnOffPush : turnOnPush} disabled={pushBusy}>
          {pushBusy ? 'Saving…' : pushAllowed ? 'Turn off' : 'Enable'}
        </button>
      ) : undefined}>
        {row('Status', pushReady ? (pushAllowed ? 'Allowed on this browser' : 'Not enabled') : 'Not configured for this build')}
        <div className="hint" style={{ marginTop: 8 }}>
          Alerts always arrive in the in-app inbox. This only adds device notifications for this browser and account.
        </div>
        {pushNotice && <p className="hint" role="status">{pushNotice}</p>}
      </Card>
      {notice && <p className="hint" role="status">{notice}</p>}

      {policyOpen && (
        <Modal title="Admissions policy" onClose={() => setPolicyOpen(false)}>
          <form onSubmit={savePolicy}>
            <div className="form-grid">
              <Field label="Photo">
                <select value={polForm.photoRequired ? 'yes' : 'no'} onChange={(e) => setPolForm({ ...polForm, photoRequired: e.target.value === 'yes' })}>
                  <option value="no">Optional</option><option value="yes">Required to submit</option>
                </select>
              </Field>
              <Field label="Domicile">
                <select value={polForm.domicileMode} onChange={(e) => setPolForm({ ...polForm, domicileMode: e.target.value })}>
                  <option value="OFF">Not collected</option><option value="OPTIONAL">Optional</option><option value="REQUIRED">Required to submit</option>
                </select>
              </Field>
              <Field label="Students per section (0 = no limit)"><input type="number" min="0" max="999" value={polForm.sectionCapacity} onChange={(e) => setPolForm({ ...polForm, sectionCapacity: e.target.value })} /></Field>
              <Field label="When a section is full">
                <select value={polForm.capacityMode} onChange={(e) => setPolForm({ ...polForm, capacityMode: e.target.value })}>
                  <option value="OFF">Ignore capacity</option><option value="WARN">Warn, but allow</option><option value="ENFORCE">Block the allocation</option>
                </select>
              </Field>
              <Field label="Admission number prefix"><input maxLength={12} value={polForm.admissionPrefix} onChange={(e) => setPolForm({ ...polForm, admissionPrefix: e.target.value })} required /></Field>
            </div>
            {actionError && <ErrorBox message={actionError} />}
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setPolicyOpen(false)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Modal>
      )}

      {profileOpen && (
        <Modal title="Edit school profile" onClose={() => setProfileOpen(false)}>
          <form onSubmit={saveProfile}>
            <div className="form-grid">
              <Field label="Address"><input maxLength={200} value={pform.address} onChange={(e) => setPform({ ...pform, address: e.target.value })} /></Field>
              <Field label="Phone"><input maxLength={20} value={pform.phone} onChange={(e) => setPform({ ...pform, phone: e.target.value })} /></Field>
              <Field label="Email"><input type="email" maxLength={120} value={pform.email} onChange={(e) => setPform({ ...pform, email: e.target.value })} /></Field>
              <Field label="Website"><input maxLength={120} placeholder="https://" value={pform.website} onChange={(e) => setPform({ ...pform, website: e.target.value })} /></Field>
            </div>
            {actionError && <ErrorBox message={actionError} />}
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setProfileOpen(false)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Modal>
      )}

      {datesOpen && (
        <Modal title={`Session dates: ${session?.name ?? ctx.sessionId}`} onClose={() => setDatesOpen(false)}>
          <form onSubmit={saveDates}>
            <div className="form-grid">
              <Field label="Start date"><input type="date" value={dform.starts} onChange={(e) => setDform({ ...dform, starts: e.target.value })} /></Field>
              <Field label="End date"><input type="date" value={dform.ends} onChange={(e) => setDform({ ...dform, ends: e.target.value })} /></Field>
            </div>
            {actionError && <ErrorBox message={actionError} />}
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setDatesOpen(false)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
