import { useAuth } from '../auth';
import * as api from '../api';
import { Card, Empty, ErrorBox, Spinner, useAsync } from '../components/ui';

export default function Activity() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const { data, error, loading } = useAsync(() => api.listAuditLogs(ctx), [ctx.schoolId, ctx.sessionId]);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load'} />;

  return (
    <Card
      title={`Recent activity (${data.length})`}
      hint="Changes recorded by the audit system. Inserts and edits on tracked tables are covered; deletes and payment events are not currently logged."
    >
      {data.length === 0 ? <Empty>No activity recorded yet.</Empty> : (
        <table className="data">
          <thead><tr><th>When</th><th>Action</th><th>Table</th><th>Record</th><th>Actor</th></tr></thead>
          <tbody>
            {data.map((a) => (
              <tr key={a.id}>
                <td>{new Date(a.created_at).toLocaleString('en-IN')}</td>
                <td>{a.action}</td>
                <td>{a.table_name}</td>
                <td style={{ maxWidth: 220, wordBreak: 'break-all' }}>{a.record_id}</td>
                <td style={{ maxWidth: 200, wordBreak: 'break-all' }}>{a.actor_id ?? '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
