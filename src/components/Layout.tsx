import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth';
import { MENUS, SHORTCUTS } from '../modules';
import { startLiveSync } from '../api';
import { emitLiveChange } from '../lib/live';

const TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/admissions': 'Admissions',
  '/faculty': 'Faculty',
  '/accounts': 'Accounts & access',
  '/structure': 'Class setup',
  '/fees': 'Fees',
  '/notices': 'Notices',
  '/approvals': 'Leave approvals',
  '/reports': 'Oversight reports',
  '/activity': 'Activity log',
  '/modules': 'All modules',
  '/attendance': 'Attendance Management',
  '/exams': 'Exams & marks',
  '/assignments': 'Assignments',
  '/timetable': 'Timetable',
  '/receipts': 'Receipts',
  '/calendar': 'Calendar & events',
  '/materials': 'Study materials',
  '/notifications': 'Notification Center',
  '/parent-links': 'Parent Links',
  '/documents': 'Documents',
  '/school': 'School Info',
  '/inventory': 'Inventory',
  '/transport': 'Transport',
  '/library': 'Library',
  '/settings': 'Settings',
  '/pta': 'PTA',
  '/counter-billing': 'Counter Billing',
  '/next-year-fees': 'Next Year Fees',
  '/expense': 'Expense',
  '/scholarship': 'Scholarship',
};

export default function Layout() {
  const { profile, schoolName, sessionName, signOut } = useAuth();
  const schoolId = profile?.school_id;
  const sessionId = profile?.session_id;
  useEffect(() => (schoolId && sessionId ? startLiveSync({ schoolId, sessionId }, emitLiveChange) : undefined), [schoolId, sessionId]);
  const loc = useLocation();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [navOpen, setNavOpen] = useState(false);
  const title = TITLES[loc.pathname] ?? 'Admin panel';
  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="mark">R</span>
          <span className="name">Revenex ERP</span>
          <span className="sub">Admin panel</span>
        </div>
        <button className="menu-btn" onClick={() => setNavOpen(true)}>&#9776; Modules</button>
        <form
          className="topsearch"
          onSubmit={(e) => {
            e.preventDefault();
            const v = q.trim();
            navigate(v ? `/modules?q=${encodeURIComponent(v)}` : '/modules');
          }}
        >
          <input
            placeholder="Search modules..."
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search modules"
          />
        </form>
        <div className="sc-row">
          {SHORTCUTS.map((s) => (
            s.route ? (
              <Link key={s.name} className="sc-chip" to={s.route}>{s.name}</Link>
            ) : (
              <span key={s.name} className="sc-chip soon" title="Included in scope - not built yet">{s.name}</span>
            )
          ))}
        </div>
        <div className="spacer" />
        <span className="school">{schoolName} · {sessionName}</span>
        <div className="divider" />
        <div className="who">
          <span className="avatar">{(profile?.name ?? '?').split(' ').map((w) => w[0]).slice(0, 2).join('')}</span>
          <div>
            <div className="n">{profile?.name}</div>
            <div className="r">{profile?.role}</div>
          </div>
          <button className="btn small" onClick={signOut}>Sign out</button>
        </div>
      </header>
      <div className="body-row">
        {navOpen && <div className="side-backdrop" onClick={() => setNavOpen(false)} />}
        <aside className={`sidebar${navOpen ? ' open' : ''}`} key={loc.pathname}>
          <NavLink to="/" end className={({ isActive }) => `side-home${isActive ? ' active' : ''}`} onClick={() => setNavOpen(false)}>Home</NavLink>
          {MENUS.map((g) => (
            <div className="side-group" key={g.label}>
              <div className="side-group-label">{g.label}</div>
              <div className="side-group-entries">
                {g.entries.map((m) => {
                  const wide = m.name.length > 18 ? ' side-entry-wide' : '';
                  return m.route ? (
                    <NavLink key={m.name} to={m.route} className={({ isActive }) => `side-link${wide}${isActive ? ' active' : ''}`} onClick={() => setNavOpen(false)}>
                      {m.name}
                    </NavLink>
                  ) : (
                    <span key={m.name} className={`side-soon${wide}`} title="Included in scope - not built yet">{m.name}</span>
                  );
                })}
              </div>
            </div>
          ))}
          <NavLink to="/modules" className={({ isActive }) => `side-all${isActive ? ' active' : ''}`} onClick={() => setNavOpen(false)}>All modules &rarr;</NavLink>
        </aside>

      <div className="main">
        <div className="pagehead">
          <h1>{title}</h1>
          <div className="dateline">{new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</div>
        </div>
        <main className="content">
          <Outlet />
        </main>
      </div>
      </div>
    </div>
  );
}
