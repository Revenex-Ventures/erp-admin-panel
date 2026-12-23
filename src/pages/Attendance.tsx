import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import * as api from '../api';
import type { Student } from '../types';
import { Empty, ErrorBox, Spinner, useAsync } from '../components/ui';
import { AttendanceLegend, MiniCalendar } from '../components/AttendanceMap';

// Only screens that exist are listed. Machine/RFID attendance and holiday
// registers need a hardware and policy decision first (docs/POLICY_DECISIONS.md).
const SUBTABS: { name: string; active?: boolean; to?: string }[] = [
  { name: 'Attendance', active: true },
  { name: 'Leave Management', to: '/approvals' },
  { name: 'School Calendar', to: '/calendar' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function todayInput(): string {
  const [year, month, day] = api.istTodayIso().split('-');
  return `${day}-${month}-${year}`;
}

function toIsoDate(input: string): string | null {
  const m = input.trim().match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  const year = Number(m[3]);
  if (day < 1 || day > 31 || month < 1 || month > 12) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) return null;
  return `${m[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

// Panel input is dd-mm-yyyy; the attendance table stores "dd MMM yyyy" (the Android app's format).
function toStorageDate(input: string): string | null {
  const m = input.trim().match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  if (!m) return null;
  const day = Number(m[1]);
  const month = Number(m[2]);
  if (day < 1 || day > 31 || month < 1 || month > 12) return null;
  return `${String(day).padStart(2, '0')} ${MONTHS[month - 1]} ${m[3]}`;
}

function Toggle({ checked, onChange, label, ariaLabel }: { checked: boolean; onChange: () => void; label?: string; ariaLabel?: string }) {
  return (
    <label className="tgl-wrap">
      <input type="checkbox" className="tgl-input" checked={checked} onChange={onChange} aria-label={label ? undefined : ariaLabel} />
      <span className="tgl" />
      {label && <span className="tgl-label">{label}</span>}
    </label>
  );
}

export default function Attendance() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };

  const setup = useAsync(
    () => Promise.all([api.listClasses(ctx), api.listSections(ctx), api.listStudents(ctx)]),
    [ctx.schoolId, ctx.sessionId],
  );

  const [classId, setClassId] = useState('');
  const [sectionId, setSectionId] = useState('');
  const [dateInput, setDateInput] = useState(todayInput());
  const [sort, setSort] = useState<'roll' | 'name'>('roll');
  // Edits belong to one section and date. Switching either shows the saved roll call.
  const [edit, setEdit] = useState<{ key: string; absent: Set<string> } | null>(null);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [classes, sections, students] = setup.data ?? [[], [], []];
  const classOptions = useMemo(() => [...classes].sort((a, b) => Number(a.grade) - Number(b.grade)), [classes]);
  const sectionOptions = useMemo(
    () => sections.filter((s) => !classId || s.class_id === classId),
    [sections, classId],
  );

  // Default the selection once setup data arrives.
  useEffect(() => {
    if (!setup.data) return;
    if (!classId && classOptions.length) setClassId(classOptions[0].id);
  }, [setup.data, classId, classOptions]);
  useEffect(() => {
    if (!setup.data) return;
    if (!sectionOptions.some((s) => s.id === sectionId)) setSectionId(sectionOptions[0]?.id ?? '');
  }, [setup.data, sectionId, sectionOptions]);

  const isoDate = toIsoDate(dateInput);
  const storageDate = isoDate ? toStorageDate(dateInput) : null;
  const isToday = isoDate !== null && isoDate === api.istTodayIso();
  const parsedInput = dateInput.trim().match(/^(\d{1,2})-(\d{1,2})-(\d{4})$/);
  const sectionHistory = useAsync(
    () => (sectionId ? api.listSectionAttendance(ctx, sectionId) : Promise.resolve([])),
    [ctx.schoolId, ctx.sessionId, sectionId],
  );
  const calMonth = parsedInput ? Number(parsedInput[2]) - 1 : new Date().getMonth();
  const calYear = parsedInput ? Number(parsedInput[3]) : new Date().getFullYear();
  const calPrefix = `${MONTHS[calMonth]} ${calYear}`;
  const markedDays = new Set(
    (sectionHistory.data ?? [])
      .filter((r) => r.attendance_date.endsWith(calPrefix))
      .map((r) => Number(r.attendance_date.split(' ')[0])),
  );
  const existing = useAsync(
    () => (sectionId && isoDate ? api.listAttendanceFor(ctx, sectionId, isoDate) : Promise.resolve([])),
    [ctx.schoolId, ctx.sessionId, sectionId, isoDate],
  );

  const editKey = `${sectionId}|${isoDate ?? ''}`;
  const savedAbsent = useMemo(
    () => new Set((existing.data ?? []).filter((r) => r.status !== 'PRESENT').map((r) => r.student_id)),
    [existing.data],
  );
  const absent = edit && edit.key === editKey ? edit.absent : savedAbsent;

  const roster: Student[] = useMemo(() => {
    const list = students.filter((s) => s.section_id === sectionId && (s.payload.status ?? 'ACTIVE') !== 'ARCHIVED');
    return [...list].sort((a, b) =>
      sort === 'roll'
        ? (a.payload.rollNumber ?? 0) - (b.payload.rollNumber ?? 0)
        : a.payload.name.localeCompare(b.payload.name),
    );
  }, [students, sectionId, sort]);

  // The RPC needs each student's current version for optimistic concurrency.
  const versions = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of existing.data ?? []) map.set(row.student_id, row.version ?? 0);
    return map;
  }, [existing.data]);

  const resetStatus = () => {
    setSaved(false);
    setSaveError(null);
  };
  const toggleOne = (id: string) => {
    const next = new Set(absent);
    if (next.has(id)) next.delete(id); else next.add(id);
    setEdit({ key: editKey, absent: next });
    resetStatus();
  };
  const toggleAll = () => {
    setEdit({ key: editKey, absent: absent.size === roster.length ? new Set() : new Set(roster.map((s) => s.id)) });
    resetStatus();
  };

  async function submit() {
    if (!isoDate || !isToday || !sectionId || !roster.length) return;
    setBusy(true);
    setSaveError(null);
    try {
      await api.saveAttendance(
        sectionId,
        isoDate,
        roster.map((student) => ({
          studentId: student.id,
          status: absent.has(student.id) ? 'ABSENT' as const : 'PRESENT' as const,
          expectedVersion: versions.get(student.id) ?? 0,
        })),
      );
      setSaved(true);
      setEdit(null);
      existing.reload();
      sectionHistory.reload();
    } catch (err) {
      setSaveError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const present = roster.length - absent.size;
  const selClass = classes.find((c) => c.id === classId);
  const selSection = sections.find((s) => s.id === sectionId);

  return (
    <div className="att">
      <div className="modhead">
        <div className="subtabs">
          {SUBTABS.map((t) => (
            t.to ? (
              <Link key={t.name} className="subtab" to={t.to}>{t.name}</Link>
            ) : t.active ? (
              <span key={t.name} className="subtab active">{t.name}</span>
            ) : (
              <span key={t.name} className="subtab soon" title="Included in scope - not built yet">{t.name}</span>
            )
          ))}
        </div>
        <div className="modhead-side">
          <Link className="ctx-link" to="/reports">Go To Attendance Report</Link>
          <Link className="ctx-link" to="/settings">Go To Settings</Link>
        </div>
      </div>

      <div className="att-body">
        <section className="card att-main">
          <header className="att-head">
            <h2 className="att-title">Mark daily attendance</h2>
            <p className="att-sub">Daily student attendance for a class and division. Turn a student's toggle on to mark them absent. Saves to the connected database in the same record format the Android app uses.</p>
          </header>

          {setup.loading ? (
            <Spinner />
          ) : setup.error || !setup.data ? (
            <ErrorBox message={setup.error ?? 'Failed to load classes and students'} />
          ) : (
            <>
              <div className="att-filters">
                <div className="att-field">
                  <span className="att-flabel">Date <span className="att-hint">(dd-mm-yyyy)</span></span>
                  <input
                    className="att-date"
                    aria-label="Date (dd-mm-yyyy)"
                    value={dateInput}
                    onChange={(e) => { setDateInput(e.target.value); resetStatus(); }}
                  />
                  {!storageDate && <span className="att-hint">Use dd-mm-yyyy</span>}
                  {storageDate && !isToday && <span className="att-hint">Today only ({api.istTodayIso()} in IST)</span>}
                </div>
                <div className="att-field">
                  <span className="att-flabel">Class</span>
                  <select aria-label="Class" value={classId} onChange={(e) => { setClassId(e.target.value); resetStatus(); }}>
                    {classOptions.map((c) => <option key={c.id} value={c.id}>{c.grade}</option>)}
                  </select>
                </div>
                <div className="att-field">
                  <span className="att-flabel">Division</span>
                  <select aria-label="Division" value={sectionId} onChange={(e) => { setSectionId(e.target.value); resetStatus(); }}>
                    {sectionOptions.map((s) => <option key={s.id} value={s.id}>{s.division}</option>)}
                  </select>
                </div>
                <div className="att-field">
                  <span className="att-flabel">Sort order</span>
                  <select aria-label="Sort order" value={sort} onChange={(e) => setSort(e.target.value as 'roll' | 'name')}>
                    <option value="roll">Roll No</option>
                    <option value="name">Name</option>
                  </select>
                </div>
              </div>

              <div className="att-context">
                Marking <strong>Class {selClass?.grade ?? '-'} - {selSection?.division ?? '-'}</strong> for{' '}
                <strong>{dateInput}</strong> &middot; {roster.length} students &middot; {api.ATTENDANCE_SLOT}
              </div>

              {existing.error && <ErrorBox message={`Could not load the saved roll call: ${existing.error}`} />}
              {sectionHistory.error && <ErrorBox message={`Could not load attendance history: ${sectionHistory.error}`} />}
              {existing.loading ? (
                <Spinner />
              ) : roster.length === 0 ? (
                <Empty>No active students in this division. Admit students from Admissions first.</Empty>
              ) : (
                <>
                  <div className="att-roster-head">
                    <span className="att-roster-title">Select absent students</span>
                    <Toggle checked={absent.size === roster.length && roster.length > 0} onChange={toggleAll} label="Select all" />
                  </div>
                  <table className="data att-table">
                    <thead>
                      <tr>
                        <th className="att-c-roll">Roll No.</th>
                        <th>Student</th>
                        <th className="att-c-gender">Gender</th>
                        <th className="att-c-status">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {roster.map((s) => (
                        <tr key={s.id} className={absent.has(s.id) ? 'is-absent' : ''}>
                          <td className="att-c-roll">{s.payload.rollNumber ?? '-'}</td>
                          <td>
                            <div className="att-student">
                              <Toggle checked={absent.has(s.id)} onChange={() => toggleOne(s.id)} ariaLabel={`Mark ${s.payload.name} absent`} />
                              <span className="att-name">{s.payload.name}</span>
                            </div>
                          </td>
                          <td className="att-c-gender">{s.payload.gender}</td>
                          <td className="att-c-status">
                            <span className={`att-status ${absent.has(s.id) ? 'absent' : 'present'}`}>
                              {absent.has(s.id) ? 'Absent' : 'Present'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <div className="att-foot">
                    <div className="att-summary">
                      <strong>{absent.size} absent</strong> &middot; {present} present of {roster.length}
                      {saved && <span className="att-saved"> &middot; Saved to the school records.</span>}
                      {saveError && <span className="att-saved att-error"> &middot; {saveError}</span>}
                    </div>
                    <button
                      className="btn primary att-submit"
                      disabled={busy || !storageDate || !isToday || !sectionId}
                      onClick={submit}
                    >
                      {busy ? 'Saving...' : 'Submit attendance'}
                    </button>
                  </div>
                </>
              )}
            </>
          )}
        </section>

        <aside className="att-rail">
          <section className="card">
            <h2 className="att-rail-title">Legend</h2>
            <AttendanceLegend />
          </section>
          <section className="card">
            <MiniCalendar
              year={calYear}
              month={calMonth}
              markedDays={markedDays}
              selectedDay={parsedInput ? Number(parsedInput[1]) : null}
            />
          </section>
        </aside>
      </div>
    </div>
  );
}
