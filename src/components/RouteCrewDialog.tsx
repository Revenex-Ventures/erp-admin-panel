import { useEffect, useRef, useState, type FormEvent } from 'react';
import * as api from '../api';
import type { TransportRoute } from '../types';
import { Empty, ErrorBox, Field, Modal, Spinner, useAsync } from './ui';

export default function RouteCrewDialog({ route, ctx, onClose, onChange }: {
  route: TransportRoute;
  ctx: api.Ctx;
  onClose: () => void;
  onChange: () => void;
}) {
  const data = useAsync(async () => {
    const [vehicles, staff, crew] = await Promise.all([
      api.listAllTransportVehicles(ctx),
      api.listAllTransportStaff(ctx),
      api.getRouteCrew(ctx, route.id),
    ]);
    return { vehicles, staff, crew };
  }, [ctx.schoolId, ctx.sessionId, route.id]);

  const [vehicleId, setVehicleId] = useState('');
  const [driverId, setDriverId] = useState('');
  const [attendantId, setAttendantId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const initialized = useRef(false);

  useEffect(() => {
    if (!data.data || initialized.current) return;
    initialized.current = true;
    setVehicleId(data.data.crew?.vehicle_id ?? '');
    setDriverId(data.data.crew?.driver_id ?? '');
    setAttendantId(data.data.crew?.attendant_id ?? '');
  }, [data.data]);

  const vehicles = data.data?.vehicles ?? [];
  const drivers = (data.data?.staff ?? []).filter((s) => s.payload.staffRole === 'DRIVER');
  const attendants = (data.data?.staff ?? []).filter((s) => s.payload.staffRole === 'ATTENDANT');
  const used = route.payload.assignedStudents ?? 0;
  const ready = reason.trim().length >= 3 && !busy;

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!ready) return;
    setBusy(true); setError(null);
    try {
      await api.setRouteCrew(route.id, vehicleId || null, driverId || null, attendantId || null, reason.trim());
      onChange();
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function release() {
    if (busy || reason.trim().length < 3) return;
    setBusy(true); setError(null);
    try {
      await api.setRouteCrew(route.id, null, null, null, reason.trim());
      onChange();
      onClose();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal title={`Crew · ${route.payload.routeNumber ?? ''} ${route.payload.routeName ?? ''}`} onClose={() => { if (!busy) onClose(); }} wide>
      <ErrorBox message={error ?? data.error} />
      {data.loading && !data.data ? <Spinner /> : (
        <form onSubmit={save}>
          <p className="muted" style={{ fontSize: 13 }}>
            Saving updates the vehicle, driver and attendant that parents see in the app for this route. The vehicle must have at least {used} seats.
          </p>
          <Field label="Vehicle">
            <select value={vehicleId} disabled={busy} onChange={(e) => setVehicleId(e.target.value)}>
              <option value="">No vehicle</option>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.payload.vehicleNumber} · {v.payload.seatingCapacity} seats{v.payload.status !== 'ACTIVE' ? ` (${v.payload.status})` : ''}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Driver">
            <select value={driverId} disabled={busy} onChange={(e) => setDriverId(e.target.value)}>
              <option value="">No driver</option>
              {drivers.map((s) => (
                <option key={s.id} value={s.id}>{s.payload.name}{s.payload.status !== 'ACTIVE' ? ` (${s.payload.status})` : ''}</option>
              ))}
            </select>
          </Field>
          <Field label="Attendant">
            <select value={attendantId} disabled={busy} onChange={(e) => setAttendantId(e.target.value)}>
              <option value="">No attendant</option>
              {attendants.map((s) => (
                <option key={s.id} value={s.id}>{s.payload.name}{s.payload.status !== 'ACTIVE' ? ` (${s.payload.status})` : ''}</option>
              ))}
            </select>
          </Field>
          {vehicles.length === 0 && <Empty>Add a vehicle in the fleet list first.</Empty>}
          <Field label="Reason for the change (kept in the history)">
            <input required minLength={3} maxLength={500} value={reason} disabled={busy} onChange={(e) => setReason(e.target.value)} />
          </Field>
          <div className="actions">
            <button type="button" className="btn" onClick={onClose} disabled={busy}>Cancel</button>
            {data.data?.crew && <button type="button" className="btn danger" onClick={release} disabled={!ready}>Release crew</button>}
            <button type="submit" className="btn primary" disabled={!ready}>{busy ? 'Saving…' : 'Save crew'}</button>
          </div>
        </form>
      )}
    </Modal>
  );
}
