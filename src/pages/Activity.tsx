import { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import type { AuditLog } from '../types';
import { Card, Empty, ErrorBox, Field, Pager, Spinner, useAsync } from '../components/ui';
import { usePaged } from '../lib/usePaged';

const PAGE = 50;

export default function Activity() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const [table, setTable] = useState('');
  const list = usePaged<AuditLog>((page, search) => api.listPage<AuditLog>('audit_logs', ctx, {
    page, pageSize: PAGE, search, searchColumns: ['action', 'record_id'],
    eq: table ? { table_name: table } : undefined, order: { column: 'created_at', ascending: false },
  }), [ctx.schoolId, ctx.sessionId, table], PAGE);
  // Only the actors on the visible page are looked up.
  const actors = useAsync(async () => {
    const ids = [...new Set(list.rows.map((a) => a.actor_id).filter((x): x is string => !!x))];
    return new Map((await api.listProfilesByIds(ctx, ids)).map((p) => [p.id, p.name]));
  }, [list.data]);

  if (list.loading && !list.data) return <Spinner />;
  if (list.error && !list.data) return <ErrorBox message={list.error} />;

  return (
    <div>
      <div className="toolbar">
        <Field inline label="Search"><input value={list.input} onChange={(e) => list.setInput(e.target.value)} placeholder="Action or record id" /></Field>
        <Field inline label="Area">
          <select value={table} onChange={(e) => { setTable(e.target.value); list.setPage(0); }}>
            <option value="">Everything</option>
            {['students', 'fee_records', 'offline_fee_receipts', 'expenses', 'admission_applications', 'teachers', 'notices', 'leave_requests', 'attendance', 'parent_student_links', 'accounts', 'school_profile'].map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </Field>
      </div>
      <Card title={`Activity (${list.total})`} hint="Changes recorded by the audit system, newest first. For before and after values of a record, open its History on the screen where it is managed.">
        {list.rows.length === 0 ? <Empty>No activity matches.</Empty> : (
          <>
            <table className="data">
              <thead><tr><th>When</th><th>Action</th><th>Table</th><th>Record</th><th>Who</th></tr></thead>
              <tbody>
                {list.rows.map((a) => (
                  <tr key={a.id}>
                    <td>{new Date(a.created_at).toLocaleString('en-IN')}</td>
                    <td>{a.action}</td>
                    <td>{a.table_name}</td>
                    <td style={{ maxWidth: 220, wordBreak: 'break-all' }}>{a.record_id}</td>
                    <td style={{ maxWidth: 200, wordBreak: 'break-all' }}>{a.actor_id ? (actors.data?.get(a.actor_id) ?? a.actor_id) : 'System'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <Pager page={list.page} pageSize={PAGE} total={list.total} onPage={list.setPage} />
          </>
        )}
      </Card>
    </div>
  );
}
