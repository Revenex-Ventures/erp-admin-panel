import { useAuth } from '../auth';
import * as api from '../api';
import { Card, Empty, ErrorBox, Spinner, useAsync } from '../components/ui';

function fmtSize(bytes: number) {
  if (bytes >= 1048576) return `${(bytes / 1048576).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export default function Documents() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const files = useAsync(() => api.listFileMetadata(ctx), [ctx.schoolId, ctx.sessionId]);
  const people = useAsync(() => api.listStaffProfiles(ctx), [ctx.schoolId, ctx.sessionId]);

  if (files.loading || people.loading) return <Spinner />;
  if (files.error || !files.data) return <ErrorBox message={files.error ?? 'Failed to load documents'} />;

  const names = new Map((people.data ?? []).map((p) => [p.id, p.name]));
  const rows = files.data.slice().sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div>
      <div className="toolbar">
        <div className="muted" style={{ fontSize: 13 }}>
          Files stored in school storage (10 MB limit per file). Uploads happen in the app; access is per-owner with grants.
        </div>
      </div>

      <Card title={`Documents (${rows.length})`}>
        {rows.length === 0 ? <Empty>No documents stored.</Empty> : (
          <table className="data">
            <thead><tr><th>Name</th><th>Type</th><th style={{ textAlign: 'right' }}>Size</th><th>Owner</th><th>Path</th></tr></thead>
            <tbody>
              {rows.map((f) => (
                <tr key={f.id}>
                  <td>{f.name}</td>
                  <td className="muted">{f.mime_type}</td>
                  <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtSize(f.size_bytes)}</td>
                  <td>{names.get(f.owner_id) ?? f.owner_id}</td>
                  <td className="muted" style={{ fontSize: 12 }}>{f.object_path}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
