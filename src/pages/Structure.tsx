import { useMemo, useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import { Card, Empty, ErrorBox, Field, Modal, Spinner, useAsync } from '../components/ui';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function Structure() {
  const { profile } = useAuth();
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

  const slug = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');

  return (
    <div>
      <div className="tabs">
        <button className={tab === 'classes' ? 'active' : ''} onClick={() => setTab('classes')}>Classes & sections</button>
        <button className={tab === 'subjects' ? 'active' : ''} onClick={() => setTab('subjects')}>Subjects</button>
        <button className={tab === 'timetable' ? 'active' : ''} onClick={() => setTab('timetable')}>Timetable</button>
      </div>
      <ErrorBox message={actionError} />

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
                            <button className="btn small danger" onClick={() => run(() => api.deleteSection(ctx, s.id), () => {})}>×</button>
                          </span>
                        ))}
                      </td>
                      <td className="right">
                        <button className="btn small danger" onClick={() => run(() => api.deleteClass(ctx, c.id), () => {})} disabled={secs.length > 0}>Remove</button>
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
                    <td className="right"><button className="btn small danger" onClick={() => run(() => api.deleteSubject(ctx, s.id), () => {})}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {tab === 'timetable' && (
        <Card title="Timetable slots" actions={<button className="btn small" onClick={() => { setSlotForm({ ...slotForm, sectionId: data.sections[0]?.id ?? '' }); setAddSlot(true); }} disabled={data.sections.length === 0}>Add slot</button>}>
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
                      <td className="right"><button className="btn small danger" onClick={() => run(() => api.deleteTimetableSlot(ctx, t.id), () => {})}>Remove</button></td>
                    </tr>
                  ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {addClass && (
        <Modal title="Add a class" onClose={() => setAddClass(false)}>
          <form onSubmit={(e) => { e.preventDefault(); run(() => api.saveClass(ctx, `class_${slug(classForm.grade)}`, classForm.grade.trim()), () => setAddClass(false)); }}>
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
          <form onSubmit={(e) => { e.preventDefault(); run(() => api.saveSection(ctx, `sec_${slug(sectionForm.classId)}_${slug(sectionForm.division)}`, sectionForm.classId, sectionForm.division.trim().toUpperCase()), () => setAddSection(false)); }}>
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
          <form onSubmit={(e) => { e.preventDefault(); run(() => api.saveSubject(ctx, `sub_${slug(subjectForm.name)}`, subjectForm.name.trim()), () => setAddSubject(false)); }}>
            <Field label="Subject name"><input value={subjectForm.name} onChange={(e) => setSubjectForm({ name: e.target.value })} required /></Field>
            <div className="actions">
              <button type="button" className="btn" onClick={() => setAddSubject(false)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>Add subject</button>
            </div>
          </form>
        </Modal>
      )}

      {addSlot && (
        <Modal title="Add a timetable slot" onClose={() => setAddSlot(false)}>
          <form onSubmit={(e) => {
            e.preventDefault();
            const label = sectionLabel.get(slotForm.sectionId) ?? '';
            const [grade, division] = label.split('-');
            const id = `tt_${slug(slotForm.sectionId)}_${slotForm.dayOfWeek.slice(0, 3).toLowerCase()}_${slotForm.periodNumber}`;
            run(() => api.saveTimetableSlot(ctx, {
              id, school_id: ctx.schoolId, session_id: ctx.sessionId, section_id: slotForm.sectionId,
              payload: {
                id, dayOfWeek: slotForm.dayOfWeek, periodNumber: parseInt(slotForm.periodNumber, 10) || 1,
                startTime: slotForm.startTime, endTime: slotForm.endTime, subject: slotForm.subject,
                teacherName: slotForm.teacherName, roomNumber: slotForm.roomNumber,
                classGrade: grade ?? '', division: division ?? '', schoolId: ctx.schoolId, sessionId: ctx.sessionId,
              },
            }), () => setAddSlot(false));
          }}>
            <Field label="Section">
              <select value={slotForm.sectionId} onChange={(e) => setSlotForm({ ...slotForm, sectionId: e.target.value })}>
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
              <Field label="Subject"><input value={slotForm.subject} onChange={(e) => setSlotForm({ ...slotForm, subject: e.target.value })} required /></Field>
              <Field label="Teacher name"><input value={slotForm.teacherName} onChange={(e) => setSlotForm({ ...slotForm, teacherName: e.target.value })} /></Field>
            </div>
            <Field label="Room (optional)"><input value={slotForm.roomNumber} onChange={(e) => setSlotForm({ ...slotForm, roomNumber: e.target.value })} /></Field>
            <div className="actions">
              <button type="button" className="btn" onClick={() => setAddSlot(false)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>Add slot</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
