import { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import { Card, Empty, ErrorBox, Field, Modal, Pill, Spinner, rupees, useAsync } from '../components/ui';

interface EditForm {
  tuition: string;
  exam: string;
  transport: string;
  labLibrary: string;
  discount: string;
  dueDate: string;
}

export default function NextYearFees() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const [reloadKey, setReloadKey] = useState(0);
  const sessions = useAsync(() => api.listSessions(ctx.schoolId), [ctx.schoolId]);
  const current = useAsync(() => api.listFeeRecords(ctx), [ctx.schoolId, ctx.sessionId, reloadKey]);
  const [target, setTarget] = useState('');
  const targetId = target || (sessions.data?.filter((s) => s.id !== ctx.sessionId)[0]?.id ?? '');
  const draft = useAsync(
    () => (targetId ? api.listFeeDrafts(targetId) : Promise.resolve([])),
    [targetId, reloadKey],
  );
  const approval = useAsync(
    () => (targetId ? api.feePublicationStatus(targetId) : Promise.resolve(null)),
    [targetId, reloadKey],
  );
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copyResult, setCopyResult] = useState<string | null>(null);
  const [publishResult, setPublishResult] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ mode: 'approve' | 'publish'; preview: { total: number; eligible: number; unmapped: string[] } } | null>(null);
  const [note, setNote] = useState('');
  const [editing, setEditing] = useState<api.FeeDraft | null>(null);
  const [form, setForm] = useState<EditForm>({ tuition: '', exam: '', transport: '', labLibrary: '', discount: '', dueDate: '' });

  if (sessions.loading || current.loading) return <Spinner />;
  if (sessions.error || !sessions.data) return <ErrorBox message={sessions.error ?? 'Failed to load sessions'} />;
  if (current.error || !current.data) return <ErrorBox message={current.error ?? 'Failed to load fee records'} />;

  const currentSession = sessions.data.find((s) => s.id === ctx.sessionId);
  const targets = sessions.data.filter((s) => s.id !== ctx.sessionId);
  const chosen = targets.find((s) => s.id === targetId) ?? targets[0];
  const sourceTotal = current.data.reduce((sum, f) => sum + (f.payload.totalFee ?? 0), 0);
  const drafts = draft.data ?? [];
  const openDrafts = drafts.filter((d) => d.status === 'DRAFT');

  async function runCopy() {
    if (!chosen) return;
    setBusy(true);
    setActionError(null);
    setCopyResult(null);
    setPublishResult(null);
    try {
      const r = await api.copyFeeStructure(chosen.id);
      setCopyResult(`Copied ${r.copied} record${r.copied === 1 ? '' : 's'} to ${chosen?.name} as drafts.${r.skipped > 0 ? ` ${r.skipped} already existed and were left untouched.` : ''} Last year's discounts are shown for review but reset to zero - re-apply each one deliberately via Adjust.`);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function runPublish() {
    if (!chosen) return;
    setBusy(true);
    setActionError(null);
    setPublishResult(null);
    try {
      const r = await api.publishFeeStructure(chosen.id);
      const parts = [`Published ${r.published} record${r.published === 1 ? '' : 's'} to ${chosen.name}.`];
      if (r.skipped > 0) parts.push(`${r.skipped} already had fee records and were left untouched.`);
      if (r.unmapped.length > 0) parts.push(`${r.unmapped.length} student${r.unmapped.length === 1 ? ' was' : 's were'} skipped (not enrolled in ${chosen.name} yet): ${r.unmapped.join(', ')}.`);
      setPublishResult(parts.join(' '));
      setDialog(null);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function openDialog(mode: 'approve' | 'publish') {
    if (!chosen) return;
    setBusy(true);
    setActionError(null);
    try {
      const preview = await api.feeDraftPreview(chosen.id);
      setNote('');
      setDialog({ mode, preview });
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function runApprove() {
    if (!chosen) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.approveFeePublication(chosen.id, note.trim());
      setDialog(null);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function runRevoke() {
    if (!chosen) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.revokeFeePublication(chosen.id);
      setReloadKey((k) => k + 1);
    } catch (err) {
      setActionError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function openEdit(d: api.FeeDraft) {
    setEditing(d);
    setActionError(null);
    setForm({
      tuition: String((d.payload.tuitionFee ?? 0) / 100),
      exam: String((d.payload.examFee ?? 0) / 100),
      transport: String((d.payload.transportFee ?? 0) / 100),
      labLibrary: String((d.payload.labLibraryFee ?? 0) / 100),
      discount: String((d.payload.discountScholarship ?? 0) / 100),
      dueDate: d.payload.dueDate ?? '',
    });
  }

  async function submitEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.adjustFeeDraft(editing.id, {
        tuitionFee: Math.round((parseFloat(form.tuition) || 0) * 100),
        examFee: Math.round((parseFloat(form.exam) || 0) * 100),
        transportFee: Math.round((parseFloat(form.transport) || 0) * 100),
        labLibraryFee: Math.round((parseFloat(form.labLibrary) || 0) * 100),
        discountScholarship: Math.round((parseFloat(form.discount) || 0) * 100),
        dueDate: form.dueDate.trim(),
      });
      setEditing(null);
      setReloadKey((k) => k + 1);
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
          Copy this session's fee structure into the next session as an editable draft. Drafts are not bills: nothing is charged from them. Publishing creates real bills for students actually enrolled in the new session, and needs an explicit approval that the database checks.
        </div>
      </div>

      <Card title="Copy structure">
        {targets.length === 0 ? (
          <Empty>No later session exists yet. Create the next academic session first.</Empty>
        ) : (
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            <Field label="From">
              <input value={`${currentSession?.name ?? ctx.sessionId} (${current.data.length} records)`} disabled />
            </Field>
            <Field label="To">
              <select value={chosen?.id ?? ''} onChange={(e) => { setTarget(e.target.value); setCopyResult(null); setPublishResult(null); }}>
                {targets.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
            <button className="btn primary" disabled={busy || !chosen} onClick={runCopy}>
              {busy ? 'Copying…' : 'Copy as draft'}
            </button>
            <span className="muted" style={{ fontSize: 12.5 }}>{rupees(sourceTotal)} billed this session</span>
          </div>
        )}
        {copyResult && <p className="muted" style={{ marginTop: 10 }}>{copyResult}</p>}
        {actionError && !editing && !dialog && <ErrorBox message={actionError} />}
      </Card>

      {chosen && (
        <Card
          title={`Draft: ${chosen.name} (${drafts.length})`}
          actions={openDrafts.length > 0 ? (
            approval.data?.approved ? (
              <>
                <button className="btn" disabled={busy} onClick={runRevoke}>Withdraw approval</button>
                <button className="btn primary" disabled={busy} onClick={() => openDialog('publish')}>Publish…</button>
              </>
            ) : (
              <button className="btn" disabled={busy} onClick={() => openDialog('approve')}>Approve publishing…</button>
            )
          ) : undefined}
        >
          {draft.error && <ErrorBox message={draft.error} />}
          {approval.error && <ErrorBox message={approval.error} />}
          {approval.data?.approved && (
            <p className="hint">
              Publishing approved{approval.data.approved_by ? ` by ${approval.data.approved_by}` : ''} until {new Date(approval.data.expires_at ?? '').toLocaleString()}. The approval is used up by one publish.
              {approval.data.note ? ` Note: ${approval.data.note}` : ''}
            </p>
          )}
          {draft.loading ? <Spinner /> : drafts.length === 0 ? (
            <Empty>No draft records yet. Use Copy as draft above.</Empty>
          ) : (
            <>
            <p className="hint">Discounts do not carry over automatically: every draft starts at ₹0, with last year's discount shown for review only. Re-apply each one deliberately via Adjust. Drafts are not bills, and publishing needs an approval first.</p>
            <table className="data">
              <thead><tr><th>Student</th><th className="col-min">Class (this year)</th><th className="col-min" style={{ textAlign: 'right' }}>Discount</th><th style={{ textAlign: 'right' }}>Total</th><th className="col-min">Due date</th><th className="col-min">Status</th><th className="sticky-action" /></tr></thead>
              <tbody>
                {drafts.map((d) => (
                  <tr key={d.id}>
                    <td>{d.payload.studentName}</td>
                    <td className="col-min muted">{d.payload.classGrade} {d.payload.division}</td>
                    <td className="col-min" style={{ textAlign: 'right' }}>
                      {rupees(d.payload.discountScholarship)}
                      {(d.payload.priorDiscountScholarship ?? 0) > 0 && (
                        <span className="muted" style={{ fontSize: 12 }}> (was {rupees(d.payload.priorDiscountScholarship)})</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'right' }}>{rupees(d.payload.totalFee)}</td>
                    <td className="col-min muted">{d.payload.dueDate || '-'}</td>
                    <td className="col-min"><Pill tone={d.status === 'PUBLISHED' ? 'ok' : 'neutral'}>{d.status === 'PUBLISHED' ? 'Published' : 'Draft'}</Pill></td>
                    <td className="sticky-action" style={{ textAlign: 'right' }}>
                      {d.status === 'DRAFT' && <button className="btn" onClick={() => openEdit(d)}>Adjust</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            </>
          )}
          {publishResult && <p className="muted" style={{ marginTop: 10 }}>{publishResult}</p>}
        </Card>
      )}

      {dialog && chosen && (
        <Modal title={dialog.mode === 'approve' ? `Approve publishing to ${chosen.name}` : `Publish fee structure to ${chosen.name}`} onClose={() => setDialog(null)}>
          <p>
            {dialog.preview.eligible} of {dialog.preview.total} drafted student{dialog.preview.total === 1 ? '' : 's'} {dialog.preview.eligible === 1 ? 'is' : 'are'} enrolled in {chosen.name} and will receive a fee record.
            {dialog.preview.unmapped.length > 0 && ` Not enrolled yet, staying as drafts: ${dialog.preview.unmapped.join(', ')}.`}
          </p>
          {dialog.mode === 'approve' && (
            <>
              <p className="muted" style={{ fontSize: 12.5 }}>
                Publishing creates real bills. This approval lasts 24 hours and is used up by one publish. Confirm that the discounts and due dates have been reviewed.
              </p>
              <Field label="Approval note (optional)">
                <input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
              </Field>
            </>
          )}
          {dialog.mode === 'publish' && <p className="muted" style={{ fontSize: 12.5 }}>This cannot be undone from the panel.</p>}
          <ErrorBox message={actionError} />
          <div className="actions">
            <button type="button" className="btn" onClick={() => setDialog(null)}>Cancel</button>
            {dialog.mode === 'approve' ? (
              <button type="button" className="btn primary" disabled={busy || dialog.preview.eligible === 0} onClick={runApprove}>{busy ? 'Approving…' : 'Approve'}</button>
            ) : (
              <button type="button" className="btn primary" disabled={busy || dialog.preview.eligible === 0} onClick={runPublish}>{busy ? 'Publishing…' : 'Publish'}</button>
            )}
          </div>
        </Modal>
      )}

      {editing && chosen && (
        <Modal title={`Adjust draft - ${editing.payload.studentName} (${chosen.name})`} onClose={() => setEditing(null)}>
          <form onSubmit={submitEdit}>
            <ErrorBox message={actionError} />
            <div className="grid-2">
              <Field label="Tuition (₹)"><input type="number" min="0" step="0.01" value={form.tuition} onChange={(e) => setForm({ ...form, tuition: e.target.value })} /></Field>
              <Field label="Exam (₹)"><input type="number" min="0" step="0.01" value={form.exam} onChange={(e) => setForm({ ...form, exam: e.target.value })} /></Field>
              <Field label="Transport (₹)"><input type="number" min="0" step="0.01" value={form.transport} onChange={(e) => setForm({ ...form, transport: e.target.value })} /></Field>
              <Field label="Lab & library (₹)"><input type="number" min="0" step="0.01" value={form.labLibrary} onChange={(e) => setForm({ ...form, labLibrary: e.target.value })} /></Field>
              <Field label="Discount / scholarship (₹)"><input type="number" min="0" step="0.01" value={form.discount} onChange={(e) => setForm({ ...form, discount: e.target.value })} /></Field>
              <Field label="Due date"><input value={form.dueDate} onChange={(e) => setForm({ ...form, dueDate: e.target.value })} placeholder="30 Nov 2027" /></Field>
            </div>
            <div className="actions">
              <button type="button" className="btn" onClick={() => setEditing(null)}>Cancel</button>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
