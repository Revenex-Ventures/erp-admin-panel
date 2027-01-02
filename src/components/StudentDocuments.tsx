import { openDocument } from '../lib/openDocument';
import { useState } from 'react';
import { createPortal } from 'react-dom';
import * as api from '../api';
import type { Student } from '../types';
import { ErrorBox, Modal, Spinner, useAsync } from './ui';

export default function StudentDocuments({ ctx, student, onClose }: {
  ctx: api.Ctx; student: Student; onClose: () => void;
}) {
  const docs = useAsync(() => api.listEnrolledDocuments(ctx, student.id),
    [ctx.schoolId, ctx.sessionId, student.id]);
  const [error, setError] = useState<string | null>(null);
  const files = docs.data ?? [];
  async function openFile(path: string) {
    setError(null);
    try { await openDocument(path); }
    catch (e) { setError((e as Error).message); }
  }
  const identity = <p className="document-name">{student.payload.name} · Admission no. {student.payload.admissionNumber}</p>;
  const items = (print: boolean) => <ol>{files.map(d => {
    const path = d.file?.object_path;
    return <li key={d.id} className="document-name">
      <strong>{d.category.replaceAll('_', ' ')}</strong> · {d.file?.name ?? 'File unavailable'}{' '}
      {!print && path && <button className="btn small" onClick={() => openFile(path)}>Open</button>}
    </li>;
  })}</ol>;
  return <Modal title="Admission documents" onClose={onClose}>
    {identity}
    <ErrorBox message={error} />
    {docs.loading ? <Spinner /> : docs.error ? <ErrorBox message={docs.error} /> :
      !files.length ? <p>No admission documents linked to this student for this session.</p> : <>
        {items(false)}
        <button className="btn primary" onClick={() => window.print()}>Print / Save list as PDF</button>{' '}
        {createPortal(<section className="admission-print" aria-hidden="true">
          <h1>Admission documents</h1>{identity}{items(true)}
        </section>, document.body)}
      </>}
    <button className="btn" onClick={onClose}>Close</button>
  </Modal>;
}
