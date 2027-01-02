import { openDocument } from '../lib/openDocument';
import { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import type { FileMeta } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Spinner, useAsync } from '../components/ui';

const PAGE = 25;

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
  const attached = useAsync(() => api.listAttachedFileIds(ctx), [ctx.schoolId, ctx.sessionId]);
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [removing, setRemoving] = useState<FileMeta | null>(null);

  if (files.loading || people.loading || attached.loading) return <Spinner />;
  if (files.error || !files.data) return <ErrorBox message={files.error ?? 'Failed to load documents'} />;

  const names = new Map((people.data ?? []).map((p) => [p.id, p.name]));
  const q = query.trim().toLowerCase();
  const rows = files.data
    .filter((f) => (!type || f.mime_type === type) && (!q || f.name.toLowerCase().includes(q)))
    .sort((a, b) => a.name.localeCompare(b.name));
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const cur = Math.min(page, pages - 1);
  const shown = rows.slice(cur * PAGE, (cur + 1) * PAGE);
  const isMine = (f: FileMeta) => f.owner_id === profile!.id;
  const isAttached = (f: FileMeta) => attached.data?.has(f.id) ?? false;

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const problem = api.validateDocumentFile(file, 'OTHER');
    if (problem) { setError(problem); return; }
    setBusy(true); setError(null); setNotice(null);
    try { await api.uploadDocument(ctx, profile!.id, file); setNotice(`${file.name} uploaded.`); files.reload(); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }
  async function download(f: FileMeta) {
    setError(null);
    try { await openDocument(f.object_path); }
    catch (err) { setError((err as Error).message); }
  }
  async function remove() {
    if (!removing) return;
    setBusy(true); setError(null);
    try { await api.deleteDocument(ctx, removing); setNotice(`${removing.name} deleted.`); setRemoving(null); files.reload(); attached.reload(); }
    catch (err) { setError((err as Error).message); }
    finally { setBusy(false); }
  }

  return (
    <div>
      <div className="toolbar">
        <Field inline label="Search"><input value={query} onChange={(e) => { setQuery(e.target.value); setPage(0); }} placeholder="File name" /></Field>
        <Field inline label="Type">
          <select value={type} onChange={(e) => { setType(e.target.value); setPage(0); }}>
            <option value="">All</option>
            {Object.entries(api.DOCUMENT_TYPES).map(([mime, label]) => <option key={mime} value={mime}>{label}</option>)}
          </select>
        </Field>
        <div className="spacer" />
        <Field inline label="Upload (PDF, JPEG, PNG, DOCX, up to 10 MB)">
          <input type="file" accept=".pdf,.jpg,.jpeg,.png,.docx" disabled={busy} onChange={upload} />
        </Field>
      </div>
      <p className="muted" style={{ fontSize: 13 }}>
        Private school storage. Downloads use a link that expires after one minute. You see your own files and, as an administrator, every file in this school.
      </p>
      {notice && <p className="hint" role="status">{notice}</p>}
      {!removing && <ErrorBox message={error} />}

      <Card title={`Documents (${rows.length})`}>
        {rows.length === 0 ? <Empty>No documents match.</Empty> : (
          <>
            <table className="data stack-mobile document-list">
              <thead><tr><th>Name</th><th>Type</th><th style={{ textAlign: 'right' }}>Size</th><th>Owner</th><th /></tr></thead>
              <tbody>
                {shown.map((f) => (
                  <tr key={f.id}>
                    <td data-label="File">{f.name}{isAttached(f) ? <span className="muted"> (admission document)</span> : null}</td>
                    <td data-label="Type" className="muted">{api.DOCUMENT_TYPES[f.mime_type] ?? f.mime_type}</td>
                    <td data-label="Size" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{fmtSize(f.size_bytes)}</td>
                    <td data-label="Owner">{names.get(f.owner_id) ?? f.owner_id}</td>
                    <td className="right sticky-action">
                      <button className="btn small" onClick={() => download(f)}>Open</button>{' '}
                      {isMine(f) && !isAttached(f) && <button className="btn small danger" onClick={() => { setRemoving(f); setError(null); }}>Delete</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {pages > 1 && (
              <div className="toolbar" style={{ marginTop: 8 }}>
                <button className="btn small" disabled={cur === 0} onClick={() => setPage(cur - 1)}>Previous</button>
                <span className="muted">Page {cur + 1} of {pages}</span>
                <button className="btn small" disabled={cur >= pages - 1} onClick={() => setPage(cur + 1)}>Next</button>
              </div>
            )}
          </>
        )}
      </Card>

      {removing && (
        <Modal title={`Delete ${removing.name}?`} onClose={() => setRemoving(null)}>
          <ErrorBox message={error} />
          <p>The stored file is removed permanently. Only files you uploaded that are not attached to a record can be deleted.</p>
          <div className="actions">
            <button className="btn" onClick={() => setRemoving(null)}>Cancel</button>
            <button className="btn danger" disabled={busy} onClick={remove}>{busy ? 'Deleting…' : 'Delete'}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
