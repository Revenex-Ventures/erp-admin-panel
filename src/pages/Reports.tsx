import { useMemo, useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import { Card, Empty, ErrorBox, Field, Pill, Spinner, Stat, rupees, useAsync } from '../components/ui';

export default function Reports() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const { data, error, loading } = useAsync(async () => {
    const [attendance, marks, fees, students, sections, classes, exams, assignments] = await Promise.all([
      api.listAttendance(ctx), api.listMarks(ctx), api.listFeeRecords(ctx), api.listStudents(ctx),
      api.listSections(ctx), api.listClasses(ctx), api.listExams(ctx), api.listAssignments(ctx),
    ]);
    return { attendance, marks, fees, students, sections, classes, exams, assignments };
  }, [ctx.schoolId, ctx.sessionId]);

  const [tab, setTab] = useState<'attendance' | 'academics' | 'fees'>('attendance');
  const [sectionId, setSectionId] = useState('');
  const [studentId, setStudentId] = useState('');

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

  // Attendance summary per section
  const attendanceBySection = new Map<string, { present: number; total: number }>();
  for (const a of data.attendance) {
    const cur = attendanceBySection.get(a.section_id) ?? { present: 0, total: 0 };
    cur.total += 1;
    if (a.status === 'PRESENT' || a.status === 'LATE') cur.present += 1;
    attendanceBySection.set(a.section_id, cur);
  }

  // Report card view for one student (read-only: publishing marks stays with teachers)
  const studentMarks = data.marks.filter((m) => !studentId || m.student_id === studentId);
  const byTerm = new Map<string, typeof studentMarks>();
  for (const m of studentMarks) {
    const list = byTerm.get(m.term) ?? [];
    list.push(m);
    byTerm.set(m.term, list);
  }

  // Fee collection per class
  const feesByClass = new Map<string, { billed: number; collected: number }>();
  for (const f of data.fees) {
    const key = `${f.payload.classGrade}-${f.payload.division}`;
    const cur = feesByClass.get(key) ?? { billed: 0, collected: 0 };
    cur.billed += f.payload.totalFee ?? 0;
    cur.collected += f.payload.paidAmount ?? 0;
    feesByClass.set(key, cur);
  }

  return (
    <div>
      <div className="tabs">
        <button className={tab === 'attendance' ? 'active' : ''} onClick={() => setTab('attendance')}>Attendance</button>
        <button className={tab === 'academics' ? 'active' : ''} onClick={() => setTab('academics')}>Academics</button>
        <button className={tab === 'fees' ? 'active' : ''} onClick={() => setTab('fees')}>Fee collection</button>
      </div>

      {tab === 'attendance' && (
        <Card title="Attendance by section" hint="All recorded attendance for this session, grouped by section.">
          {attendanceBySection.size === 0 ? <Empty>No attendance recorded yet.</Empty> : (
            <table className="data">
              <thead><tr><th>Section</th><th>Records</th><th>Present / late</th><th>Rate</th></tr></thead>
              <tbody>
                {[...attendanceBySection.entries()].sort().map(([sid, v]) => (
                  <tr key={sid}>
                    <td>{sectionLabel.get(sid) ?? sid}</td>
                    <td>{v.total}</td>
                    <td>{v.present}</td>
                    <td>{v.total ? Math.round((v.present / v.total) * 100) : 0}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}

      {tab === 'academics' && (
        <>
          <div className="stat-grid">
            <Stat k="Exams scheduled" v={data.exams.length} />
            <Stat k="Assignments given" v={data.assignments.length} />
            <Stat k="Marks entries" v={data.marks.length} s={`${data.marks.filter((m) => m.published).length} published`} />
          </div>
          <Card title="View a report card" hint="Read-only view of recorded marks. Entering or publishing marks stays with teachers in the school app.">
            <div className="toolbar">
              <Field inline label="Section">
                <select value={sectionId} onChange={(e) => { setSectionId(e.target.value); setStudentId(''); }}>
                  <option value="">All sections</option>
                  {data.sections.map((s) => <option key={s.id} value={s.id}>{sectionLabel.get(s.id) ?? s.id}</option>)}
                </select>
              </Field>
              <Field inline label="Student">
                <select value={studentId} onChange={(e) => setStudentId(e.target.value)}>
                  <option value="">Choose…</option>
                  {data.students.filter((s) => !sectionId || s.section_id === sectionId).map((s) => (
                    <option key={s.id} value={s.id}>{s.payload.name} ({s.payload.classGrade}-{s.payload.division})</option>
                  ))}
                </select>
              </Field>
            </div>
            {!studentId ? <Empty>Choose a student to view their recorded marks.</Empty> : (
              byTerm.size === 0 ? <Empty>No marks recorded for this student yet.</Empty> : (
                [...byTerm.entries()].map(([term, rows]) => (
                  <div key={term} style={{ marginBottom: 14 }}>
                    <h2 style={{ fontSize: 14, margin: '8px 0' }}>{term}</h2>
                    <table className="data">
                      <thead><tr><th>Subject</th><th>Marks</th><th>Out of</th><th>Status</th></tr></thead>
                      <tbody>
                        {rows.map((m) => (
                          <tr key={m.id}>
                            <td>{m.subject}</td>
                            <td>{m.obtained}</td>
                            <td>{m.maximum}</td>
                            <td><Pill tone={m.published ? 'ok' : 'warn'}>{m.published ? 'Published' : 'Draft'}</Pill></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))
              )
            )}
          </Card>
        </>
      )}

      {tab === 'fees' && (
        <Card title="Collection by class" hint="Billed vs collected across all fee records this session.">
          {feesByClass.size === 0 ? <Empty>No fee records yet.</Empty> : (
            <table className="data">
              <thead><tr><th>Class</th><th>Billed</th><th>Collected</th><th>Outstanding</th><th>Collected %</th></tr></thead>
              <tbody>
                {[...feesByClass.entries()].sort().map(([cls, v]) => (
                  <tr key={cls}>
                    <td>{cls}</td>
                    <td>{rupees(v.billed)}</td>
                    <td>{rupees(v.collected)}</td>
                    <td>{rupees(Math.max(0, v.billed - v.collected))}</td>
                    <td>{v.billed ? Math.round((v.collected / v.billed) * 100) : 0}%</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}
    </div>
  );
}
