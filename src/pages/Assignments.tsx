import { useAuth } from '../auth';
import * as api from '../api';
import { Card, Empty, ErrorBox, Spinner, useAsync } from '../components/ui';

export default function Assignments() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const { data, error, loading } = useAsync(() => api.listAssignments(ctx), [ctx.schoolId, ctx.sessionId]);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load assignments'} />;

  return (
    <div>
      <div className="toolbar">
        <div className="muted" style={{ fontSize: 13 }}>
          Homework assignments posted in the app. Posting and submission tracking happen in the teacher app.
        </div>
      </div>

      <Card title={`Assignments (${data.length})`}>
        {data.length === 0 ? <Empty>No assignments posted.</Empty> : (
          <table className="data">
            <thead><tr><th>Title</th><th>Subject</th><th>Class</th><th>Teacher</th><th>Assigned</th><th>Due</th></tr></thead>
            <tbody>
              {data.map((a) => (
                <tr key={a.id}>
                  <td>{a.payload.title ?? a.id}</td>
                  <td>{a.payload.subject ?? '-'}</td>
                  <td>{a.payload.classGrade ?? '-'}{a.payload.division ? ` ${a.payload.division}` : ''}</td>
                  <td>{a.payload.teacherName ?? '-'}</td>
                  <td>{a.payload.assignedDate ?? '-'}</td>
                  <td>{a.payload.dueDate ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
