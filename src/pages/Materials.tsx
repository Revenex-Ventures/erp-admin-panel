import { useAuth } from '../auth';
import * as api from '../api';
import { Card, Empty, ErrorBox, Spinner, useAsync } from '../components/ui';

export default function Materials() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const { data, error, loading } = useAsync(() => api.listStudyMaterials(ctx), [ctx.schoolId, ctx.sessionId]);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load study materials'} />;

  return (
    <div>
      <div className="toolbar">
        <div className="muted" style={{ fontSize: 13 }}>
          Study material uploaded for classes. Uploads happen in the teacher app.
        </div>
      </div>

      <Card title={`Study materials (${data.length})`}>
        {data.length === 0 ? <Empty>No study materials uploaded.</Empty> : (
          <table className="data">
            <thead><tr><th>Title</th><th>Subject</th><th>Chapter</th><th>Class</th><th>Teacher</th><th>Uploaded</th><th>File</th></tr></thead>
            <tbody>
              {data.map((m) => (
                <tr key={m.id}>
                  <td>{m.payload.title ?? m.id}</td>
                  <td>{m.payload.subject ?? '-'}</td>
                  <td>{m.payload.chapter ?? '-'}</td>
                  <td>{m.payload.classGrade ?? '-'}</td>
                  <td>{m.payload.teacherName ?? '-'}</td>
                  <td>{m.payload.uploadDate ?? '-'}</td>
                  <td className="muted">{m.payload.fileType ?? '-'}{m.payload.fileSize ? ` · ${m.payload.fileSize}` : ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
