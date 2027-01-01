
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import * as api from '../api';
import { Card, Empty, ErrorBox, Spinner, useAsync } from '../components/ui';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function Timetable() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const { data, error, loading } = useAsync(async () => {
    const [classes, sections, timetables] = await Promise.all([
      api.listClasses(ctx), api.listSections(ctx), api.listTimetables(ctx),
    ]);
    return { classes, sections, timetables };
  }, [ctx.schoolId, ctx.sessionId]);
  const [selected, setSelected] = useState('');

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load timetable'} />;

  const classGrade = new Map(data.classes.map((c) => [c.id, c.grade]));
  const sectionLabel = new Map(data.sections.map((s) => [s.id, `${classGrade.get(s.class_id) ?? s.class_id}-${s.division}`]));
  const activeId = data.sections.some((s) => s.id === selected) ? selected : (data.sections[0]?.id ?? '');
  const active = data.sections.find((s) => s.id === activeId);
  const slots = data.timetables.filter((t) => t.section_id === activeId).map((t) => t.payload);
  const days = DAYS.filter((d) => slots.some((s) => s.dayOfWeek === d));
  const periods = Array.from(new Set(slots.map((s) => s.periodNumber ?? 0))).sort((a, b) => a - b);
  const at = (day: string, period: number) => slots.find((s) => s.dayOfWeek === day && s.periodNumber === period);
  const klass = active ? sectionLabel.get(active.id) : null;

  return (
    <div>
      <div className="toolbar">
        <div className="muted" style={{ fontSize: 13 }}>
          Weekly class timetable. Choose a class to view its periods. {profile?.role === 'ADMIN' && 'Edit periods in Class Setup.'}
        </div>
        <div className="spacer" />
        {profile?.role === 'ADMIN' && <Link className="btn small" to="/structure">Edit timetable</Link>}
      </div>

      {data.sections.length === 0 ? (
        <Card title="Week view"><Empty>Add a class and section in Class Setup first.</Empty></Card>
      ) : (
        <>
          <div className="toolbar">
            <label htmlFor="timetable-class" style={{ fontSize: 13, fontWeight: 600 }}>Class</label>
            <select id="timetable-class" value={activeId} onChange={(e) => setSelected(e.target.value)}>
              {data.sections.map((s) => <option key={s.id} value={s.id}>{sectionLabel.get(s.id)}</option>)}
            </select>
          </div>
          <h2 style={{ fontSize: 18, margin: '4px 0 12px' }}>Class {klass}</h2>

          <Card title={`Week view (${slots.length} periods)`}>
            {slots.length === 0 ? <Empty>No timetable slots defined for this class.</Empty> : (
          <table className="data">
            <thead>
              <tr><th>Period</th><th>Time</th>{days.map((d) => <th key={d}>{d}</th>)}</tr>
            </thead>
            <tbody>
              {periods.map((p) => {
                const any = slots.find((s) => s.periodNumber === p);
                return (
                  <tr key={p}>
                    <td>{p}</td>
                    <td className="muted">{any ? `${any.startTime}-${any.endTime}` : '-'}</td>
                    {days.map((d) => {
                      const s = at(d, p);
                      return (
                        <td key={d}>
                          {s ? <><div>{s.subject}</div><div className="muted" style={{ fontSize: 12 }}>{s.teacherName || s.roomNumber}</div></> : '-'}
                        </td>
                      );
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
          </Card>
        </>
      )}
    </div>
  );
}
