import { useMemo, useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import type { ParentStudentLink } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Spinner, useAsync } from '../components/ui';

const PAGE = 25;

export default function ParentLinks() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const links = useAsync(() => api.listParentLinks(ctx), [ctx.schoolId, ctx.sessionId]);
  const parents = useAsync(() => api.listParentProfiles(ctx), [ctx.schoolId, ctx.sessionId]);
  const students = useAsync(() => api.listStudents(ctx), [ctx.schoolId, ctx.sessionId]);

  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [adding, setAdding] = useState(false);
  const [parentId, setParentId] = useState('');
  const [studentQuery, setStudentQuery] = useState('');
  const [studentId, setStudentId] = useState('');
  const [removing, setRemoving] = useState<ParentStudentLink | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const parentById = useMemo(() => new Map((parents.data ?? []).map((p) => [p.id, p])), [parents.data]);
  const studentById = useMemo(() => new Map((students.data ?? []).map((s) => [s.id, s])), [students.data]);
  const linkedStudents = useMemo(() => new Set((links.data ?? []).map((l) => l.student_id)), [links.data]);

  if (links.loading || parents.loading || students.loading) return <Spinner />;
  if (links.error || !links.data) return <ErrorBox message={links.error ?? 'Failed to load parent links'} />;

  const q = query.trim().toLowerCase();
  const rows = links.data.filter((l) => {
    if (!q) return true;
    const p = parentById.get(l.parent_id); const s = studentById.get(l.student_id);
    return (p?.name ?? '').toLowerCase().includes(q) || (p?.email ?? '').toLowerCase().includes(q) || (s?.payload.name ?? '').toLowerCase().includes(q);
  });
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const cur = Math.min(page, pages - 1);
  const shown = rows.slice(cur * PAGE, (cur + 1) * PAGE);
  const unlinked = (students.data ?? []).filter((s) => !linkedStudents.has(s.id) && (s.payload.status ?? 'ACTIVE') !== 'ARCHIVED');
  const activeParents = (parents.data ?? []).filter((p) => !p.deactivated_at);
  const sq = studentQuery.trim().toLowerCase();
  const studentChoices = (students.data ?? []).filter((s) => !sq || s.payload.name.toLowerCase().includes(sq) || s.payload.admissionNumber.toLowerCase().includes(sq)).slice(0, 50);

  async function save() {
    setBusy(true); setError(null);
    try {
      const r = await api.linkParentStudent(parentId, studentId);
      setNotice(r.created ? 'Parent linked to the student.' : 'They were already linked.');
      setAdding(false); setParentId(''); setStudentId(''); setStudentQuery('');
      links.reload();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }
  async function remove() {
    if (!removing) return;
    setBusy(true); setError(null);
    try {
      await api.unlinkParentStudent(removing.id);
      setNotice('Link removed. The parent can no longer see this student.');
      setRemoving(null); links.reload();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <div>
      <div className="toolbar">
        <Field inline label="Search"><input value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} placeholder="Parent or student" /></Field>
        <div className="spacer" />
        <button className="btn primary" onClick={() => { setAdding(true); setError(null); setNotice(null); }}>Link a parent</button>
      </div>
      <p className="muted" style={{ fontSize: 13 }}>
        Which parent accounts see which students in the app. To create a parent login and link it in one step, use Accounts.
      </p>
      {notice && <p className="hint" role="status">{notice}</p>}
      {!adding && !removing && <ErrorBox message={error} />}

      <Card title={`Parent-student links (${rows.length})`}>
        {rows.length === 0 ? <Empty>No parent links match.</Empty> : (
          <>
            <table className="data">
              <thead><tr><th>Parent</th><th>Parent email</th><th>Student</th><th>Class</th><th /></tr></thead>
              <tbody>
                {shown.map((l) => {
                  const p = parentById.get(l.parent_id); const s = studentById.get(l.student_id);
                  return (
                    <tr key={l.id}>
                      <td>{p?.name ?? l.parent_id}{p?.deactivated_at ? <span className="muted"> (deactivated)</span> : null}</td>
                      <td className="muted">{p?.email ?? '-'}</td>
                      <td>{s?.payload.name ?? l.student_id}</td>
                      <td>{s?.payload.classGrade ?? '-'}{s?.payload.division ? ` ${s.payload.division}` : ''}</td>
                      <td className="right"><button className="btn small danger" onClick={() => { setRemoving(l); setError(null); }}>Unlink</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {pages > 1 && (
              <div className="toolbar" style={{ marginTop: 8 }}>
                <button className="btn small" disabled={cur === 0} onClick={() => setPage(cur - 1)}>Previous</button>
                <span className="muted">Page {cur + 1} of {pages}</span>
                <button className="btn small" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>Next</button>
              </div>
            )}
          </>
        )}
      </Card>

      <Card title={`Students with no linked parent (${unlinked.length})`}>
        {unlinked.length === 0 ? <Empty>Every student has at least one linked parent account.</Empty> : (
          <table className="data">
            <thead><tr><th>Student</th><th>Admission no.</th><th>Guardian on record</th><th /></tr></thead>
            <tbody>
              {unlinked.slice(0, 50).map((s) => (
                <tr key={s.id}>
                  <td>{s.payload.name}</td><td>{s.payload.admissionNumber}</td>
                  <td>{s.payload.parentName || '-'}<div className="muted" style={{ fontSize: 12 }}>{s.payload.parentEmail || s.payload.parentPhone}</div></td>
                  <td className="right"><button className="btn small" onClick={() => { setStudentId(s.id); setStudentQuery(s.payload.name); setAdding(true); setError(null); }}>Link</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      {adding && (
        <Modal title="Link a parent to a student" onClose={() => setAdding(false)}>
          <ErrorBox message={error} />
          <Field label="Parent account (required)">
            <select value={parentId} onChange={(e) => setParentId(e.target.value)} required>
              <option value="">Choose a parent</option>
              {activeParents.map((p) => <option key={p.id} value={p.id}>{p.name} ({p.email})</option>)}
            </select>
          </Field>
          {activeParents.length === 0 && <p className="muted">No active parent accounts exist yet. Create one in Accounts first.</p>}
          <Field label="Find student"><input value={studentQuery} onChange={(e) => { setStudentQuery(e.target.value); setStudentId(''); }} placeholder="Name or admission number" /></Field>
          <Field label="Student (required)">
            <select value={studentId} onChange={(e) => setStudentId(e.target.value)} size={Math.min(6, Math.max(2, studentChoices.length))}>
              {studentChoices.map((s) => <option key={s.id} value={s.id}>{s.payload.name} · {s.payload.admissionNumber} · {s.payload.classGrade}{s.payload.division}</option>)}
            </select>
          </Field>
          <div className="actions">
            <button className="btn" onClick={() => setAdding(false)}>Cancel</button>
            <button className="btn primary" disabled={busy || !parentId || !studentId} onClick={save}>{busy ? 'Linking…' : 'Link'}</button>
          </div>
        </Modal>
      )}

      {removing && (
        <Modal title="Unlink this parent?" onClose={() => setRemoving(null)}>
          <ErrorBox message={error} />
          <p>
            {parentById.get(removing.parent_id)?.name ?? 'This parent'} will no longer see {studentById.get(removing.student_id)?.payload.name ?? 'this student'} in the app.
            The accounts and the student record are not changed.
          </p>
          <div className="actions">
            <button className="btn" onClick={() => setRemoving(null)}>Cancel</button>
            <button className="btn danger" disabled={busy} onClick={remove}>{busy ? 'Removing…' : 'Unlink'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
