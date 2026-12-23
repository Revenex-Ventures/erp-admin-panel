import { useState, type FormEvent } from 'react';
import * as api from '../api';
import type { Student, TransportRoute } from '../types';
import { Empty, ErrorBox, Field, Modal, Pager, Spinner, useAsync } from './ui';
import { usePaged } from '../lib/usePaged';

export default function TransportAllocations({ route, ctx, onClose, onChange }: {
  route: TransportRoute;
  ctx: api.Ctx;
  onClose: () => void;
  onChange: () => void;
}) {
  const [page, setPage] = useState(0);
  const [student, setStudent] = useState('');
  const [moving, setMoving] = useState(false);
  const [destination, setDestination] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const allocated = useAsync(async () => {
    const result = await api.listTransportAllocations(ctx, route.id, page);
    const records = await api.listStudentsByIds(ctx, result.rows.map(row => row.student_id));
    return { ...result, students: new Map(records.map(row => [row.id, row.payload.name])) };
  }, [route.id, page]);
  const candidates = usePaged<Student>((p, search) => api.listPage<Student>('students', ctx, {
    page: p, pageSize: 25, search, searchColumns: ['payload->>name', 'payload->>admissionNumber'],
    order: { column: 'payload->>name' },
  }), [ctx.schoolId, ctx.sessionId]);
  const routes = usePaged<TransportRoute>((p, search) => moving ? api.listPage<TransportRoute>('transport_routes', ctx, {
    page: p, pageSize: 25, search, searchColumns: ['payload->>routeName', 'payload->>routeNumber'],
    order: { column: 'payload->>routeNumber' },
  }) : Promise.resolve({ rows: [], total: 0 }), [ctx.schoolId, ctx.sessionId, moving]);
  const [studentLabel, setStudentLabel] = useState('');

  function choose(id: string, label: string, existing: boolean) {
    setStudent(id);
    setStudentLabel(label);
    setMoving(existing);
    setDestination(existing ? '' : route.id);
    setReason('');
    setError(null);
    setStatus(null);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!student || busy || reason.trim().length < 3) return;
    setBusy(true);
    setError(null);
    try {
      await api.assignStudentTransport(student, destination || null, moving ? route.id : null, reason.trim());
      setStudent('');
      setMoving(false);
      setStatus('Transport allocation saved.');
      if (page > 0 && allocated.data?.rows.length === 1) setPage(page - 1);
      else allocated.reload();
      onChange();
    } catch (exception) {
      setError(exception instanceof Error ? exception.message : 'Transport allocation could not be saved.');
      allocated.reload();
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Student allocations · ${route.payload.routeName ?? route.id}`} onClose={() => { if (!busy) onClose(); }} wide>
      <ErrorBox message={error ?? allocated.error ?? candidates.error ?? routes.error} />
      {status && <p role="status">{status}</p>}
      <h4>Assigned students</h4>
      {allocated.loading ? <Spinner /> : allocated.data?.rows.length ? (
        <ul>{allocated.data.rows.map(row => {
          const name = allocated.data?.students.get(row.student_id) ?? row.student_id;
          return <li key={row.student_id}>{name} <button className="btn small" disabled={busy}
            onClick={() => choose(row.student_id, name, true)}>Move or remove</button></li>;
        })}</ul>
      ) : <Empty>No individual students are linked to this route.</Empty>}
      {!!allocated.data?.total && <Pager page={page} pageSize={25} total={allocated.data.total} onPage={setPage} />}
      <h4>Add a student</h4>
      <Field label="Find student">
        <input value={candidates.input} onChange={event => candidates.setInput(event.target.value)} placeholder="Name or admission number" />
      </Field>
      {candidates.loading ? <Spinner /> : candidates.rows.length ? (
        <ul>{candidates.rows.map(row => (
          <li key={row.id}>{row.payload.name} <button className="btn small" disabled={busy}
            onClick={() => choose(row.id, row.payload.name, false)}>Select</button></li>
        ))}</ul>
      ) : <Empty>No students match.</Empty>}
      {!!candidates.total && <Pager page={candidates.page} pageSize={25} total={candidates.total} onPage={candidates.setPage} />}
      {student && (
        <form onSubmit={save}>
          <h4>{studentLabel}</h4>
          {moving && (
            <>
              <Field label="Find destination route"><input value={routes.input} onChange={event => routes.setInput(event.target.value)} /></Field>
              <Field label="New route">
                <select value={destination} disabled={busy} onChange={event => setDestination(event.target.value)}>
                  <option value="">Remove from transport</option>
                  {routes.rows.filter(row => row.id !== route.id).map(row => (
                    <option key={row.id} value={row.id}>{row.payload.routeNumber} · {row.payload.routeName}</option>
                  ))}
                </select>
              </Field>
              {!!routes.total && <Pager page={routes.page} pageSize={25} total={routes.total} onPage={routes.setPage} />}
            </>
          )}
          <Field label="Reason for change">
            <input required minLength={3} maxLength={500} value={reason} disabled={busy}
              onChange={event => setReason(event.target.value)} />
          </Field>
          <button className="btn primary" disabled={busy || reason.trim().length < 3}>
            {busy ? 'Saving…' : destination ? 'Save allocation' : 'Remove allocation'}
          </button>
        </form>
      )}
    </Modal>
  );
}
