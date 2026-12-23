import React, { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import TransportAllocations from '../components/TransportAllocations';
import TransportFleet from '../components/TransportFleet';
import RouteCrewDialog from '../components/RouteCrewDialog';
import type { TransportRoute } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Pager, Spinner, rupees } from '../components/ui';
import { ReasonDialog, RevisionHistory } from '../components/RecordTools';
import { usePaged } from '../lib/usePaged';

const PAGE = 25;
const blank = { routeNumber: '', routeName: '', vehicleNumber: '', driverName: '', driverPhone: '', totalCapacity: '40', assignedStudents: '0', stops: '', pickupStartTime: '', dropStartTime: '', monthlyFare: '' };

export default function Transport() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const list = usePaged<TransportRoute>((page, search) => api.listPage<TransportRoute>('transport_routes', ctx, {
    page, pageSize: PAGE, search, searchColumns: ['payload->>routeName', 'payload->>routeNumber', 'payload->>driverName', 'payload->>vehicleNumber'],
    order: { column: 'payload->>routeNumber' },
  }), [ctx.schoolId, ctx.sessionId], PAGE);
  const [editing, setEditing] = useState<TransportRoute | 'new' | null>(null);
  const [form, setForm] = useState(blank);
  const [reason, setReason] = useState('');
  const [allocationRoute, setAllocationRoute] = useState<TransportRoute | null>(null);
  const [crewRoute, setCrewRoute] = useState<TransportRoute | null>(null);
  const [removing, setRemoving] = useState<TransportRoute | null>(null);
  const [history, setHistory] = useState<TransportRoute | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  if (list.loading && !list.data) return <Spinner />;
  if (list.error && !list.data) return <ErrorBox message={list.error} />;

  function open(r: TransportRoute | 'new') {
    setEditing(r); setActionError(null); setReason('');
    setForm(r === 'new' ? blank : {
      routeNumber: r.payload.routeNumber ?? '', routeName: r.payload.routeName ?? '', vehicleNumber: r.payload.vehicleNumber ?? '',
      driverName: r.payload.driverName ?? '', driverPhone: r.payload.driverPhone ?? '', totalCapacity: String(r.payload.totalCapacity ?? 40),
      assignedStudents: String(r.payload.assignedStudents ?? 0), stops: (r.payload.stops ?? []).join('\n'),
      pickupStartTime: r.payload.pickupStartTime ?? '', dropStartTime: r.payload.dropStartTime ?? '',
      monthlyFare: r.payload.monthlyFare != null ? String(r.payload.monthlyFare / 100) : '',
    });
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true); setActionError(null);
    try {
      const cap = Math.floor(Number(form.totalCapacity)), used = Math.floor(Number(form.assignedStudents));
      if (!Number.isFinite(cap) || cap < 1) throw new Error('Capacity must be at least 1');
      if (!Number.isFinite(used) || used < 0 || used > cap) throw new Error('Assigned students must be between 0 and the capacity');
      const fare = form.monthlyFare.trim() ? Math.round(Number(form.monthlyFare) * 100) : 0;
      if (!Number.isFinite(fare) || fare < 0) throw new Error('The monthly fare cannot be negative');
      await api.saveCatalogRecord('transport_routes', editing === 'new' ? null : editing.id, {
        routeNumber: form.routeNumber.trim(), routeName: form.routeName.trim(), vehicleNumber: form.vehicleNumber.trim(),
        driverName: form.driverName.trim(), driverPhone: form.driverPhone.trim(), totalCapacity: cap, assignedStudents: used,
        stops: form.stops.split('\n').map((s) => s.trim()).filter(Boolean), pickupStartTime: form.pickupStartTime, dropStartTime: form.dropStartTime, monthlyFare: fare,
      }, reason.trim());
      setNotice(editing === 'new' ? 'Route added.' : 'Route updated.');
      setEditing(null); list.reload();
    } catch (err) { setActionError((err as Error).message); } finally { setBusy(false); }
  }

  async function confirmRemove(why: string) {
    if (!removing) return;
    setBusy(true); setActionError(null);
    try {
      await api.deleteCatalogRecord('transport_routes', removing.id, why);
      setNotice('Route removed. Its details are kept in the history.');
      setRemoving(null); list.reload();
    } catch (err) { setActionError((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <div>
      <div className="toolbar">
        <Field inline label="Search"><input value={list.input} onChange={(e) => list.setInput(e.target.value)} placeholder="Route, driver or vehicle" /></Field>
        <div className="spacer" />
        <button className="btn primary" onClick={() => open('new')}>Add route</button>
      </div>
      <p className="muted" style={{ fontSize: 13 }}>Manage routes, reserved seats and individual student allocations.</p>
      {notice && <p className="hint" role="status">{notice}</p>}
      {!editing && !removing && <ErrorBox message={actionError ?? list.error} />}

      <Card title={`Routes (${list.total})`}>
        {list.rows.length === 0 ? <Empty>No transport routes match.</Empty> : (
          <>
            <table className="data">
              <thead><tr><th>Route</th><th>Vehicle</th><th>Driver</th><th>Stops</th><th>Pickup</th><th style={{ textAlign: 'right' }}>Seats used</th><th style={{ textAlign: 'right' }}>Fare / month</th><th /></tr></thead>
              <tbody>
                {list.rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.payload.routeNumber ?? r.id} · {r.payload.routeName ?? ''}</td>
                    <td className="muted">{r.payload.vehicleNumber ?? '-'}</td>
                    <td><div>{r.payload.driverName ?? '-'}</div><div className="muted" style={{ fontSize: 12 }}>{r.payload.driverPhone ?? ''}</div></td>
                    <td className="muted">{(r.payload.stops ?? []).join(' → ') || '-'}</td>
                    <td>{r.payload.pickupStartTime ?? '-'}</td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.payload.assignedStudents ?? 0}/{r.payload.totalCapacity ?? '-'}</td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{r.payload.monthlyFare != null ? rupees(r.payload.monthlyFare) : '-'}</td>
                    <td className="right">
                      <button className="btn small" onClick={() => setCrewRoute(r)}>Crew</button>{' '}
                      <button className="btn small" onClick={() => setAllocationRoute(r)}>Students</button>{' '}
                      <button className="btn small" onClick={() => open(r)}>Edit</button>{' '}
                      <button className="btn small" onClick={() => setHistory(r)}>History</button>{' '}
                      <button className="btn small danger" onClick={() => { setActionError(null); setRemoving(r); }}>Remove</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager page={list.page} pageSize={PAGE} total={list.total} onPage={list.setPage} />
          </>
        )}
      </Card>

      <TransportFleet ctx={ctx} onChange={list.reload} />

      {crewRoute && <RouteCrewDialog key={crewRoute.id} route={crewRoute} ctx={ctx} onClose={() => setCrewRoute(null)} onChange={list.reload} />}
      {allocationRoute && <TransportAllocations key={allocationRoute.id} route={allocationRoute} ctx={ctx} onClose={() => setAllocationRoute(null)} onChange={list.reload} />}
      {editing && (
        <Modal title={editing === 'new' ? 'Add route' : `Edit route ${editing.payload.routeNumber ?? ''}`} onClose={() => setEditing(null)} wide>
          <form onSubmit={save}>
            <div className="grid-2">
              <Field label="Route number"><input required maxLength={20} value={form.routeNumber} onChange={(e) => setForm({ ...form, routeNumber: e.target.value })} /></Field>
              <Field label="Route name"><input required maxLength={80} value={form.routeName} onChange={(e) => setForm({ ...form, routeName: e.target.value })} /></Field>
              <Field label="Vehicle number"><input maxLength={20} value={form.vehicleNumber} onChange={(e) => setForm({ ...form, vehicleNumber: e.target.value })} /></Field>
              <Field label="Driver name"><input maxLength={80} value={form.driverName} onChange={(e) => setForm({ ...form, driverName: e.target.value })} /></Field>
              <Field label="Driver phone"><input maxLength={20} value={form.driverPhone} onChange={(e) => setForm({ ...form, driverPhone: e.target.value })} /></Field>
              <Field label="Seats (capacity)"><input type="number" min={1} max={200} required value={form.totalCapacity} onChange={(e) => setForm({ ...form, totalCapacity: e.target.value })} /></Field>
              <Field label="Seats in use"><input type="number" min={0} max={200} value={form.assignedStudents} onChange={(e) => setForm({ ...form, assignedStudents: e.target.value })} /></Field>
              <Field label="Monthly fare (₹)"><input type="number" min={0} step="0.01" value={form.monthlyFare} onChange={(e) => setForm({ ...form, monthlyFare: e.target.value })} /></Field>
              <Field label="Morning pickup starts"><input type="time" value={form.pickupStartTime} onChange={(e) => setForm({ ...form, pickupStartTime: e.target.value })} /></Field>
              <Field label="Afternoon drop starts"><input type="time" value={form.dropStartTime} onChange={(e) => setForm({ ...form, dropStartTime: e.target.value })} /></Field>
            </div>
            <Field label="Stops (one per line, in order)"><textarea rows={4} value={form.stops} onChange={(e) => setForm({ ...form, stops: e.target.value })} /></Field>
            {editing !== 'new' && <Field label="Reason for the change (optional)"><input maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
            {actionError && <ErrorBox message={actionError} />}
            <div className="actions">
              <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Modal>
      )}
      {removing && (
        <ReasonDialog title="Remove this route?" confirmLabel="Remove route" busy={busy} error={actionError}
          body={<p>Route {removing.payload.routeNumber} ({removing.payload.routeName}) disappears from the app. Not possible while students are assigned. Its details stay in the history.</p>}
          onConfirm={confirmRemove} onClose={() => setRemoving(null)} />
      )}
      {history && <RevisionHistory ctx={ctx} table="transport_routes" recordId={history.id} title={`Route ${history.payload.routeNumber ?? history.id}`} onClose={() => setHistory(null)} />}
    </div>
  );
}
