import React, { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import type { InventoryAsset, InventoryAssignment } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Pager, Pill, Spinner, rupees } from '../components/ui';
import { ReasonDialog, RevisionHistory } from '../components/RecordTools';
import { usePaged } from '../lib/usePaged';

const PAGE = 25;

const CONDITIONS = ['Good', 'Fair', 'Needs Repair', 'Damaged'];

function condTone(c: string | undefined): 'ok' | 'warn' | 'bad' | 'neutral' {
  if (c === 'Good') return 'ok';
  if (c === 'Fair') return 'warn';
  if (!c) return 'neutral';
  return 'bad';
}

export default function Inventory() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const list = usePaged<InventoryAsset>((page, search) => api.listPage<InventoryAsset>('inventory', ctx, {
    page, pageSize: PAGE, search, searchColumns: ['payload->>itemName', 'payload->>category', 'payload->>location'], order: { column: 'payload->>itemName' },
  }), [ctx.schoolId, ctx.sessionId], PAGE);
  const data = list.data ? list.rows : null;
  const loading = list.loading && !list.data;
  const error = list.data ? null : list.error;
  const reload = list.reload;
  const [removing, setRemoving] = useState<InventoryAsset | null>(null);
  const [history, setHistory] = useState<InventoryAsset | null>(null);
  const [assignAsset, setAssignAsset] = useState<InventoryAsset | null>(null);
  const [assignments, setAssignments] = useState<InventoryAssignment[]>([]);
  const [assignForm, setAssignForm] = useState<{ assigneeName: string; assigneeRole: 'STAFF' | 'DEPARTMENT' | 'CLASSROOM' | 'STUDENT'; location: string; quantity: string; note: string }>({ assigneeName: '', assigneeRole: 'STAFF', location: '', quantity: '1', note: '' });
  const [assignLoading, setAssignLoading] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [reason, setReason] = useState('');

  const [editing, setEditing] = useState<InventoryAsset | 'new' | null>(null);
  const [form, setForm] = useState({ itemName: '', category: '', location: '', quantity: '1', condition: 'Good', purchaseDate: '', estimatedValue: '' });
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load inventory'} />;

  const rows = data;

  function open(a: InventoryAsset | 'new') {
    setEditing(a);
    setForm(a === 'new'
      ? { itemName: '', category: '', location: '', quantity: '1', condition: 'Good', purchaseDate: '', estimatedValue: '' }
      : {
          itemName: a.payload.itemName ?? '', category: a.payload.category ?? '', location: a.payload.location ?? '',
          quantity: String(a.payload.quantity ?? 1), condition: a.payload.condition ?? 'Good',
          purchaseDate: a.payload.purchaseDate ?? '',
          estimatedValue: a.payload.estimatedValue != null ? String(a.payload.estimatedValue / 100) : '',
        });
    setReason('');
    setActionError(null);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setActionError(null);
    try {
      const itemName = form.itemName.trim();
      if (!itemName) throw new Error('Name the item');
      const quantity = Math.max(0, Math.floor(Number(form.quantity)));
      if (!Number.isFinite(quantity) || quantity < 1) throw new Error('Quantity must be at least 1');
      const valueRupees = form.estimatedValue.trim() ? Number(form.estimatedValue) : 0;
      if (!Number.isFinite(valueRupees) || valueRupees < 0) throw new Error('Estimated value cannot be negative');
      await api.saveCatalogRecord('inventory', editing === 'new' ? null : editing.id, {
        itemName, category: form.category.trim(), location: form.location.trim(), quantity, condition: form.condition,
        purchaseDate: form.purchaseDate.trim(), estimatedValue: Math.round(valueRupees * 100),
      }, reason.trim());
      setNotice(editing === 'new' ? 'Asset added.' : 'Asset updated.');
      setEditing(null);
      reload();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function confirmRemove(why: string) {
    if (!removing) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.deleteCatalogRecord('inventory', removing.id, why);
      setNotice('Asset removed. Its details are kept in the history.');
      setRemoving(null);
      reload();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function openAssignments(a: InventoryAsset) {
    setAssignAsset(a);
    setAssignForm({ assigneeName: '', assigneeRole: 'STAFF', location: a.payload.location ?? '', quantity: '1', note: '' });
    setActionError(null);
    setAssignLoading(true);
    try {
      setAssignments(await api.listInventoryAssignments(ctx, a.id));
    } catch (err) {
      setActionError((err as Error).message);
      setAssignments([]);
    } finally {
      setAssignLoading(false);
    }
  }

  async function submitAssign(e: React.FormEvent) {
    e.preventDefault();
    if (!assignAsset) return;
    setBusy(true);
    setActionError(null);
    try {
      const qty = Math.max(1, Math.floor(Number(assignForm.quantity)));
      await api.assignInventoryAsset({
        assetId: assignAsset.id,
        assigneeName: assignForm.assigneeName.trim(),
        assigneeRole: assignForm.assigneeRole,
        location: assignForm.location.trim(),
        quantity: qty,
        note: assignForm.note.trim(),
      });
      setNotice(`Assigned ${qty} unit(s) of "${assignAsset.payload.itemName ?? assignAsset.id}" to ${assignForm.assigneeName.trim()}.`);
      setAssignForm({ assigneeName: '', assigneeRole: 'STAFF', location: assignAsset.payload.location ?? '', quantity: '1', note: '' });
      setAssignments(await api.listInventoryAssignments(ctx, assignAsset.id));
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function handleReturnAssignment(item: InventoryAssignment) {
    if (!assignAsset) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.returnInventoryAsset(item.id);
      setNotice(`Returned ${item.quantity} unit(s) from ${item.assignee_name}.`);
      setAssignments(await api.listInventoryAssignments(ctx, assignAsset.id));
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="toolbar">
        <Field inline label="Search"><input value={list.input} onChange={(e) => list.setInput(e.target.value)} placeholder="Item, category or location" /></Field>
        <div className="spacer" />
        <span className="muted" style={{ fontSize: 13 }}>School asset register. Write-offs are removals with a reason; the history keeps the old record.</span>
      </div>
      {notice && <p className="hint" role="status">{notice}</p>}

      <Card title={`Assets (${list.total})`} actions={<button className="btn primary" onClick={() => open('new')}>Add asset</button>}>
        {rows.length === 0 ? <Empty>No assets recorded.</Empty> : (
          <table className="data stack-mobile">
            <thead><tr><th>Item</th><th>Category</th><th>Location</th><th style={{ textAlign: 'right' }}>Qty</th><th>Condition</th><th>Purchased</th><th style={{ textAlign: 'right' }}>Est. value</th><th className="sticky-action" /></tr></thead>
            <tbody>
              {rows.map((a) => (
                <tr key={a.id}>
                  <td>{a.payload.itemName ?? a.id}</td>
                  <td data-label="Category">{a.payload.category ?? '-'}</td>
                  <td data-label="Location">{a.payload.location ?? '-'}</td>
                  <td data-label="Qty" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{a.payload.quantity ?? '-'}</td>
                  <td data-label="Condition"><Pill tone={condTone(a.payload.condition)}>{(a.payload.condition ?? 'UNKNOWN').toUpperCase()}</Pill></td>
                  <td data-label="Purchased">{a.payload.purchaseDate ?? '-'}</td>
                  <td data-label="Est. value" style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{a.payload.estimatedValue != null ? rupees(a.payload.estimatedValue) : '-'}</td>
                  <td className="sticky-action"><button className="btn small" onClick={() => openAssignments(a)}>Assign</button>{' '}<button className="btn small" onClick={() => open(a)}>Edit</button>{' '}<button className="btn small" onClick={() => setHistory(a)}>History</button>{' '}<button className="btn small danger" onClick={() => { setActionError(null); setRemoving(a); }}>Remove</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {rows.length > 0 && <Pager page={list.page} pageSize={PAGE} total={list.total} onPage={list.setPage} />}
      </Card>

      {editing && (
        <Modal title={editing === 'new' ? 'Add asset' : `Edit: ${editing.payload.itemName ?? editing.id}`} onClose={() => setEditing(null)}>
          <form onSubmit={save}>
            <div className="form-grid">
              <Field label="Item"><input maxLength={160} required value={form.itemName} onChange={(e) => setForm({ ...form, itemName: e.target.value })} /></Field>
              <Field label="Category"><input maxLength={80} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} /></Field>
              <Field label="Location"><input maxLength={80} value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} /></Field>
              <Field label="Quantity"><input type="number" min={1} required value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} /></Field>
              <Field label="Condition">
                <select value={form.condition} onChange={(e) => setForm({ ...form, condition: e.target.value })}>
                  {CONDITIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </Field>
              <Field label="Purchase date"><input maxLength={20} placeholder="e.g. Jun 2023" value={form.purchaseDate} onChange={(e) => setForm({ ...form, purchaseDate: e.target.value })} /></Field>
              <Field label="Estimated value (₹)"><input type="number" min={0} step="0.01" value={form.estimatedValue} onChange={(e) => setForm({ ...form, estimatedValue: e.target.value })} /></Field>
              {editing !== 'new' && <Field label="Reason for the change (optional)"><input maxLength={500} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>}
            </div>
            {actionError && <ErrorBox message={actionError} />}
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Modal>
      )}
      {removing && (
        <ReasonDialog title="Remove this asset?" confirmLabel="Remove asset" busy={busy} error={actionError}
          body={<p>{removing.payload.itemName} leaves the asset register. Use this for write-offs and disposals; the reason is kept in the history.</p>}
          onConfirm={confirmRemove} onClose={() => setRemoving(null)} />
      )}
      {assignAsset && (
        <Modal title={`Assign: ${assignAsset.payload.itemName ?? assignAsset.id}`} onClose={() => setAssignAsset(null)}>
          <form onSubmit={submitAssign}>
            <div className="form-grid">
              <Field label="Assigned to"><input maxLength={120} required value={assignForm.assigneeName} onChange={(e) => setAssignForm({ ...assignForm, assigneeName: e.target.value })} placeholder="Staff, classroom or department" /></Field>
              <Field label="Role / type">
                <select value={assignForm.assigneeRole} onChange={(e) => setAssignForm({ ...assignForm, assigneeRole: e.target.value as 'STAFF' | 'DEPARTMENT' | 'CLASSROOM' | 'STUDENT' })}>
                  <option value="STAFF">Staff</option>
                  <option value="DEPARTMENT">Department</option>
                  <option value="CLASSROOM">Classroom</option>
                  <option value="STUDENT">Student</option>
                </select>
              </Field>
              <Field label="Location"><input maxLength={80} value={assignForm.location} onChange={(e) => setAssignForm({ ...assignForm, location: e.target.value })} /></Field>
              <Field label="Quantity"><input type="number" min={1} max={assignAsset.payload.quantity ?? 1} required value={assignForm.quantity} onChange={(e) => setAssignForm({ ...assignForm, quantity: e.target.value })} /></Field>
              <Field label="Note (optional)"><input maxLength={500} value={assignForm.note} onChange={(e) => setAssignForm({ ...assignForm, note: e.target.value })} /></Field>
            </div>
            {actionError && <ErrorBox message={actionError} />}
            <div className="modal-actions">
              <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Assign asset'}</button>
            </div>
          </form>
          <div style={{ marginTop: 16 }}>
            {assignLoading ? <Spinner /> : assignments.length === 0 ? <Empty>No assignments recorded for this asset yet.</Empty> : (
              <table className="data stack-mobile">
                <thead><tr><th>Assignee</th><th>Type</th><th style={{ textAlign: 'right' }}>Qty</th><th>Status</th><th /></tr></thead>
                <tbody>
                  {assignments.map((it) => (
                    <tr key={it.id}>
                      <td>{it.assignee_name}</td>
                      <td className="muted">{it.assignee_role}</td>
                      <td style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{it.quantity}</td>
                      <td><Pill tone={it.status === 'ASSIGNED' ? 'warn' : 'ok'}>{it.status}</Pill></td>
                      <td style={{ textAlign: 'right' }}>
                        {it.status === 'ASSIGNED' && <button className="btn small" disabled={busy} onClick={() => handleReturnAssignment(it)}>Mark returned</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div className="modal-actions">
            <button type="button" className="btn" onClick={() => setAssignAsset(null)}>Close</button>
          </div>
        </Modal>
      )}
      {history && <RevisionHistory ctx={ctx} table="inventory" recordId={history.id} title={history.payload.itemName ?? history.id} onClose={() => setHistory(null)} />}
    </div>
  );
}
