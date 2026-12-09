import React from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../auth';
import * as api from '../api';
import { ErrorBox, Pill, Spinner, rupees, statusTone, useAsync } from '../components/ui';
import { Icon, type IconName } from '../components/icons';
import { AttendanceLegend, MiniCalendar } from '../components/AttendanceMap';

function initials(name: string): string {
  return name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase();
}

function Panel({ to, icon, title, span, tone, badge, children, foot, rows2 }: {
  to: string; icon: IconName; title: string; span: 3 | 4 | 5 | 6 | 7 | 8;
  tone: string; badge?: number; children: React.ReactNode; foot?: React.ReactNode; rows2?: boolean;
}) {
  return (
    <section className={`panel span-${span} tone-${tone}${rows2 ? ' rows-2' : ''}`}>
      <div className="p-head">
        <span className="p-icon"><Icon name={icon} /></span>
        <h2>{title}</h2>
        {badge != null && badge > 0 && <span className="p-count">{badge}</span>}
        <Link className="p-open" to={to}>Open <span className="arr">→</span></Link>
      </div>
      <div className="p-body">{children}</div>
      {foot && <div className="p-foot">{foot}</div>}
    </section>
  );
}

export default function Dashboard() {
  const { profile } = useAuth();
  const ctx = { schoolId: profile!.school_id, sessionId: profile!.session_id };
  const [reviewing, setReviewing] = React.useState<string | null>(null);
  const [leaveMessage, setLeaveMessage] = React.useState<{ ok: boolean; text: string } | null>(null);
  // One place for both buttons: shows the server's answer instead of failing silently.
  const decideLeave = (id: string, status: 'APPROVED' | 'REJECTED') => {
    setReviewing(id); setLeaveMessage(null);
    api.reviewLeave(id, status, '')
      .then(() => setLeaveMessage({ ok: true, text: status === 'APPROVED' ? 'Leave approved.' : 'Leave rejected.' }))
      .catch((e: Error) => setLeaveMessage({ ok: false, text: e.message }))
      .finally(() => { setReviewing(null); reload(); });
  };
  const { data, error, loading, reload } = useAsync(async () => {
    const [students, fees, leaves, notices, attendance] = await Promise.all([
      api.listStudents(ctx), api.listFeeRecords(ctx), api.listLeaves(ctx), api.listNotices(ctx),
      api.listAttendance(ctx),
    ]);
    return { students, fees, leaves, notices, attendance };
  }, [ctx.schoolId, ctx.sessionId]);

  if (loading) return <Spinner />;
  if (error || !data) return <ErrorBox message={error ?? 'Failed to load'} />;

  const { students, fees, leaves, notices, attendance } = data;
  const now = new Date();
  const MONTHS_S = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const storageToday = `${String(now.getDate()).padStart(2, '0')} ${MONTHS_S[now.getMonth()]} ${now.getFullYear()}`;
  const inputToday = `${String(now.getDate()).padStart(2, '0')}-${String(now.getMonth() + 1).padStart(2, '0')}-${now.getFullYear()}`;
  const monthPrefix = `${MONTHS_S[now.getMonth()]} ${now.getFullYear()}`;
  const todaysRoll = attendance.filter((a) => a.attendance_date === storageToday);
  const monthMarked = new Set(
    attendance
      .filter((a) => a.attendance_date.endsWith(monthPrefix))
      .map((a) => Number(a.attendance_date.split(' ')[0])),
  );
  const pendingLeaves = leaves.filter((l) => l.payload.status === 'PENDING');
  const reviewedLeaves = leaves.filter((l) => l.payload.status !== 'PENDING').slice(0, 2);
  const totalBilled = fees.reduce((s, f) => s + (f.payload.totalFee ?? 0), 0);
  const totalCollected = fees.reduce((s, f) => s + (f.payload.paidAmount ?? 0), 0);
  const totalDue = Math.max(0, totalBilled - totalCollected);
  const collectedPct = totalBilled > 0 ? Math.round((totalCollected / totalBilled) * 100) : 0;
  const openFees = fees
    .filter((f) => f.payload.status !== 'PAID')
    .sort((a, b) => (b.payload.totalFee - b.payload.paidAmount) - (a.payload.totalFee - a.payload.paidAmount));
  const latestNotices = notices.slice().sort((a, b) => b.id.localeCompare(a.id)).slice(0, 2);
  const newestStudents = students.slice(0, 2);

  return (
    <div className="deck">
      <section className="band tone-fees">
        <div className="p-head">
          <span className="p-icon"><Icon name="fees" /></span>
          <h2>Fees</h2>
          <Link className="p-open" to="/fees">Open <span className="arr">→</span></Link>
        </div>
        <div className="band-body">
          <div className="band-figure">
            <div className="f-v num">{rupees(totalDue)}</div>
            <div className="f-k">outstanding of {rupees(totalBilled)} billed</div>
            <div className="bar"><div style={{ width: `${collectedPct}%` }} /></div>
            <div className="f-k">{rupees(totalCollected)} collected ({collectedPct}%)</div>
          </div>
          <div className="band-dues">
            {openFees.length === 0 ? (
              <div className="empty-note">All fee records are settled.</div>
            ) : (
              <div className="rows">
                {openFees.slice(0, 2).map((f) => (
                  <div className="row" key={f.id}>
                    <div className="grow">
                      <div className="name">{f.payload.studentName}</div>
                      <div className="sub">Class {f.payload.classGrade}-{f.payload.division}</div>
                    </div>
                    <span className="tail num">{rupees(f.payload.totalFee - f.payload.paidAmount)}</span>
                    <Pill tone={statusTone(f.payload.status)}>{f.payload.status}</Pill>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <Panel to="/attendance" icon="attendance" title="Attendance" span={4} tone="attendance" rows2
        foot={<Link to="/attendance">Open register →</Link>}>
        <div className="att-panel-ctx">Today &middot; {inputToday}{todaysRoll.length > 0 ? ` · ${todaysRoll.length} marked` : ''}</div>
        <div className="rows att-panel-roster">
          {todaysRoll.length === 0 ? (
            <div className="row is-muted"><div className="grow sub">No roll call saved yet today. Mark it from Attendance.</div></div>
          ) : (
            <>
              {todaysRoll.slice(0, 3).map((a) => (
                <div className="row" key={a.id}>
                  <div className="grow name">{String(a.payload.studentName ?? a.student_id)}</div>
                  <span className={`att-status ${a.status === 'PRESENT' ? 'present' : 'absent'}`}>
                    {a.status === 'PRESENT' ? 'Present' : 'Absent'}
                  </span>
                </div>
              ))}
              {todaysRoll.length > 3 && (
                <div className="row is-muted"><div className="grow sub">+ {todaysRoll.length - 3} more in today's register</div></div>
              )}
            </>
          )}
        </div>
        <div className="att-panel-map">
          <MiniCalendar year={now.getFullYear()} month={now.getMonth()} markedDays={monthMarked} selectedDay={now.getDate()} />
        </div>
        <div className="att-panel-legend"><AttendanceLegend /></div>
      </Panel>

      <Panel to="/approvals" icon="approvals" title="Leave approvals" span={8} tone="approvals" badge={pendingLeaves.length}>
        {leaveMessage && <div className={leaveMessage.ok ? 'hint' : 'error-box'} role={leaveMessage.ok ? 'status' : 'alert'}>{leaveMessage.text}</div>}
        {pendingLeaves.length === 0 && reviewedLeaves.length === 0 ? (
          <div className="empty-note">Nothing waiting. Reviewed requests stay in Approvals.</div>
        ) : (
          <div className="rows">
            {pendingLeaves.slice(0, 3).map((l) => (
              <div className="row leave-req" key={l.id}>
                <span className="mini-avatar">{initials(l.payload.applicantName ?? '?')}</span>
                <div className="grow">
                  <div className="name">{l.payload.applicantName ?? l.owner_id}</div>
                  <div className="sub">{l.payload.leaveType ?? 'Leave'} · {l.payload.startDate} → {l.payload.endDate}</div>
                  {l.payload.reason && <div className="sub">{l.payload.reason}</div>}
                </div>
                <button className="btn small primary" disabled={reviewing === l.id}
                  onClick={() => decideLeave(l.id, 'APPROVED')}>
                  Approve
                </button>
                <button className="btn small danger" disabled={reviewing === l.id}
                  onClick={() => decideLeave(l.id, 'REJECTED')}>
                  Reject
                </button>
              </div>
            ))}
            {reviewedLeaves.map((l) => (
              <div className="row is-muted" key={l.id}>
                <span className="mini-avatar">{initials(l.payload.applicantName ?? '?')}</span>
                <div className="grow">
                  <div className="name">{l.payload.applicantName ?? l.owner_id}</div>
                  <div className="sub">{l.payload.leaveType ?? 'Leave'} · {l.payload.startDate} → {l.payload.endDate}</div>
                </div>
                <Pill tone={statusTone(l.payload.status)}>{l.payload.status}</Pill>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel to="/admissions" icon="admissions" title="Admissions" span={6} tone="admissions"
        foot={<Link to="/admissions">New admission →</Link>}>
        <div className="figure">
          <div className="f-v">{students.length}</div>
          <div className="f-k">{students.length === 1 ? 'student' : 'students'} on roll</div>
        </div>
        {newestStudents.length > 0 && (
          <div className="rows">
            {newestStudents.map((s) => (
              <div className="row" key={s.id}>
                <div className="grow name">{s.payload.name}</div>
                <span className="tail">{s.payload.classGrade}-{s.payload.division}</span>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <Panel to="/notices" icon="notices" title="Notices" span={6} tone="notices"
        foot={<Link to="/notices">Publish a notice →</Link>}>
        {latestNotices.length === 0 ? (
          <div className="empty-note">No notices published yet.</div>
        ) : (
          <div className="rows">
            {latestNotices.map((n) => (
              <div className="row" key={n.id}>
                <div className="grow">
                  <div className="name">{n.payload.title}</div>
                  <div className="sub">{n.payload.publishedDate}</div>
                </div>
                <Pill tone={n.payload.category === 'URGENT' ? 'bad' : 'neutral'}>{n.payload.category}</Pill>
              </div>
            ))}
          </div>
        )}
      </Panel>

    </div>
  );
}
