import { useMemo, useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import { Card, Empty, ErrorBox, Field, Modal, Spinner, useAsync } from '../components/ui';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function Structure() {
  const { profile } = useAuth();
  const canSchedule = profile?.role === 'ADMIN';
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const { data, error, loading, reload } = useAsync(async () => {
    const [classes, sections, subjects, timetables] = await Promise.all([
      api.listClasses(ctx), api.listSections(ctx), api.listSubjects(ctx), api.listTimetables(ctx),
    ]);
    return { classes, sections, subjects, timetables };
  }, [ctx.schoolId, ctx.sessionId]);

  const [tab, setTab] = useState<'classes' | 'subjects' | 'timetable'>('classes');
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [addClass, setAddClass] = useState(false);
  const [classForm, setClassForm] = useState({ grade: '' });
  const [addSection, setAddSection] = useState(false);
  const [sectionForm, setSectionForm] = useState({ classId: '', division: '' });
  const [addSubject, setAddSubject] = useState(false);
  const [subjectForm, setSubjectForm] = useState({ name: '' });
  const [addSlot, setAddSlot] = useState(false);
  const [editingSlotId, setEditingSlotId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<{ kind: 'class' | 'section'; id: string; current: string; value: string; reason: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editSubject, setEditSubject] = useState<{ id: string; name: string } | null>(null);
  const [confirm, setConfirm] = useState<{ title: string; body: string; action: () => Promise<void> } | null>(null);
  const [slotForm, setSlotForm] = useState({ sectionId: '', dayOfWeek: 'Monday', periodNumber: '1', startTime: '', endTime: '', subject: '', teacherName: '', roomNumber: '' });

  const sectionLabel = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of data?.sections ?? []) {
      const grade = data?.classes.find((c) => c.id === s.class_id)?.grade ?? s.class_id;
      map.set(s.id, `${grade}-${s.division}`);
    }
    return map;
  }, [data]);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load'} />;

  async function run(fn: () => Promise<void>, close: () => void) {
    setBusy(true);
    setActionError(null);
    try { await fn(); close(); reload(); }
    catch (err) { setActionError((err as Error).message); }
    finally { setBusy(false); }
  }

  const ask = (title: string, body: string, action: () => Promise<void>) => setConfirm({ title, body, action });
  const fail = (message: string) => { setActionError(message); };
  const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');

  return (
    <div>
      <div className="tabs">
        <button className={tab === 'classes' ? 'active' : ''} onClick={() => setTab('classes')}>Classes & sections</button>
        <button className={tab === 'subjects' ? 'active' : ''} onClick={() => setTab('subjects')}>Subjects</button>
        <button className={tab === 'timetable' ? 'active' : ''} onClick={() => setTab('timetable')}>Timetable</button>
      </div>
      {notice && <p className="hint" role="status">{notice}</p>}
      {!renaming && !confirm && !addClass && !addSection && !addSubject && !addSlot && !editSubject && <ErrorBox message={actionError} />}

      {tab === 'classes' && (
        <Card title="Classes and sections" actions={
          <>
            <button className="btn small" onClick={() => { setClassForm({ grade: '' }); setAddClass(true); }}>Add class</button>{' '}
            <button className="btn small" onClick={() => { setSectionForm({ classId: data.classes[0]?.id ?? '', division: '' }); setAddSection(true); }} disabled={data.classes.length === 0}>Add section</button>
          </>
        }>
          {data.classes.length === 0 ? <Empty>No classes yet. Add the first class to begin.</Empty> : (
            <table className="data">
              <thead><tr><th>Class</th><th>Sections</th><th /></tr></thead>
              <tbody>
                {data.classes.map((c) => {
                  const secs = data.sections.filter((s) => s.class_id === c.id);
                  return (
                    <tr key={c.id}>
                      <td>Class {c.grade}</td>
                      <td>
                        {secs.length === 0 ? <span className="muted">No sections</span> : secs.map((s) => (
                          <span key={s.id} style={{ marginRight: 10 }}>
                            {c.grade}-{s.division}{' '}
                            <button className="btn small" aria-label={`Rename section ${c.grade}-${s.division}`} onClick={() => { setActionError(null); setRenaming({ kind: 'section', id: s.id, current: s.division, value: s.division, reason: '' }); }}>✎</button>{' '}
                            <button className="btn small danger" aria-label={`Remove section ${c.grade}-${s.division}`} onClick={() => ask(`Remove section ${c.grade}-${s.division}?`, 'Students, attendance and fees tied to this section may stop resolving to a section. Move or archive them first. This cannot be undone.', () => api.deleteSection(ctx, s.id))}>×</button>
                          </span>
                        ))}
                      </td>
                      <td className="right">
                        <button className="btn small" onClick={() => { setActionError(null); setRenaming({ kind: 'class', id: c.id, current: c.grade, value: c.grade, reason: '' }); }}>Rename</button>{' '}
                        <button className="btn small danger" onClick={() => ask(`Remove class ${c.grade}?`, 'The class has no sections. This cannot be undone.', () => api.deleteClass(ctx, c.id))} disabled={secs.length > 0} title={secs.length > 0 ? 'Remove its sections first' : undefined}>Remove</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {tab === 'subjects' && (
        <Card title="Subjects" actions={<button className="btn small" onClick={() => { setSubjectForm({ name: '' }); setAddSubject(true); }}>Add subject</button>}>
          {data.subjects.length === 0 ? <Empty>No subjects yet.</Empty> : (
            <table className="data">
              <thead><tr><th>Name</th><th /></tr></thead>
              <tbody>
                {data.subjects.map((s) => (
                  <tr key={s.id}>
                    <td>{s.name}</td>
                    <td className="right"><button className="btn small" onClick={() => setEditSubject({ id: s.id, name: s.name })}>Rename</button>{' '}<button className="btn small danger" onClick={() => ask(`Remove subject ${s.name}?`, 'Timetable slots and marks that mention this subject keep the name as text. This cannot be undone.', () => api.deleteSubject(ctx, s.id))}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {tab === 'timetable' && (
        <Card title="Timetable slots" actions={canSchedule && <button className="btn small" onClick={() => { setEditingSlotId(null); setSlotForm({ ...slotForm, sectionId: data.sections[0]?.id ?? '' }); setAddSlot(true); setActionError(null); }} disabled={data.sections.length === 0}>Add slot</button>}>
          {data.timetables.length === 0 ? <Empty>No timetable slots yet.</Empty> : (
            <table className="data">
              <thead><tr><th>Section</th><th>Day</th><th>Period</th><th>Time</th><th>Subject</th><th>Teacher</th><th /></tr></thead>
              <tbody>
                {data.timetables
                  .slice()
                  .sort((a, b) => (a.section_id + a.payload.dayOfWeek! + String(a.payload.periodNumber)).localeCompare(b.section_id + b.payload.dayOfWeek! + String(b.payload.periodNumber)))
                  .map((t) => (
                    <tr key={t.id}>
                      <td>{sectionLabel.get(t.section_id) ?? t.section_id}</td>
                      <td>{t.payload.dayOfWeek}</td>
                      <td>{t.payload.periodNumber}</td>
                      <td>{t.payload.startTime}–{t.payload.endTime}</td>
                      <td>{t.payload.subject}</td>
                      <td>{t.payload.teacherName}</td>
                      <td className="right">{canSchedule && <><button className="btn small" onClick={() => { setSlotForm({ sectionId: t.section_id, dayOfWeek: t.payload.dayOfWeek ?? 'Monday', periodNumber: String(t.payload.periodNumber ?? 1), startTime: t.payload.startTime ?? '', endTime: t.payload.endTime ?? '', subject: t.payload.subject ?? '', teacherName: t.payload.teacherName ?? '', roomNumber: t.payload.roomNumber ?? '' }); setEditingSlotId(t.id); setAddSlot(true); setActionError(null); }}>Edit</button>{' '}<button className="btn small danger" onClick={() => ask('Remove this timetable slot?', 'The period becomes free for this section. This cannot be undone.', () => api.deleteTimetableSlot(ctx, t.id))}>Remove</button></>}</td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {addClass && (
        <Modal title="Add a class" onClose={() => setAddClass(false)}>
          <ErrorBox message={actionError} />
          <form onSubmit={(e) => { e.preventDefault(); const g = classForm.grade.trim(); if (data.classes.some((c) => c.grade.toLowerCase() === g.toLowerCase() || c.id === `class_${slug(g)}`)) { fail(`Class ${g} already exists.`); return; } run(() => api.saveClass(ctx, `class_${slug(g)}`, g), () => setAddClass(false)); }}>
            <Field label="Grade (e.g. 10)"><input value={classForm.grade} onChange={(e) => setClassForm({ grade: e.target.value })} required /></Field>
            <div className="actions">
              <button type="button" className="btn" onClick={() => setAddClass(false)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>Add class</button>
            </div>
          </form>
        </Modal>
      )}

      {addSection && (
        <Modal title="Add a section" onClose={() => setAddSection(false)}>
          <ErrorBox message={actionError} />
          <form onSubmit={(e) => { e.preventDefault(); const div = sectionForm.division.trim().toUpperCase(); const sid = `sec_${slug(sectionForm.classId)}_${slug(div)}`; if (data.sections.some((x) => x.id === sid || (x.class_id === sectionForm.classId && x.division.toUpperCase() === div))) { fail(`That class already has a section ${div}.`); return; } run(() => api.saveSection(ctx, sid, sectionForm.classId, div), () => setAddSection(false)); }}>
            <Field label="Class">
              <select value={sectionForm.classId} onChange={(e) => setSectionForm({ ...sectionForm, classId: e.target.value })}>
                {data.classes.map((c) => <option key={c.id} value={c.id}>Class {c.grade}</option>)}
              </select>
            </Field>
            <Field label="Division (e.g. A)"><input value={sectionForm.division} onChange={(e) => setSectionForm({ ...sectionForm, division: e.target.value })} required maxLength={3} /></Field>
            <div className="actions">
              <button type="button" className="btn" onClick={() => setAddSection(false)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>Add section</button>
            </div>
          </form>
        </Modal>
      )}

      {addSubject && (
        <Modal title="Add a subject" onClose={() => setAddSubject(false)}>
          <ErrorBox message={actionError} />
          <form onSubmit={(e) => { e.preventDefault(); const nm = subjectForm.name.trim(); if (data.subjects.some((x) => x.name.toLowerCase() === nm.toLowerCase() || x.id === `sub_${slug(nm)}`)) { fail(`Subject ${nm} already exists.`); return; } run(() => api.saveSubject(ctx, `sub_${slug(nm)}`, nm), () => setAddSubject(false)); }}>
            <Field label="Subject name"><input value={subjectForm.name} onChange={(e) => setSubjectForm({ name: e.target.value })} required /></Field>
            <div className="actions">
              <button type="button" className="btn" onClick={() => setAddSubject(false)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>Add subject</button>
            </div>
          </form>
        </Modal>
      )}

      {canSchedule && addSlot && (
        <Modal title={editingSlotId ? 'Edit timetable slot' : 'Add a timetable slot'} onClose={() => { setAddSlot(false); setEditingSlotId(null); }}>
          <ErrorBox message={actionError} />
          <form onSubmit={(e) => {
            e.preventDefault();
            if (slotForm.endTime <= slotForm.startTime) { fail('End time must be after the start time.'); return; }
            const section = data.sections.find(s => s.id === slotForm.sectionId);
            if (!section) { fail('Select a section.'); return; }
            const grade = data.classes.find(c => c.id === section.class_id)?.grade ?? section.class_id;
            const division = section.division;
            const id = editingSlotId ?? 'tt_' + crypto.randomUUID();
            if (data.timetables.some(t => t.id !== id && t.section_id === section.id &&
                t.payload.dayOfWeek === slotForm.dayOfWeek && t.payload.periodNumber === Number(slotForm.periodNumber))) {
              fail('That section already has a slot for this day and period. Edit or remove it first.'); return;
            }
            run(() => api.saveTimetableSlot(ctx, {
              id, school_id: ctx.schoolId, session_id: ctx.sessionId, section_id: slotForm.sectionId,
              payload: {
                id, dayOfWeek: slotForm.dayOfWeek, periodNumber: parseInt(slotForm.periodNumber, 10) || 1,
                startTime: slotForm.startTime, endTime: slotForm.endTime, subject: slotForm.subject,
                teacherName: slotForm.teacherName, roomNumber: slotForm.roomNumber,
                classGrade: grade ?? '', division: division ?? '', schoolId: ctx.schoolId, sessionId: ctx.sessionId,
              },
            }, editingSlotId !== null), () => { setAddSlot(false); setEditingSlotId(null); });
          }}>
            <Field label="Section">
              <select value={slotForm.sectionId} disabled={!!editingSlotId} onChange={(e) => setSlotForm({ ...slotForm, sectionId: e.target.value })}>
                {data.sections.map((s) => <option key={s.id} value={s.id}>{sectionLabel.get(s.id) ?? s.id}</option>)}
              </select>
            </Field>
            <div className="grid-2">
              <Field label="Day">
                <select value={slotForm.dayOfWeek} onChange={(e) => setSlotForm({ ...slotForm, dayOfWeek: e.target.value })}>
                  {DAYS.map((d) => <option key={d}>{d}</option>)}
                </select>
              </Field>
              <Field label="Period number"><input type="number" min="1" max="12" value={slotForm.periodNumber} onChange={(e) => setSlotForm({ ...slotForm, periodNumber: e.target.value })} /></Field>
              <Field label="Start time"><input type="time" value={slotForm.startTime} onChange={(e) => setSlotForm({ ...slotForm, startTime: e.target.value })} required /></Field>
              <Field label="End time"><input type="time" value={slotForm.endTime} onChange={(e) => setSlotForm({ ...slotForm, endTime: e.target.value })} required /></Field>
              <Field label="Subject"><datalist id="slot-subjects">{data.subjects.map(s => <option key={s.id} value={s.name} />)}</datalist><input list="slot-subjects" value={slotForm.subject} onChange={(e) => setSlotForm({ ...slotForm, subject: e.target.value })} required /></Field>
              <Field label="Teacher name"><input value={slotForm.teacherName} onChange={(e) => setSlotForm({ ...slotForm, teacherName: e.target.value })} /></Field>
            </div>
            <Field label="Room (optional)"><input value={slotForm.roomNumber} onChange={(e) => setSlotForm({ ...slotForm, roomNumber: e.target.value })} /></Field>
            <div className="actions">
              <button type="button" className="btn" onClick={() => setAddSlot(false)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>{editingSlotId ? 'Save slot' : 'Add slot'}</button>
            </div>
          </form>
        </Modal>
      )}

      {renaming && (
        <Modal title={renaming.kind === 'class' ? `Rename class ${renaming.current}` : `Rename section ${renaming.current}`} onClose={() => setRenaming(null)}>
          <ErrorBox message={actionError} />
          <form onSubmit={(e) => {
            e.preventDefault();
            const r = renaming;
            run(async () => {
              const res = r.kind === 'class' ? await api.renameClass(r.id, r.value.trim(), r.reason.trim()) : await api.renameSection(r.id, r.value.trim(), r.reason.trim());
              const n = res.updated;
              setNotice(`Renamed. Updated ${n.students ?? 0} students, ${n.fee_records ?? 0} fee records, ${n.timetables ?? 0} timetable slots and ${n.teachers ?? 0} teachers.`);
            }, () => setRenaming(null));
          }}>
            <Field label={renaming.kind === 'class' ? 'New grade name' : 'New division'}>
              <input value={renaming.value} maxLength={renaming.kind === 'class' ? 20 : 3} required onChange={(e) => setRenaming({ ...renaming, value: e.target.value })} />
            </Field>
            <Field label="Reason (optional, kept in the history)"><input value={renaming.reason} maxLength={500} onChange={(e) => setRenaming({ ...renaming, reason: e.target.value })} /></Field>
            <p className="muted" style={{ fontSize: 12.5 }}>
              The name is also shown on every student, fee record, timetable slot and teacher assignment of this {renaming.kind}. They are updated together in one step, and only those records are touched. Payment amounts do not change.
            </p>
            <div className="actions">
              <button type="button" className="btn" onClick={() => setRenaming(null)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy || !renaming.value.trim() || renaming.value.trim() === renaming.current}>{busy ? 'Renaming…' : 'Rename'}</button>
            </div>
          </form>
        </Modal>
      )}

      {editSubject && (
        <Modal title="Rename subject" onClose={() => setEditSubject(null)}>
          <ErrorBox message={actionError} />
          <form onSubmit={(e) => { e.preventDefault(); const nm = editSubject.name.trim(); if (data.subjects.some((x) => x.id !== editSubject.id && x.name.toLowerCase() === nm.toLowerCase())) { fail(`Subject ${nm} already exists.`); return; } run(() => api.renameSubject(ctx, editSubject.id, nm), () => setEditSubject(null)); }}>
            <Field label="Subject name"><input value={editSubject.name} onChange={(e) => setEditSubject({ ...editSubject, name: e.target.value })} required /></Field>
            <div className="actions">
              <button type="button" className="btn" onClick={() => setEditSubject(null)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>Save</button>
            </div>
          </form>
        </Modal>
      )}

      {confirm && (
        <Modal title={confirm.title} onClose={() => setConfirm(null)}>
          <ErrorBox message={actionError} />
          <p>{confirm.body}</p>
          <div className="actions">
            <button className="btn" onClick={() => setConfirm(null)}>Cancel</button>
            <button className="btn danger" disabled={busy} onClick={() => { const a = confirm.action; run(a, () => setConfirm(null)); }}>{busy ? 'Removing…' : 'Remove'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
