import { useState } from 'react';
import { useAuth } from '../auth';
import * as api from '../api';
import { Card, Empty, ErrorBox, Pill, Spinner, useAsync } from '../components/ui';

function fmtDate(iso: string) {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}

export default function Notifications() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const notifs = useAsync(() => api.listNotifications(ctx), [ctx.schoolId, ctx.sessionId]);
  const people = useAsync(() => api.listStaffProfiles(ctx), [ctx.schoolId, ctx.sessionId]);
  const [unreadOnly, setUnreadOnly] = useState(false);

  if (notifs.loading || people.loading) return <Spinner />;
  if (notifs.error || !notifs.data) return <ErrorBox message={notifs.error ?? 'Failed to load notifications'} />;

  const names = new Map((people.data ?? []).map((p) => [p.id, p.name]));
  const unread = notifs.data.filter((n) => !n.is_read).length;
  const rows = notifs.data
    .filter((n) => !unreadOnly || !n.is_read)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  return (
    <div>
      <div className="toolbar">
        <div className="muted" style={{ fontSize: 13 }}>
          In-app notifications delivered to staff accounts. Broadcasts to parents go through Notices.
        </div>
        <div className="spacer" />
        <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13 }}>
          <input type="checkbox" checked={unreadOnly} onChange={(e) => setUnreadOnly(e.target.checked)} />
          Unread only ({unread})
        </label>
      </div>

      <Card title={`Notifications (${rows.length})`}>
        {rows.length === 0 ? <Empty>No notifications.</Empty> : (
          <table className="data">
            <thead><tr><th>Date</th><th>Category</th><th>Message</th><th>Recipient</th><th>Status</th></tr></thead>
            <tbody>
              {rows.map((n) => (
                <tr key={n.id}>
                  <td>{fmtDate(n.created_at)}</td>
                  <td><Pill tone="neutral">{n.category}</Pill></td>
                  <td>
                    <div>{n.title}</div>
                    <div className="muted" style={{ fontSize: 12 }}>{n.message}</div>
                  </td>
                  <td>{names.get(n.recipient_id) ?? n.recipient_id}</td>
                  <td>{n.is_read ? <Pill tone="neutral">READ</Pill> : <Pill tone="warn">UNREAD</Pill>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
