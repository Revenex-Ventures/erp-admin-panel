import { useState, type FormEvent } from 'react';
import * as api from '../api';
import type { TransportStaff, TransportStaffPayload, TransportVehicle, TransportVehiclePayload } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Pager, Pill, Spinner, statusTone } from './ui';
import { ReasonDialog, RevisionHistory } from './RecordTools';
import { usePaged } from '../lib/usePaged';

const PAGE = 25;
const blankVehicle = {
  vehicleNumber: '', registrationNumber: '', makeModel: '', seatingCapacity: '40',
  insuranceExpiry: '', fitnessExpiry: '', status: 'ACTIVE', notes: '',
};
const blankStaff = {
  name: '', staffRole: 'DRIVER', phone: '', licenseNumber: '', licenseExpiry: '', status: 'ACTIVE', notes: '',
};

export default function TransportFleet({ ctx, onChange }: { ctx: api.Ctx; onChange: () => void }) {
  const vehicles = usePaged<TransportVehicle>((page, search) => api.listTransportVehicles(ctx, page, search), [ctx.schoolId, ctx.sessionId], PAGE);
  const staff = usePaged<TransportStaff>((page, search) => api.listTransportStaffPage(ctx, page, search), [ctx.schoolId, ctx.sessionId], PAGE);

  const [vehicleEdit, setVehicleEdit] = useState<TransportVehicle | 'new' | null>(null);
  const [vehicleForm, setVehicleForm] = useState(blankVehicle);
  const [vehicleReason, setVehicleReason] = useState('');
  const [vehicleRemoving, setVehicleRemoving] = useState<TransportVehicle | null>(null);
  const [vehicleHistory, setVehicleHistory] = useState<TransportVehicle | null>(null);

  const [staffEdit, setStaffEdit] = useState<TransportStaff | 'new' | null>(null);
  const [staffForm, setStaffForm] = useState(blankStaff);
  const [staffReason, setStaffReason] = useState('');
  const [staffRemoving, setStaffRemoving] = useState<TransportStaff | null>(null);
  const [staffHistory, setStaffHistory] = useState<TransportStaff | null>(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  function openVehicle(r: TransportVehicle | 'new') {
    setVehicleEdit(r); setVehicleReason(''); setError(null);
    setVehicleForm(r === 'new' ? blankVehicle : {
      vehicleNumber: r.payload.vehicleNumber ?? '', registrationNumber: r.payload.registrationNumber ?? '',
      makeModel: r.payload.makeModel ?? '', seatingCapacity: String(r.payload.seatingCapacity ?? 40),
      insuranceExpiry: r.payload.insuranceExpiry ?? '', fitnessExpiry: r.payload.fitnessExpiry ?? '',
      status: r.payload.status ?? 'ACTIVE', notes: r.payload.notes ?? '',
    });
  }

  async function saveVehicle(e: FormEvent) {
    e.preventDefault();
    if (!vehicleEdit) return;
    const cap = Math.floor(Number(vehicleForm.seatingCapacity));
    if (!Number.isFinite(cap) || cap < 1 || cap > 200) { setError('Seats must be a whole number between 1 and 200'); return; }
    setBusy(true); setError(null);
    try {
      const payload: TransportVehiclePayload = {
        vehicleNumber: vehicleForm.vehicleNumber.trim(), registrationNumber: vehicleForm.registrationNumber.trim(),
        makeModel: vehicleForm.makeModel.trim(), seatingCapacity: cap,
        insuranceExpiry: vehicleForm.insuranceExpiry || null, fitnessExpiry: vehicleForm.fitnessExpiry || null,
        status: vehicleForm.status as TransportVehiclePayload['status'], notes: vehicleForm.notes.trim(),
      };
      await api.saveTransportVehicle(vehicleEdit === 'new' ? null : vehicleEdit.id, payload, vehicleReason.trim());
      setNotice(vehicleEdit === 'new' ? 'Vehicle added.' : 'Vehicle updated.');
      setVehicleEdit(null); vehicles.reload(); onChange();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  async function removeVehicle(why: string) {
    if (!vehicleRemoving) return;
    setBusy(true); setError(null);
    try {
      await api.deleteTransportVehicle(vehicleRemoving.id, why);
      setNotice('Vehicle removed. Its details are kept in the history.');
      setVehicleRemoving(null); vehicles.reload(); onChange();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  function openStaff(r: TransportStaff | 'new') {
    setStaffEdit(r); setStaffReason(''); setError(null);
    setStaffForm(r === 'new' ? blankStaff : {
      name: r.payload.name ?? '', staffRole: r.payload.staffRole ?? 'DRIVER', phone: r.payload.phone ?? '',
      licenseNumber: r.payload.licenseNumber ?? '', licenseExpiry: r.payload.licenseExpiry ?? '',
      status: r.payload.status ?? 'ACTIVE', notes: r.payload.notes ?? '',
    });
  }

  async function saveStaff(e: FormEvent) {
    e.preventDefault();
    if (!staffEdit) return;
    setBusy(true); setError(null);
    try {
      const payload: TransportStaffPayload = {
        name: staffForm.name.trim(), staffRole: staffForm.staffRole as TransportStaffPayload['staffRole'],
        phone: staffForm.phone.trim(), licenseNumber: staffForm.licenseNumber.trim(),
        licenseExpiry: staffForm.licenseExpiry || null, status: staffForm.status as TransportStaffPayload['status'],
        notes: staffForm.notes.trim(),
      };
      await api.saveTransportStaff(staffEdit === 'new' ? null : staffEdit.id, payload, staffReason.trim());
      setNotice(staffEdit === 'new' ? 'Driver or attendant added.' : 'Driver or attendant updated.');
      setStaffEdit(null); staff.reload(); onChange();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  async function removeStaff(why: string) {
    if (!staffRemoving) return;
    setBusy(true); setError(null);
    try {
      await api.deleteTransportStaff(staffRemoving.id, why);
      setNotice('Driver or attendant removed. Their details are kept in the history.');
      setStaffRemoving(null); staff.reload(); onChange();
    } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <div>
      {notice && <p className="hint" role="status">{notice}</p>}
      {!vehicleEdit && !staffEdit && !vehicleRemoving && !staffRemoving && <ErrorBox message={error} />}

      <Card title={`Vehicles (${vehicles.total})`} hint="Registration, capacity and document dates. Assign a vehicle to a route from the routes table."
        actions={<button className="btn primary" onClick={() => openVehicle('new')}>Add vehicle</button>}>
        {vehicles.loading && !vehicles.data ? <Spinner /> : vehicles.rows.length === 0 ? <Empty>No vehicles recorded yet.</Empty> : (
          <>
            <table className="data">
              <thead><tr><th>Vehicle</th><th>Model</th><th style={{ textAlign: 'right' }}>Seats</th><th>Insurance</th><th>Fitness</th><th>Status</th><th /></tr></thead>
              <tbody>
                {vehicles.rows.map((v) => (
                  <tr key={v.id}>
                    <td>{v.payload.vehicleNumber}<div className="muted" style={{ fontSize: 12 }}>{v.payload.registrationNumber || '-'}</div></td>
                    <td className="muted">{v.payload.makeModel || '-'}</td>
                    <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{v.payload.seatingCapacity}</td>
                    <td className="muted">{v.payload.insuranceExpiry || '-'}</td>
                    <td className="muted">{v.payload.fitnessExpiry || '-'}</td>
                    <td><Pill tone={statusTone(v.payload.status ?? 'ACTIVE')}>{v.payload.status ?? 'ACTIVE'}</Pill></td>
                    <td className="right">
                      <button className="btn small" onClick={() => openVehicle(v)}>Edit</button>{' '}
                      <button className="btn small" onClick={() => setVehicleHistory(v)}>History</button>{' '}
                      <button className="btn small danger" onClick={() => { setError(null); setVehicleRemoving(v); }}>Remove</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager page={vehicles.page} pageSize={PAGE} total={vehicles.total} onPage={vehicles.setPage} />
          </>
        )}
      </Card>

      <Card title={`Drivers & attendants (${staff.total})`} hint="Licence and contact details. A driver or attendant can serve one route at a time."
        actions={<button className="btn primary" onClick={() => openStaff('new')}>Add person</button>}>
        {staff.loading && !staff.data ? <Spinner /> : staff.rows.length === 0 ? <Empty>No drivers or attendants recorded yet.</Empty> : (
          <>
            <table className="data">
              <thead><tr><th>Name</th><th>Role</th><th>Phone</th><th>Licence</th><th>Expiry</th><th>Status</th><th /></tr></thead>
              <tbody>
                {staff.rows.map((s) => (
                  <tr key={s.id}>
                    <td>{s.payload.name}</td>
                    <td>{s.payload.staffRole}</td>
                    <td className="muted">{s.payload.phone || '-'}</td>
                    <td className="muted">{s.payload.licenseNumber || '-'}</td>
                    <td className="muted">{s.payload.licenseExpiry || '-'}</td>
                    <td><Pill tone={statusTone(s.payload.status ?? 'ACTIVE')}>{s.payload.status ?? 'ACTIVE'}</Pill></td>
                    <td className="right">
                      <button className="btn small" onClick={() => openStaff(s)}>Edit</button>{' '}
                      <button className="btn small" onClick={() => setStaffHistory(s)}>History</button>{' '}
                      <button className="btn small danger" onClick={() => { setError(null); setStaffRemoving(s); }}>Remove</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager page={staff.page} pageSize={PAGE} total={staff.total} onPage={staff.setPage} />
          </>
        )}
      </Card>

      {vehicleEdit && (
        <Modal title={vehicleEdit === 'new' ? 'Add vehicle' : `Edit ${vehicleEdit.payload.vehicleNumber}`} onClose={() => setVehicleEdit(null)} wide>
          <form onSubmit={saveVehicle}>
            <div className="grid-2">
              <Field label="Vehicle number"><input required maxLength={20} value={vehicleForm.vehicleNumber} onChange={(e) => setVehicleForm({ ...vehicleForm, vehicleNumber: e.target.value })} /></Field>
              <Field label="Registration number"><input maxLength={30} value={vehicleForm.registrationNumber} onChange={(e) => setVehicleForm({ ...vehicleForm, registrationNumber: e.target.value })} /></Field>
              <Field label="Make and model"><input maxLength={60} value={vehicleForm.makeModel} onChange={(e) => setVehicleForm({ ...vehicleForm, makeModel: e.target.value })} /></Field>
              <Field label="Seats (capacity)"><input type="number" min={1} max={200} required value={vehicleForm.seatingCapacity} onChange={(e) => setVehicleForm({ ...vehicleForm, seatingCapacity: e.target.value })} /></Field>
              <Field label="Insurance valid until"><input type="date" value={vehicleForm.insuranceExpiry} onChange={(e) => setVehicleForm({ ...vehicleForm, insuranceExpiry: e.target.value })} /></Field>
              <Field label="Fitness valid until"><input type="date" value={vehicleForm.fitnessExpiry} onChange={(e) => setVehicleForm({ ...vehicleForm, fitnessExpiry: e.target.value })} /></Field>
              <Field label="Status">
                <select value={vehicleForm.status} onChange={(e) => setVehicleForm({ ...vehicleForm, status: e.target.value })}>
                  <option value="ACTIVE">Active</option>
                  <option value="MAINTENANCE">Maintenance</option>
                  <option value="RETIRED">Retired</option>
                </select>
              </Field>
            </div>
            <Field label="Notes"><textarea rows={2} maxLength={300} value={vehicleForm.notes} onChange={(e) => setVehicleForm({ ...vehicleForm, notes: e.target.value })} /></Field>
            {vehicleEdit !== 'new' && <Field label="Reason for the change (optional)"><input maxLength={500} value={vehicleReason} onChange={(e) => setVehicleReason(e.target.value)} /></Field>}
            {error && <ErrorBox message={error} />}
            <div className="actions">
              <button type="button" className="btn" onClick={() => setVehicleEdit(null)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Modal>
      )}

      {staffEdit && (
        <Modal title={staffEdit === 'new' ? 'Add driver or attendant' : `Edit ${staffEdit.payload.name}`} onClose={() => setStaffEdit(null)} wide>
          <form onSubmit={saveStaff}>
            <div className="grid-2">
              <Field label="Name"><input required maxLength={120} value={staffForm.name} onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })} /></Field>
              <Field label="Role">
                <select value={staffForm.staffRole} onChange={(e) => setStaffForm({ ...staffForm, staffRole: e.target.value })}>
                  <option value="DRIVER">Driver</option>
                  <option value="ATTENDANT">Attendant</option>
                </select>
              </Field>
              <Field label="Phone"><input maxLength={20} value={staffForm.phone} onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })} /></Field>
              <Field label="Licence number"><input maxLength={30} value={staffForm.licenseNumber} onChange={(e) => setStaffForm({ ...staffForm, licenseNumber: e.target.value })} /></Field>
              <Field label="Licence valid until"><input type="date" value={staffForm.licenseExpiry} onChange={(e) => setStaffForm({ ...staffForm, licenseExpiry: e.target.value })} /></Field>
              <Field label="Status">
                <select value={staffForm.status} onChange={(e) => setStaffForm({ ...staffForm, status: e.target.value })}>
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                </select>
              </Field>
            </div>
            <Field label="Notes"><textarea rows={2} maxLength={300} value={staffForm.notes} onChange={(e) => setStaffForm({ ...staffForm, notes: e.target.value })} /></Field>
            {staffEdit !== 'new' && <Field label="Reason for the change (optional)"><input maxLength={500} value={staffReason} onChange={(e) => setStaffReason(e.target.value)} /></Field>}
            {error && <ErrorBox message={error} />}
            <div className="actions">
              <button type="button" className="btn" onClick={() => setStaffEdit(null)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Modal>
      )}

      {vehicleRemoving && (
        <ReasonDialog title="Remove this vehicle?" confirmLabel="Remove vehicle" busy={busy} error={error}
          body={<p>Vehicle {vehicleRemoving.payload.vehicleNumber} disappears from the fleet list. Not possible while it is assigned to a route. Its details stay in the history.</p>}
          onConfirm={removeVehicle} onClose={() => setVehicleRemoving(null)} />
      )}
      {staffRemoving && (
        <ReasonDialog title="Remove this driver or attendant?" confirmLabel="Remove person" busy={busy} error={error}
          body={<p>{staffRemoving.payload.name} disappears from the fleet list. Not possible while they serve a route. Their details stay in the history.</p>}
          onConfirm={removeStaff} onClose={() => setStaffRemoving(null)} />
      )}
      {vehicleHistory && <RevisionHistory ctx={ctx} table="transport_vehicles" recordId={vehicleHistory.id} title={`Vehicle ${vehicleHistory.payload.vehicleNumber}`} onClose={() => setVehicleHistory(null)} />}
      {staffHistory && <RevisionHistory ctx={ctx} table="transport_staff" recordId={staffHistory.id} title={staffHistory.payload.name} onClose={() => setStaffHistory(null)} />}
    </div>
  );
}
