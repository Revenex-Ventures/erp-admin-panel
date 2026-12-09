import { useMemo, useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import { Card, Empty, ErrorBox, Field, Pill, Spinner, Stat, rupees, useAsync } from '../components/ui';
import { downloadCsv } from '../lib/csv';

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Attendance stores the Android display date, e.g. "05 Nov 2026"; convert to ISO for range checks.
function labelToIso(label: string): string {
  const m = label.match(/^(\d{1,2}) (\w{3}) (\d{4})$/);
  if (!m || !MON.includes(m[2])) return '';
  return `${m[3]}-${String(MON.indexOf(m[2]) + 1).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
}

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
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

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
  const rangeError = from && to && to < from ? 'The end date is before the start date.' : null;
  const inRange = (label: string) => { const iso = labelToIso(label); if (!iso) return !from && !to; return (!from || iso >= from) && (!to || iso <= to); };
  for (const a of data.attendance.filter((r) => !rangeError && inRange(r.attendance_date))) {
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
        <Card title="Attendance by section" hint="Recorded attendance for this session, grouped by section. Choose dates to limit the range."
          actions={<button className="btn small" disabled={attendanceBySection.size === 0} onClick={() => downloadCsv('attendance-by-section.csv', ['Section', 'Records', 'Present or late', 'Rate %'], [...attendanceBySection.entries()].sort().map(([sid, v]) => [sectionLabel.get(sid) ?? sid, v.total, v.present, v.total ? Math.round((v.present / v.total) * 100) : 0]))}>Export CSV</button>}>
          <div className="toolbar">
            <Field inline label="From"><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
            <Field inline label="To"><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
            {(from || to) && <button className="btn small" onClick={() => { setFrom(''); setTo(''); }}>Clear dates</button>}
          </div>
          <ErrorBox message={rangeError} />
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
            {studentId && byTerm.size > 0 && <div style={{ marginBottom: 8 }}><button className="btn small" onClick={() => downloadCsv('report-card.csv', ['Term', 'Subject', 'Marks', 'Out of', 'Status'], studentMarks.map((m) => [m.term, m.subject, m.obtained, m.maximum, m.published ? 'Published' : 'Draft']))}>Export CSV</button></div>}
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
        <Card title="Collection by class" hint="Billed vs collected across all fee records this session."
          actions={<button className="btn small" disabled={feesByClass.size === 0} onClick={() => downloadCsv('fee-collection-by-class.csv', ['Class', 'Billed (INR)', 'Collected (INR)', 'Outstanding (INR)', 'Collected %'], [...feesByClass.entries()].sort().map(([cls, v]) => [cls, (v.billed / 100).toFixed(2), (v.collected / 100).toFixed(2), (Math.max(0, v.billed - v.collected) / 100).toFixed(2), v.billed ? Math.round((v.collected / v.billed) * 100) : 0]))}>Export CSV</button>}>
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
