import React, { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import type { InventoryAsset } from '../types';
import { Card, Empty, ErrorBox, Field, Modal, Pill, Spinner, rupees, useAsync } from '../components/ui';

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
  const { data, error, loading, reload } = useAsync(() => api.listInventory(ctx), [ctx.schoolId, ctx.sessionId]);

  const [editing, setEditing] = useState<InventoryAsset | 'new' | null>(null);
  const [form, setForm] = useState({ itemName: '', category: '', location: '', quantity: '1', condition: 'Good', purchaseDate: '', estimatedValue: '' });
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load inventory'} />;

  const rows = [...data].sort((a, b) => (a.payload.itemName ?? a.id).localeCompare(b.payload.itemName ?? b.id));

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
      const id = editing === 'new' ? `inv_${Date.now().toString(36)}` : editing.id;
      await api.saveInventoryAsset({
        id, school_id: ctx.schoolId, session_id: ctx.sessionId,
        payload: {
          id, schoolId: ctx.schoolId, itemName, category: form.category.trim(), location: form.location.trim(),
          quantity, condition: form.condition, purchaseDate: form.purchaseDate.trim(),
          estimatedValue: Math.round(valueRupees * 100),
        },
      });
      setEditing(null);
      reload();
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="toolbar">
        <div className="muted" style={{ fontSize: 13 }}>
          School asset register. Removal is operator-only (the backend grants staff add and edit, not delete).
        </div>
      </div>

      <Card title={`Assets (${rows.length})`} actions={<button className="btn primary" onClick={() => open('new')}>Add asset</button>}>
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
                  <td className="sticky-action"><button className="btn" onClick={() => open(a)}>Edit</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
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
            </div>
            {actionError && <ErrorBox message={actionError} />}
            <div className="modal-actions">
              <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
