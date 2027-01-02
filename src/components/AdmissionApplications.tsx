import { openDocument } from '../lib/openDocument';
import React, { useMemo, useState } from 'react';
import * as api from '../api';
import type {
  AdmissionApplication, AdmissionDocCategory, AdmissionGuardian, AdmissionPayload, AdmissionStatus, Klass, Profile, Section,
} from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Pill, Spinner, useAsync } from './ui';

const PAGE_SIZE = 20;
const STATUSES: AdmissionStatus[] = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'WAITLISTED', 'APPROVED', 'REJECTED', 'ENROLLED'];
const TONE: Record<AdmissionStatus, 'ok' | 'warn' | 'bad' | 'neutral'> = {
  DRAFT: 'neutral', SUBMITTED: 'warn', UNDER_REVIEW: 'warn', WAITLISTED: 'warn', APPROVED: 'ok', REJECTED: 'bad', ENROLLED: 'ok',
};
const LABEL = (s: string) => s.replace('_', ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
const CATEGORIES: AdmissionDocCategory[] = ['PHOTO', 'BIRTH_CERTIFICATE', 'TRANSFER_CERTIFICATE', 'PREVIOUS_MARKSHEET', 'ADDRESS_PROOF', 'ID_PROOF', 'OTHER'];

interface FormState {
  name: string; dob: string; gender: string; bloodGroup: string; address: string; classId: string;
  guardians: AdmissionGuardian[]; prevName: string; prevClass: string; tcNumber: string;
  domicileState: string; domicileDistrict: string; remarks: string;
}
const blankGuardian = (): AdmissionGuardian => ({ relation: 'Father', name: '', phone: '', email: '' });
const blankForm = (): FormState => ({
  name: '', dob: '', gender: 'Unspecified', bloodGroup: '', address: '', classId: '', guardians: [blankGuardian()],
  prevName: '', prevClass: '', tcNumber: '', domicileState: '', domicileDistrict: '', remarks: '',
});
function formFrom(a: AdmissionApplication): FormState {
  return {
    name: a.applicant.name ?? '', dob: a.applicant.dob ?? '', gender: a.applicant.gender || 'Unspecified',
    bloodGroup: a.applicant.bloodGroup ?? '', address: a.applicant.address ?? '', classId: a.requested_class_id ?? '',
    guardians: a.guardians.length ? a.guardians.map((g) => ({ ...g, email: g.email ?? '' })) : [blankGuardian()],
    prevName: a.previous_school.name ?? '', prevClass: a.previous_school.lastClass ?? '', tcNumber: a.previous_school.tcNumber ?? '',
    domicileState: a.domicile.state ?? '', domicileDistrict: a.domicile.district ?? '', remarks: a.remarks ?? '',
  };
}
function toPayload(f: FormState): AdmissionPayload {
  return {
    applicant: { name: f.name.trim(), dob: f.dob, gender: f.gender, bloodGroup: f.bloodGroup.trim(), address: f.address.trim() },
    guardians: f.guardians.filter((g) => g.name.trim() || g.phone.trim()).map((g) => ({
      relation: g.relation, name: g.name.trim(), phone: g.phone.trim(), email: (g.email ?? '').trim(),
    })),
    previous_school: { name: f.prevName.trim(), lastClass: f.prevClass.trim(), tcNumber: f.tcNumber.trim() },
    domicile: { state: f.domicileState.trim(), district: f.domicileDistrict.trim() },
    requested_class_id: f.classId || null,
    remarks: f.remarks.trim(),
  };
}

export default function AdmissionApplications({ ctx, userId, classes, sections, onEnrolled }: {
  ctx: api.Ctx; userId: string; classes: Klass[]; sections: Section[]; onEnrolled: () => void;
}) {
  const list = useAsync(() => api.listAdmissions(ctx), [ctx.schoolId, ctx.sessionId]);
  const parents = useAsync(async () => (await api.listStaffProfiles(ctx)).filter((p) => p.role === 'PARENT'), [ctx.schoolId, ctx.sessionId]);
  const [status, setStatus] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [form, setForm] = useState<FormState | null>(null);
  const [editing, setEditing] = useState<AdmissionApplication | null>(null);
  const [viewId, setViewId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dups, setDups] = useState<Awaited<ReturnType<typeof api.findAdmissionDuplicates>>>([]);

  const className = (id: string | null) => classes.find((c) => c.id === id)?.grade ?? '-';
  const sectionName = (id: string | null) => {
    const s = sections.find((x) => x.id === id);
    return s ? `${className(s.class_id)}-${s.division}` : '-';
  };

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (list.data ?? []).filter((a) => (!status || a.status === status)
      && (!q || (a.applicant.name ?? '').toLowerCase().includes(q) || (a.admission_number ?? '').toLowerCase().includes(q)));
  }, [list.data, status, query]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const shown = rows.slice(Math.min(page, pages - 1) * PAGE_SIZE, (Math.min(page, pages - 1) + 1) * PAGE_SIZE);
  const viewing = (list.data ?? []).find((a) => a.id === viewId) ?? null;

  async function run(fn: () => Promise<unknown>, done?: string) {
    setBusy(true); setError(null); setNotice(null);
    try { await fn(); if (done) setNotice(done); list.reload(); }
    catch (err) { setError((err as Error).message); list.reload(); }
    finally { setBusy(false); }
  }

  async function checkDuplicates() {
    if (!form || form.name.trim().length < 3) { setDups([]); return; }
    try {
      const phone = form.guardians.find((g) => g.phone.trim())?.phone ?? '';
      const found = await api.findAdmissionDuplicates(form.name, form.dob, phone);
      setDups(found.filter((d) => d.id !== editing?.id));
    } catch { setDups([]); }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    setBusy(true); setError(null);
    try {
      const saved = editing ? await api.updateAdmission(editing.id, toPayload(form), editing.version) : await api.createAdmission(toPayload(form));
      setForm(null); setEditing(null); setDups([]);
      setNotice(editing ? 'Application updated.' : 'Draft saved. Submit it when the details are complete.');
      setViewId(saved.id);
      list.reload();
    } catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  if (list.loading) return <Spinner />;
  if (list.error) return <ErrorBox message={list.error} />;

  return (
    <div>
      <div className="toolbar">
        <Field inline label="Search"><input value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} placeholder="Name or admission no." /></Field>
        <Field inline label="Status">
          <select value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}>
            <option value="">All</option>
            {STATUSES.map((s) => <option key={s} value={s}>{LABEL(s)}</option>)}
          </select>
        </Field>
        <div className="spacer" />
        <button className="btn primary" onClick={() => { setForm(blankForm()); setEditing(null); setDups([]); setError(null); setNotice(null); }}>New application</button>
      </div>
      {notice && <p className="hint" role="status">{notice}</p>}
      {!form && !viewing && <ErrorBox message={error} />}

      <Card title={`Applications (${rows.length})`}>
        {rows.length === 0 ? <Empty>No applications match. Use New application to start one.</Empty> : (
          <>
            <table className="data">
              <thead><tr><th>Applicant</th><th>Class applied</th><th>Section</th><th>Guardian</th><th>Status</th><th>Admission no.</th><th /></tr></thead>
              <tbody>
                {shown.map((a) => (
                  <tr key={a.id}>
                    <td>{a.applicant.name}</td>
                    <td>{className(a.requested_class_id)}</td>
                    <td>{sectionName(a.allocated_section_id)}</td>
                    <td>{a.guardians[0]?.name ?? '-'}<div className="muted" style={{ fontSize: 12 }}>{a.guardians[0]?.phone ?? ''}</div></td>
                    <td><Pill tone={TONE[a.status]}>{LABEL(a.status)}</Pill></td>
                    <td>{a.admission_number ?? '-'}</td>
                    <td className="right"><button className="btn small" onClick={() => { setViewId(a.id); setError(null); setNotice(null); }}>Open</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {pages > 1 && (
              <div className="toolbar" style={{ marginTop: 8 }}>
                <button className="btn small" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
                <span className="muted">Page {Math.min(page, pages - 1) + 1} of {pages}</span>
                <button className="btn small" disabled={page >= pages - 1} onClick={() => setPage(page + 1)}>Next</button>
              </div>
            )}
          </>
        )}
      </Card>

      {form && (
        <Modal title={editing ? `Edit application: ${editing.applicant.name}` : 'New admission application'} onClose={() => { setForm(null); setEditing(null); }} wide>
          <form onSubmit={save}>
            <ErrorBox message={error} />
            <h4>Student</h4>
            <div className="grid-2">
              <Field label="Full name"><input value={form.name} required minLength={3} maxLength={120} onChange={(e) => setForm({ ...form, name: e.target.value })} onBlur={checkDuplicates} /></Field>
              <Field label="Date of birth"><input type="date" value={form.dob} max={new Date().toISOString().slice(0, 10)} onChange={(e) => setForm({ ...form, dob: e.target.value })} onBlur={checkDuplicates} /></Field>
              <Field label="Gender">
                <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                  <option>Unspecified</option><option>Female</option><option>Male</option><option>Other</option>
                </select>
              </Field>
              <Field label="Blood group"><input value={form.bloodGroup} maxLength={10} onChange={(e) => setForm({ ...form, bloodGroup: e.target.value })} /></Field>
              <Field label="Class applied for">
                <select value={form.classId} onChange={(e) => setForm({ ...form, classId: e.target.value })}>
                  <option value="">Choose a class</option>
                  {classes.map((c) => <option key={c.id} value={c.id}>{c.grade}</option>)}
                </select>
              </Field>
            </div>
            <Field label="Address"><textarea rows={2} maxLength={500} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
            {dups.length > 0 && (
              <div className="hint" role="alert">
                Possible duplicate: {dups.map((d) => `${d.name} (${d.kind === 'student' ? 'enrolled student' : `application, ${LABEL(d.status)}`})`).join('; ')}. You can still save if this is a different child.
              </div>
            )}
            <h4>Guardians</h4>
            {form.guardians.map((g, i) => (
              <div className="grid-2" key={i}>
                <Field label="Relation">
                  <select value={g.relation} onChange={(e) => setForm({ ...form, guardians: form.guardians.map((x, j) => j === i ? { ...x, relation: e.target.value as AdmissionGuardian['relation'] } : x) })}>
                    <option>Father</option><option>Mother</option><option>Guardian</option>
                  </select>
                </Field>
                <Field label="Name"><input value={g.name} maxLength={120} onChange={(e) => setForm({ ...form, guardians: form.guardians.map((x, j) => j === i ? { ...x, name: e.target.value } : x) })} /></Field>
                <Field label="Phone"><input value={g.phone} maxLength={20} onChange={(e) => setForm({ ...form, guardians: form.guardians.map((x, j) => j === i ? { ...x, phone: e.target.value } : x) })} onBlur={checkDuplicates} /></Field>
                <Field label="Email"><input type="email" value={g.email ?? ''} maxLength={160} onChange={(e) => setForm({ ...form, guardians: form.guardians.map((x, j) => j === i ? { ...x, email: e.target.value } : x) })} /></Field>
              </div>
            ))}
            {form.guardians.length < 5 && <button type="button" className="btn small" onClick={() => setForm({ ...form, guardians: [...form.guardians, { ...blankGuardian(), relation: 'Mother' }] })}>Add guardian</button>}
            <h4>Previous school</h4>
            <div className="grid-2">
              <Field label="School name"><input value={form.prevName} maxLength={120} onChange={(e) => setForm({ ...form, prevName: e.target.value })} /></Field>
              <Field label="Last class"><input value={form.prevClass} maxLength={40} onChange={(e) => setForm({ ...form, prevClass: e.target.value })} /></Field>
              <Field label="Transfer certificate no."><input value={form.tcNumber} maxLength={60} onChange={(e) => setForm({ ...form, tcNumber: e.target.value })} /></Field>
            </div>
            <h4>Domicile</h4>
            <div className="grid-2">
              <Field label="State"><input value={form.domicileState} maxLength={80} onChange={(e) => setForm({ ...form, domicileState: e.target.value })} /></Field>
              <Field label="District"><input value={form.domicileDistrict} maxLength={80} onChange={(e) => setForm({ ...form, domicileDistrict: e.target.value })} /></Field>
            </div>
            <Field label="Remarks"><textarea rows={2} maxLength={1000} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} /></Field>
            <p className="muted" style={{ fontSize: 12 }}>Documents can be added after the draft is saved.</p>
            <div className="actions">
              <button type="button" className="btn" onClick={() => { setForm(null); setEditing(null); }}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Save draft'}</button>
            </div>
          </form>
        </Modal>
      )}

      {viewing && !form && (
        <ApplicationDetail
          key={viewing.id + viewing.version}
          app={viewing} ctx={ctx} userId={userId} sections={sections} parents={parents.data ?? []}
          busy={busy} error={error} notice={notice}
          className={className} sectionName={sectionName}
          onClose={() => { setViewId(null); setError(null); }}
          onEdit={() => { setEditing(viewing); setForm(formFrom(viewing)); setDups([]); setError(null); }}
          run={run}
          onEnrolled={onEnrolled}
        />
      )}
    </div>
  );
}

function ApplicationDetail({ app, ctx, userId, sections, parents, busy, error, notice, className, sectionName, onClose, onEdit, run, onEnrolled }: {
  app: AdmissionApplication; ctx: api.Ctx; userId: string; sections: Section[]; parents: Profile[];
  busy: boolean; error: string | null; notice: string | null;
  className: (id: string | null) => string; sectionName: (id: string | null) => string;
  onClose: () => void; onEdit: () => void; run: (fn: () => Promise<unknown>, done?: string) => Promise<void>; onEnrolled: () => void;
}) {
  const docs = useAsync(() => api.listAdmissionDocuments(ctx, app.id), [app.id, app.version]);
  const history = useAsync(() => api.listAdmissionHistory(ctx, app.id), [app.id, app.version]);
  const [remark, setRemark] = useState('');
  const [section, setSection] = useState(app.allocated_section_id ?? '');
  const [category, setCategory] = useState<AdmissionDocCategory>('BIRTH_CERTIFICATE');
  const [fee, setFee] = useState('');
  const [parentIds, setParentIds] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<'delete' | 'enroll' | 'reject' | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const eligible = sections.filter((s) => !app.requested_class_id || s.class_id === app.requested_class_id);
  const closed = app.status === 'REJECTED' || app.status === 'ENROLLED';
  const review = (to: 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'WAITLISTED', done: string) =>
    run(() => api.reviewAdmission(app.id, to, remark.trim(), to === 'APPROVED' && section ? section : null, app.version), done);

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = api.validateDocumentFile(file, category);
    if (problem) { setLocalError(problem); return; }
    setLocalError(null);
    await run(() => api.uploadAdmissionDocument(ctx, userId, app.id, file, category), 'Document uploaded.');
    docs.reload();
  }
  async function open(path?: string) {
    if (!path) return;
    try { await openDocument(path); }
    catch (err) { setLocalError((err as Error).message); }
  }

  return (
    <Modal title={`${app.applicant.name} · ${LABEL(app.status)}`} onClose={onClose} wide>
      <ErrorBox message={localError ?? error} />
      {notice && <p className="hint" role="status">{notice}</p>}
      <div className="grid-2">
        <div><strong>Date of birth</strong><div>{app.applicant.dob || '-'}</div></div>
        <div><strong>Gender / blood group</strong><div>{app.applicant.gender || '-'} / {app.applicant.bloodGroup || '-'}</div></div>
        <div><strong>Class applied</strong><div>{className(app.requested_class_id)}</div></div>
        <div><strong>Section</strong><div>{sectionName(app.allocated_section_id)}</div></div>
        <div><strong>Guardians</strong>{app.guardians.map((g, i) => <div key={i}>{g.relation}: {g.name}, {g.phone}{g.email ? `, ${g.email}` : ''}</div>)}{app.guardians.length === 0 && <div>-</div>}</div>
        <div><strong>Previous school</strong><div>{app.previous_school.name || '-'}{app.previous_school.lastClass ? `, class ${app.previous_school.lastClass}` : ''}</div></div>
        <div><strong>Domicile</strong><div>{[app.domicile.district, app.domicile.state].filter(Boolean).join(', ') || '-'}</div></div>
        <div><strong>Admission number</strong><div>{app.admission_number ?? '-'}</div></div>
      </div>
      {app.applicant.address && <p><strong>Address</strong><br />{app.applicant.address}</p>}
      {app.remarks && <p><strong>Remarks</strong><br />{app.remarks}</p>}
      {app.verification_remark && <p><strong>Reviewer remark</strong><br />{app.verification_remark}</p>}

      <h4>Documents</h4>
      {docs.loading ? <Spinner /> : docs.error ? <ErrorBox message={docs.error} /> : (docs.data ?? []).length === 0 ? <p className="muted">No documents attached.</p> : (
        <table className="data">
          <tbody>
            {(docs.data ?? []).map((d) => (
              <tr key={d.id}>
                <td>{LABEL(d.category)}</td><td className="document-name">{d.file?.name ?? d.file_id}</td>
                <td className="right">
                  <button className="btn small" onClick={() => open(d.file?.object_path)}>View</button>{' '}
                  {!closed && <button className="btn small danger" disabled={busy} onClick={() => run(() => api.removeAdmissionDocument(d.id), 'Document removed.').then(() => docs.reload())}>Remove</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!closed && (
        <div className="toolbar">
          <Field inline label="Type">
            <select value={category} onChange={(e) => setCategory(e.target.value as AdmissionDocCategory)}>
              {CATEGORIES.map((c) => <option key={c} value={c}>{LABEL(c)}</option>)}
            </select>
          </Field>
          <Field inline label="File (PDF, JPEG, PNG, DOCX, up to 10 MB)">
            <input type="file" accept=".pdf,.jpg,.jpeg,.png,.docx" disabled={busy} onChange={upload} />
          </Field>
        </div>
      )}

      <h4>History</h4>
      {history.loading ? <Spinner /> : (
        <ul className="muted" style={{ fontSize: 13 }}>
          {(history.data ?? []).map((h) => (
            <li key={h.id}>{new Date(h.created_at).toLocaleString()}: {h.from_status ? `${LABEL(h.from_status)} → ` : ''}{LABEL(h.to_status)}{h.remark ? `. ${h.remark}` : ''}</li>
          ))}
        </ul>
      )}

      {(app.status === 'SUBMITTED' || app.status === 'UNDER_REVIEW' || app.status === 'WAITLISTED' || app.status === 'APPROVED') && (
        <>
          <h4>Review</h4>
          <Field label="Remark (required to reject)"><input value={remark} maxLength={1000} onChange={(e) => setRemark(e.target.value)} /></Field>
          {app.status !== 'APPROVED' && (
            <Field label="Section to allocate on approval (optional)">
              <select value={section} disabled={busy} onChange={(e) => setSection(e.target.value)}>
                <option value="">Decide later</option>
                {eligible.map((s) => <option key={s.id} value={s.id}>{className(s.class_id)}-{s.division}</option>)}
              </select>
            </Field>
          )}
          <div className="actions" style={{ justifyContent: 'flex-start' }}>
            {app.status === 'SUBMITTED' && <button className="btn" disabled={busy} onClick={() => review('UNDER_REVIEW', 'Moved to review.')}>Start review</button>}
            {app.status !== 'APPROVED' && <button className="btn" disabled={busy} onClick={() => review('WAITLISTED', 'Waitlisted.')}>Waitlist</button>}
            {app.status !== 'APPROVED' && <button className="btn primary" disabled={busy} onClick={() => review('APPROVED', 'Approved.')}>Approve</button>}
            <button className="btn danger" disabled={busy || remark.trim().length < 3} title={remark.trim().length < 3 ? 'Enter a reason first' : undefined} onClick={() => setConfirm('reject')}>Reject</button>
          </div>
        </>
      )}

      {app.status === 'APPROVED' && (
        <>
          <h4>Section and enrollment</h4>
          <div className="toolbar">
            <Field inline label="Section">
              <select value={section} onChange={(e) => setSection(e.target.value)}>
                <option value="">Choose a section</option>
                {eligible.map((s) => <option key={s.id} value={s.id}>{className(s.class_id)}-{s.division}</option>)}
              </select>
            </Field>
            <button className="btn" disabled={busy || !section || section === app.allocated_section_id}
              onClick={() => run(async () => {
                const r = await api.allocateSection(app.id, section, app.version);
                if (r.allocation?.overCapacity) throw new Error(`Allocated, but the section is over capacity (${r.allocation.occupancy} of ${r.allocation.capacity}).`);
              }, 'Section allocated.')}>Allocate</button>
          </div>
          {app.allocated_section_id && (
            <>
              <div className="grid-2">
                <Field label="Annual fee (₹, optional)"><input type="number" min="0" step="0.01" value={fee} onChange={(e) => setFee(e.target.value)} /></Field>
              </div>
              {parents.length > 0 && (
                <Field label="Link existing parent accounts (optional, up to 5)">
                  <select multiple size={Math.min(5, parents.length)} value={parentIds}
                    onChange={(e) => setParentIds(Array.from(e.target.selectedOptions).slice(0, 5).map((o) => o.value))}>
                    {parents.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.email})</option>)}
                  </select>
                </Field>
              )}
              <button className="btn primary" disabled={busy} onClick={() => setConfirm('enroll')}>Enroll student</button>
            </>
          )}
        </>
      )}

      {app.status === 'ENROLLED' && app.student_id && <GuardianAccess app={app} ctx={ctx} parents={parents} />}

      <div className="actions">
        {app.status === 'DRAFT' && <button className="btn danger" disabled={busy} onClick={() => setConfirm('delete')}>Delete draft</button>}
        {(app.status === 'DRAFT' || app.status === 'SUBMITTED') && <button className="btn" disabled={busy} onClick={onEdit}>Edit</button>}
        {app.status === 'DRAFT' && <button className="btn primary" disabled={busy} onClick={() => run(() => api.submitAdmission(app.id, app.version), 'Application submitted.')}>Submit</button>}
        <button className="btn" onClick={onClose}>Close</button>
      </div>

      {confirm && (
        <Modal title={confirm === 'delete' ? 'Delete this draft?' : confirm === 'reject' ? 'Reject this application?' : 'Enroll this student?'} onClose={() => setConfirm(null)}>
          <p>
            {confirm === 'delete' && 'The draft and its document links are removed. This cannot be undone.'}
            {confirm === 'reject' && 'The application is closed as rejected with your remark. It cannot be reopened.'}
            {confirm === 'enroll' && `${app.applicant.name} is enrolled in ${sectionName(app.allocated_section_id)} with the next admission number${fee ? ' and an opening fee record' : ''}. The application is then closed.`}
          </p>
          <div className="actions">
            <button className="btn" onClick={() => setConfirm(null)}>Cancel</button>
            <button className={confirm === 'enroll' ? 'btn primary' : 'btn danger'} disabled={busy} onClick={async () => {
              const c = confirm; setConfirm(null);
              if (c === 'delete') { await run(() => api.deleteDraftAdmission(app.id, app.version), 'Draft deleted.'); onClose(); }
              else if (c === 'reject') await review('REJECTED', 'Application rejected.');
              else { await run(() => api.finalizeAdmission(app.id, Math.round((parseFloat(fee) || 0) * 100), parentIds, app.version), 'Student enrolled.'); onEnrolled(); }
            }}>{confirm === 'delete' ? 'Delete' : confirm === 'reject' ? 'Reject' : 'Enroll'}</button>
          </div>
        </Modal>
      )}
    </Modal>
  );
}

function GuardianAccess({ app, ctx, parents }: { app: AdmissionApplication; ctx: api.Ctx; parents: Profile[] }) {
  const studentId = app.student_id as string;
  const links = useAsync(() => api.listStudentParentLinks(ctx, studentId), [studentId, app.version]);
  const [mode, setMode] = useState<'link' | 'invite' | null>(null);
  const [parentId, setParentId] = useState('');
  const [name, setName] = useState(app.guardians[0]?.name ?? '');
  const [email, setEmail] = useState(app.guardians.find((g) => g.email)?.email ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const parentById = useMemo(() => new Map(parents.map((p) => [p.id, p])), [parents]);
  const linkedIds = new Set((links.data ?? []).map((l) => l.parent_id));
  const availableParents = parents.filter((p) => !p.deactivated_at && !linkedIds.has(p.id));
  const emailMatch = parents.find((p) => p.email.toLowerCase() === email.trim().toLowerCase());
  const canInvite = name.trim().length >= 3 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && !emailMatch;

  async function link() {
    setBusy(true); setError(null); setNotice(null);
    try {
      const r = await api.linkParentStudent(parentId, studentId);
      setNotice(r.created ? 'Parent linked to this student. They see the student after their next sign-in.' : 'That parent was already linked.');
      setMode(null); setParentId('');
      links.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally { setBusy(false); }
  }

  async function invite() {
    if (emailMatch) {
      setError(`An account with this email already exists (${emailMatch.name}). Link it instead, or manage it in Accounts.`);
      return;
    }
    setBusy(true); setError(null); setNotice(null);
    try {
      const r = await api.adminCreateAccount({ action: 'create', role: 'PARENT', name: name.trim(), email: email.trim(), studentId }, 'invite');
      if (!r.ok) { setError(r.error ?? 'Could not create the guardian login.'); return; }
      setNotice(r.invited === false
        ? 'Guardian account created and linked. Email delivery could not be confirmed — use Resend invitation in Accounts.'
        : 'Guardian invited and linked. They will receive an email to set their password, then see this student after signing in.');
      setMode(null);
      links.reload();
    } catch (err) {
      setError((err as Error).message);
    } finally { setBusy(false); }
  }

  return (
    <div>
      <h4>Guardian login</h4>
      <p className="muted" style={{ fontSize: 13 }}>
        Link an existing parent login or invite one new guardian for this student. Linking or inviting creates one account and one link; it does not send the student's other data.
      </p>
      {error && <ErrorBox message={error} />}
      {notice && <p className="hint" role="status">{notice}</p>}
      {links.loading ? <Spinner /> : links.error ? <ErrorBox message={links.error} /> : (
        (links.data ?? []).length === 0 ? <p className="muted">No parent login is linked to this student yet.</p> : (
          <ul style={{ margin: '4px 0 8px', paddingLeft: 18 }}>
            {(links.data ?? []).map((l) => {
              const p = parentById.get(l.parent_id);
              return (
                <li key={l.id}>
                  {p ? `${p.name} (${p.email})` : l.parent_id}
                  {p?.deactivated_at ? ' — deactivated; reactivate in Accounts to restore access' : ''}
                </li>
              );
            })}
          </ul>
        )
      )}
      {!mode && (
        <div className="actions" style={{ justifyContent: 'flex-start' }}>
          <button className="btn" disabled={busy} onClick={() => { setMode('link'); setError(null); setNotice(null); }}>Link existing parent</button>
          <button className="btn primary" disabled={busy} onClick={() => { setMode('invite'); setError(null); setNotice(null); }}>Invite new guardian</button>
        </div>
      )}
      {mode === 'link' && (
        <div>
          {availableParents.length === 0 ? (
            <p className="muted">No unlinked active parent accounts in this school. Invite a new guardian instead.</p>
          ) : (
            <Field label="Parent account (required)">
              <select value={parentId} disabled={busy} onChange={(e) => setParentId(e.target.value)}>
                <option value="">Choose a parent</option>
                {availableParents.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.email})</option>)}
              </select>
            </Field>
          )}
          <div className="actions" style={{ justifyContent: 'flex-start' }}>
            <button className="btn" disabled={busy} onClick={() => { setMode(null); setParentId(''); setError(null); }}>Cancel</button>
            <button className="btn primary" disabled={busy || !parentId} onClick={() => void link()}>{busy ? 'Linking…' : 'Link parent'}</button>
          </div>
        </div>
      )}
      {mode === 'invite' && (
        <div>
          <div className="grid-2">
            <Field label="Guardian name (required)"><input value={name} maxLength={120} disabled={busy} onChange={(e) => setName(e.target.value)} /></Field>
            <Field label="Guardian email (required)"><input type="email" value={email} maxLength={160} disabled={busy} onChange={(e) => setEmail(e.target.value)} /></Field>
          </div>
          {emailMatch && (
            <div className="hint" role="alert">
              An account with this email already exists ({emailMatch.name}{emailMatch.deactivated_at ? ', deactivated' : ''}). Use Link existing parent, or manage the account in Accounts.
            </div>
          )}
          <p className="muted" style={{ fontSize: 12 }}>One invitation is sent to this address. The guardian sets their own password and is linked to this student only.</p>
          <div className="actions" style={{ justifyContent: 'flex-start' }}>
            <button className="btn" disabled={busy} onClick={() => { setMode(null); setError(null); }}>Cancel</button>
            <button className="btn primary" disabled={busy || !canInvite} onClick={() => void invite()}>{busy ? 'Sending…' : 'Send invitation'}</button>
          </div>
        </div>
      )}
    </div>
  );
}
