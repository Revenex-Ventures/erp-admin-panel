import { useEffect } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { startLiveSync } from '../api';
import { useAuth } from '../auth';
import { emitLiveChange } from '../lib/live';

export default function RolePortalLayout() {
  const { profile, signOut, schoolName, sessionName } = useAuth();
  const schoolId = profile?.school_id;
  const sessionId = profile?.session_id;
  useEffect(() => schoolId && sessionId ? startLiveSync({ schoolId, sessionId }, emitLiveChange) : undefined, [schoolId, sessionId]);
  const accountant = profile?.role === 'ACCOUNTANT';
  return (
    <div className="login-wrap role-portal">
      <main className="login-card role-portal-card">
        <header>
          <h1>{accountant ? 'Accountant portal' : 'Parent portal'}</h1>
          <p>{schoolName} · {sessionName}</p>
          <button className="btn secondary" onClick={() => void signOut()}>Sign out</button>
        </header>
        {accountant && (
          <nav className="toolbar" aria-label="Finance">
            <NavLink end to="/accountant" className="btn">Fee balances</NavLink>
            <NavLink to="/accountant/receipts" className="btn">Online receipts</NavLink>
          </nav>
        )}
        <Outlet />
      </main>
    </div>
  );
}
