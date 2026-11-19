import { useAuth } from '../auth';
import * as api from '../api';
import { Card, Empty, ErrorBox, Spinner, useAsync } from '../components/ui';

export default function ParentLinks() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const links = useAsync(() => api.listParentLinks(ctx), [ctx.schoolId, ctx.sessionId]);
  const parents = useAsync(() => api.listParentProfiles(ctx), [ctx.schoolId, ctx.sessionId]);
  const students = useAsync(() => api.listStudents(ctx), [ctx.schoolId, ctx.sessionId]);

  if (links.loading || parents.loading || students.loading) return <Spinner />;
  if (links.error || !links.data) return <ErrorBox message={links.error ?? 'Failed to load parent links'} />;

  const parentById = new Map((parents.data ?? []).map((p) => [p.id, p]));
  const studentById = new Map((students.data ?? []).map((s) => [s.id, s]));

  return (
    <div>
      <div className="toolbar">
        <div className="muted" style={{ fontSize: 13 }}>
          Which parent accounts see which students in the app. Linking happens in Accounts &amp; Access.
        </div>
      </div>

      <Card title={`Parent-student links (${links.data.length})`}>
        {links.data.length === 0 ? <Empty>No parent links configured.</Empty> : (
          <table className="data">
            <thead><tr><th>Parent</th><th>Parent email</th><th>Student</th><th>Class</th></tr></thead>
            <tbody>
              {links.data.map((l) => {
                const p = parentById.get(l.parent_id);
                const s = studentById.get(l.student_id);
                return (
                  <tr key={l.id}>
                    <td>{p?.name ?? l.parent_id}</td>
                    <td className="muted">{p?.email ?? '-'}</td>
                    <td>{s?.payload.name ?? l.student_id}</td>
                    <td>{s?.payload.classGrade ?? '-'}{s?.payload.division ? ` ${s.payload.division}` : ''}</td>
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
