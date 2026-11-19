import { useAuth } from '../auth';
import * as api from '../api';
import { Card, Empty, ErrorBox, Spinner, useAsync } from '../components/ui';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export default function Timetable() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const { data, error, loading } = useAsync(() => api.listTimetables(ctx), [ctx.schoolId, ctx.sessionId]);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load timetable'} />;

  const slots = data.map((t) => t.payload);
  const days = DAYS.filter((d) => slots.some((s) => s.dayOfWeek === d));
  const periods = Array.from(new Set(slots.map((s) => s.periodNumber ?? 0))).sort((a, b) => a - b);
  const at = (day: string, period: number) => slots.find((s) => s.dayOfWeek === day && s.periodNumber === period);
  const klass = slots[0]?.classGrade ? `${slots[0].classGrade}${slots[0].division ? ` ${slots[0].division}` : ''}` : null;

  return (
    <div>
      <div className="toolbar">
        <div className="muted" style={{ fontSize: 13 }}>
          Weekly class timetable{klass ? `, Class ${klass}` : ''}. Timetable editing happens in the teacher app.
        </div>
      </div>

      <Card title={`Week view (${slots.length} periods)`}>
        {slots.length === 0 ? <Empty>No timetable slots defined.</Empty> : (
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
                          {s ? <><div>{s.subject}</div><div className="muted" style={{ fontSize: 12 }}>{s.roomNumber}</div></> : '-'}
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
    </div>
  );
}
