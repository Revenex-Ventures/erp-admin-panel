import React, { useMemo, useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import type { Teacher } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Pager, Pill, Spinner, useAsync } from '../components/ui';
import { ReasonDialog, RevisionHistory, TempPasswordNotice } from '../components/RecordTools';
import { usePaged } from '../lib/usePaged';

const PAGE = 25;
type View = 'ACTIVE' | 'ARCHIVED';
const blankForm = { name: '', email: '', employeeId: '', department: '', designation: 'Teacher', qualification: '', phone: '', subjects: '', experienceYears: '0', weeklyPeriods: '0' };

export default function Faculty() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const [view, setView] = useState<View>('ACTIVE');
  const list = usePaged<Teacher>((page, search) => api.listPage<Teacher>('teachers', ctx, {
    page, pageSize: PAGE, search, searchColumns: ['payload->>name', 'payload->>department', 'payload->>employeeId'],
    ...(view === 'ARCHIVED' ? { eq: { 'payload->>status': 'ARCHIVED' } } : { notEq: { 'payload->>status': 'ARCHIVED' } }),
    order: { column: 'payload->>name' },
  }), [ctx.schoolId, ctx.sessionId, view], PAGE);
  const refs = useAsync(async () => {
    const [sections, classes, sectionTeachers] = await Promise.all([api.listSections(ctx), api.listClasses(ctx), api.listSectionTeachers(ctx)]);
    return { sections, classes, sectionTeachers };
  }, [ctx.schoolId, ctx.sessionId, list.data]);

  const [mode, setMode] = useState<'add' | 'edit' | null>(null);
  const [target, setTarget] = useState<Teacher | null>(null);
  const [form, setForm] = useState(blankForm);
  const [sectionIds, setSectionIds] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [archiving, setArchiving] = useState<Teacher | null>(null);
  const [history, setHistory] = useState<Teacher | null>(null);
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const sectionLabel = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of refs.data?.sections ?? []) map.set(s.id, `${refs.data?.classes.find((c) => c.id === s.class_id)?.grade ?? s.class_id}-${s.division}`);
    return map;
  }, [refs.data]);
  const assignedByProfile = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const st of refs.data?.sectionTeachers ?? []) map.set(st.profile_id, [...(map.get(st.profile_id) ?? []), st.section_id]);
    return map;
  }, [refs.data]);

  if (list.loading && !list.data) return <Spinner />;
  if (list.error && !list.data) return <ErrorBox message={list.error} />;

  function openAdd() { setMode('add'); setTarget(null); setForm(blankForm); setSectionIds([]); setReason(''); setActionError(null); setTempPassword(null); }
  function openEdit(t: Teacher) {
    setMode('edit'); setTarget(t); setReason(''); setActionError(null);
    setForm({
      name: t.payload.name, email: t.payload.email ?? '', employeeId: t.payload.employeeId ?? '', department: t.payload.department ?? '',
      designation: t.payload.designation ?? '', qualification: t.payload.qualification ?? '', phone: t.payload.phone ?? '',
      subjects: (t.payload.subjects ?? []).join(', '), experienceYears: String(t.payload.experienceYears ?? 0), weeklyPeriods: String(t.payload.weeklyPeriods ?? 0),
    });
    setSectionIds(assignedByProfile.get(t.profile_id) ?? []);
  }
  const subjects = () => form.subjects.split(',').map((s) => s.trim()).filter(Boolean);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setActionError(null);
    try {
      if (mode === 'add') {
        const r = await api.adminCreateAccount({
          action: 'create', role: 'TEACHER', name: form.name.trim(), email: form.email.trim(), department: form.department.trim(),
          designation: form.designation.trim() || 'Teacher', qualification: form.qualification.trim(), phone: form.phone.trim(), subjects: subjects(), sectionIds,
        });
        if (!r.ok) throw new Error(r.error ?? 'The account could not be created');
        setNotice('Faculty member added with a login.');
        if (r.temporaryPassword) setTempPassword(r.temporaryPassword); else setMode(null);
        list.reload();
        return;
      }
      if (!target) return;
      await api.saveFacultyProfile(target.id, {
        name: form.name.trim(), employeeId: form.employeeId.trim(), department: form.department.trim(), designation: form.designation.trim(),
        qualification: form.qualification.trim(), phone: form.phone.trim(), subjects: subjects(),
        experienceYears: parseInt(form.experienceYears, 10) || 0, weeklyPeriods: parseInt(form.weeklyPeriods, 10) || 0,
      }, reason.trim());
      const before = [...(assignedByProfile.get(target.profile_id) ?? [])].sort().join();
      if (before !== [...sectionIds].sort().join()) await api.setTeacherSections(target.id, sectionIds, reason.trim());
      setNotice('Faculty record updated.');
      setMode(null); list.reload();
    } catch (err) { setActionError((err as Error).message); } finally { setBusy(false); }
  }

  async function confirmArchive(why: string) {
    if (!archiving) return;
    const restoring = view === 'ARCHIVED';
    setBusy(true); setActionError(null);
    try {
      await api.setTeacherArchived(archiving.id, !restoring, why);
      const login = await api.adminSetActive(archiving.profile_id, restoring);
      setNotice(login.ok
        ? (restoring ? 'Faculty member restored and the login switched back on.' : 'Faculty member archived. Teaching assignments were removed and the login was switched off.')
        : `${restoring ? 'Restored' : 'Archived'}, but the login could not be ${restoring ? 'switched on' : 'switched off'} (${login.error}). Change it in Accounts.`);
      setArchiving(null); list.reload();
    } catch (err) { setActionError((err as Error).message); } finally { setBusy(false); }
  }

  const sectionsList = refs.data?.sections ?? [];

  return (
    <div>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={view === 'ACTIVE'} className={view === 'ACTIVE' ? 'active' : ''} onClick={() => { setView('ACTIVE'); list.resetPage(); }}>Active</button>
        <button role="tab" aria-selected={view === 'ARCHIVED'} className={view === 'ARCHIVED' ? 'active' : ''} onClick={() => { setView('ARCHIVED'); list.resetPage(); }}>Archived</button>
      </div>
      <div className="toolbar">
        <Field inline label="Search"><input value={list.input} onChange={(e) => list.setInput(e.target.value)} placeholder="Name, department or employee ID" /></Field>
        <div className="spacer" />
        <button className="btn primary" onClick={openAdd}>Add faculty</button>
      </div>
      <p className="muted" style={{ fontSize: 13 }}>
        Teachers and their login. Archiving removes teaching assignments and switches the login off; the record, attendance and marks they entered are kept. Restoring brings the earlier sections back.
      </p>
      {notice && <p className="hint" role="status">{notice}</p>}
      {!mode && !archiving && <ErrorBox message={actionError ?? list.error} />}

      <Card title={`${view === 'ARCHIVED' ? 'Archived' : 'Active'} faculty (${list.total})`}>
        {list.rows.length === 0 ? <Empty>{view === 'ARCHIVED' ? 'No archived faculty.' : 'No faculty match.'}</Empty> : (
          <>
            <table className="data">
              <thead><tr><th>Name</th><th>Employee ID</th><th>Department</th><th>Subjects</th><th>Sections</th><th /></tr></thead>
              <tbody>
                {list.rows.map((t) => (
                  <tr key={t.id}>
                    <td>{t.payload.name}<div className="muted" style={{ fontSize: 12 }}>{t.payload.designation}</div></td>
                    <td>{t.payload.employeeId}</td>
                    <td>{t.payload.department}</td>
                    <td>{(t.payload.subjects ?? []).join(', ') || '-'}</td>
                    <td>{view === 'ARCHIVED' ? <Pill tone="neutral">ARCHIVED</Pill> : ((assignedByProfile.get(t.profile_id) ?? []).map((id) => sectionLabel.get(id) ?? id).join(', ') || '-')}</td>
                    <td className="right">
                      {view === 'ACTIVE' && <button className="btn small" onClick={() => openEdit(t)}>Edit</button>}{' '}
                      <button className="btn small" onClick={() => setHistory(t)}>History</button>{' '}
                      {t.profile_id !== profile!.id && <button className={view === 'ACTIVE' ? 'btn small danger' : 'btn small'} onClick={() => { setActionError(null); setArchiving(t); }}>{view === 'ACTIVE' ? 'Archive' : 'Restore'}</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager page={list.page} pageSize={PAGE} total={list.total} onPage={list.setPage} />
          </>
        )}
      </Card>

      {mode && (
        <Modal title={mode === 'add' ? 'Add faculty' : `Edit ${target?.payload.name}`} onClose={() => { setMode(null); setTempPassword(null); }} wide>
          {tempPassword ? <TempPasswordNotice password={tempPassword} onDone={() => { setTempPassword(null); setMode(null); }} /> : (
            <form onSubmit={submit}>
              <ErrorBox message={actionError} />
              <div className="grid-2">
                <Field label="Full name (required)"><input required minLength={3} maxLength={120} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
                {mode === 'add'
                  ? <Field label="Login email (required)"><input type="email" required maxLength={160} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} /></Field>
                  : <Field label="Employee ID"><input maxLength={40} value={form.employeeId} onChange={(e) => setForm({ ...form, employeeId: e.target.value })} /></Field>}
                <Field label="Department"><input maxLength={80} value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} /></Field>
                <Field label="Designation"><input maxLength={80} value={form.designation} onChange={(e) => setForm({ ...form, designation: e.target.value })} /></Field>
                <Field label="Qualification"><input maxLength={120} value={form.qualification} onChange={(e) => setForm({ ...form, qualification: e.target.value })} /></Field>
                <Field label="Phone"><input maxLength={24} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} /></Field>
                {mode === 'edit' && <Field label="Experience (years)"><input type="number" min="0" max="60" value={form.experienceYears} onChange={(e) => setForm({ ...form, experienceYears: e.target.value })} /></Field>}
                {mode === 'edit' && <Field label="Periods per week"><input type="number" min="0" max="80" value={form.weeklyPeriods} onChange={(e) => setForm({ ...form, weeklyPeriods: e.target.value })} /></Field>}
              </div>
              <Field label="Subjects (comma separated)"><input value={form.subjects} onChange={(e) => setForm({ ...form, subjects: e.target.value })} /></Field>
              <Field label="Sections taught (hold Ctrl or Cmd to pick several, up to 12)">
                <select multiple size={Math.min(6, Math.max(3, sectionsList.length))} value={sectionIds}
                  onChange={(e) => setSectionIds(Array.from(e.target.selectedOptions).slice(0, 12).map((o) => o.value))}>
                  {sectionsList.map((s) => <option key={s.id} value={s.id}>{sectionLabel.get(s.id) ?? s.id}</option>)}
                </select>
              </Field>
              {mode === 'edit' && <Field label="Reason for the change (optional)"><input maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
              {mode === 'add' && <p className="muted" style={{ fontSize: 12 }}>A login is created with a temporary password, shown once.</p>}
              <div className="actions">
                <button type="button" className="btn" onClick={() => setMode(null)}>Cancel</button>
                <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : mode === 'add' ? 'Add faculty' : 'Save changes'}</button>
              </div>
            </form>
          )}
        </Modal>
      )}

      {archiving && (
        <ReasonDialog title={view === 'ACTIVE' ? `Archive ${archiving.payload.name}?` : `Restore ${archiving.payload.name}?`}
          confirmLabel={view === 'ACTIVE' ? 'Archive' : 'Restore'} danger={view === 'ACTIVE'} busy={busy} error={actionError}
          body={view === 'ACTIVE'
            ? <p>Their teaching assignments are removed and their login is switched off immediately. The record and everything they entered stay.</p>
            : <p>Their earlier sections come back and the login is switched on again with the old password.</p>}
          onConfirm={confirmArchive} onClose={() => setArchiving(null)} />
      )}
      {history && <RevisionHistory ctx={ctx} table="teachers" recordId={history.id} title={history.payload.name} onClose={() => setHistory(null)} />}
    </div>
  );
}
