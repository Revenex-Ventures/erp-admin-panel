import { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import { Card, Empty, ErrorBox, Pill, Spinner, useAsync } from '../components/ui';

const PAGE = 25;

function fmtDate(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function Notifications() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const notifs = useAsync(() => api.listNotifications(ctx), [ctx.schoolId, ctx.sessionId]);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [category, setCategory] = useState('');
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (notifs.loading) return <Spinner />;
  if (notifs.error || !notifs.data) return <ErrorBox message={notifs.error ?? 'Failed to load notifications'} />;

  const unread = notifs.data.filter((n) => !n.is_read).length;
  const categories = [...new Set(notifs.data.map((n) => n.category))].sort();
  const rows = notifs.data
    .filter((n) => (!unreadOnly || !n.is_read) && (!category || n.category === category))
    .sort((a, b) => b.created_at.localeCompare(a.created_at));
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const cur = Math.min(page, pages - 1);
  const shown = rows.slice(cur * PAGE, (cur + 1) * PAGE);

  async function act(fn: () => Promise<void>) {
    setBusy(true); setError(null);
    try { await fn(); notifs.reload(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  }

  return (
    <div>
      <div className="toolbar">
        <div className="muted" style={{ fontSize: 13 }}>
          Your own in-app notifications. Other people's inboxes are private to them. Broadcasts to parents and staff go through Notices.
        </div>
        <div className="spacer" />
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
          Category
          <select value={category} onChange={(e) => { setCategory(e.target.value); setPage(0); }}>
            <option value="">All</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
        </label>
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
          <input type="checkbox" checked={unreadOnly} onChange={(e) => { setUnreadOnly(e.target.checked); setPage(0); }} />
          Unread only ({unread})
        </label>
        <button className="btn" disabled={busy || unread === 0} onClick={() => act(() => api.markAllNotificationsRead(profile!.id))}>Mark all read</button>
      </div>
      <ErrorBox message={error} />

      <Card title={`Notifications (${rows.length})`}>
        {rows.length === 0 ? <Empty>No notifications.</Empty> : (
          <>
            <table className="data">
              <thead><tr><th>Date</th><th>Category</th><th>Message</th><th>Status</th><th /></tr></thead>
              <tbody>
                {shown.map((n) => (
                  <tr key={n.id}>
                    <td>{fmtDate(n.created_at)}</td>
                    <td><Pill tone="neutral">{n.category}</Pill></td>
                    <td>
                      <div>{n.title}</div>
                      <div className="muted" style={{ fontSize: 12 }}>{n.message}</div>
                    </td>
                    <td>{n.is_read ? <Pill tone="neutral">READ</Pill> : <Pill tone="warn">UNREAD</Pill>}</td>
                    <td className="right">
                      {!n.is_read && <button className="btn small" disabled={busy} onClick={() => act(() => api.markNotificationRead(n.id, profile!.id))}>Mark read</button>}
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
    </div>
  );
}
