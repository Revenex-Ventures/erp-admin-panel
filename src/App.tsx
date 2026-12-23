import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth';
import Layout from './components/Layout';
import { Spinner } from './components/ui';
import Login from './pages/Login';
import { AccountLink, RequestPasswordReset } from './pages/AccountLink';
import Dashboard from './pages/Dashboard';
import Admissions from './pages/Admissions';
import Faculty from './pages/Faculty';
import Accounts from './pages/Accounts';
import Structure from './pages/Structure';
import Fees from './pages/Fees';
import Notices from './pages/Notices';
import Leaves from './pages/Leaves';
import Reports from './pages/Reports';
import Activity from './pages/Activity';
import Modules from './pages/Modules';
import Exams from './pages/Exams';
import Assignments from './pages/Assignments';
import Timetable from './pages/Timetable';
import NextYearFees from './pages/NextYearFees';
import Expense from './pages/Expense';
import Scholarship from './pages/Scholarship';
import CounterBilling from './pages/CounterBilling';
import Receipts from './pages/Receipts';
import Calendar from './pages/Calendar';
import Materials from './pages/Materials';
import Notifications from './pages/Notifications';
import ParentLinks from './pages/ParentLinks';
import Documents from './pages/Documents';
import School from './pages/School';
import Inventory from './pages/Inventory';
import Transport from './pages/Transport';
import Library from './pages/Library';
import Attendance from './pages/Attendance';
import Settings from './pages/Settings';
import Pta from './pages/Pta';
import ParentPortal from './pages/ParentPortal';
import RolePortalLayout from './components/RolePortalLayout';
import Onboarding from './pages/Onboarding';
import { looksLikeAuthCallbackUrl } from './lib/accountCallback';
import { SCHOOL_ONBOARDING_ENABLED } from './lib/featureFlags';
import type { ErpRole } from './types';

function portalHome(role: ErpRole) {
  if (role === 'ACCOUNTANT') return '/accountant';
  if (role === 'PARENT') return '/parent';
  return '/';
}

function Gate({ roles, children }: { roles: ErpRole[]; children: React.ReactNode }) {
  const { loading, profile, mfaStage, needsOnboarding } = useAuth();
  if (loading) return <Spinner />;
  if (SCHOOL_ONBOARDING_ENABLED && needsOnboarding) return <Navigate to="/onboarding" replace />;
  if (!profile || mfaStage !== 'ok') return <Navigate to="/login" replace />;
  if (!roles.includes(profile.role)) return <Navigate to={portalHome(profile.role)} replace />;
  return <React.Fragment key={`${profile.id}:${profile.school_id}:${profile.session_id}`}>{children}</React.Fragment>;
}

function LoginRoute() {
  const { loading, profile, mfaStage, needsOnboarding } = useAuth();
  if (loading) return <Spinner />;
  if (SCHOOL_ONBOARDING_ENABLED && needsOnboarding) return <Navigate to="/onboarding" replace />;
  if (profile && mfaStage === 'ok') return <Navigate to={portalHome(profile.role)} replace />;
  return <Login />;
}

function OnboardingRoute() {
  if (!SCHOOL_ONBOARDING_ENABLED) return <Navigate to="/login" replace />;
  return <Onboarding />;
}

export default function App() {
  // Supabase's default invite/recovery template redirects to the site root with an implicit-flow
  // fragment. Intercept it before any route gate so the one-time session is not mistaken for a
  // signed-in portal account and the token is scrubbed by AccountLink.
  const [authCallback] = React.useState(() => typeof window !== 'undefined' && looksLikeAuthCallbackUrl(window.location.search, window.location.hash));
  if (authCallback) {
    return (
      <BrowserRouter>
        <Routes>
          <Route path="*" element={<AccountLink />} />
        </Routes>
      </BrowserRouter>
    );
  }
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<LoginRoute />} />
          <Route path="/auth/callback" element={<LoginRoute />} />
          <Route path="/auth/account" element={<AccountLink />} />
          <Route path="/auth/forgot" element={<RequestPasswordReset />} />
          <Route path="/onboarding" element={<OnboardingRoute />} />
          <Route path="/accountant" element={<Gate roles={['ACCOUNTANT']}><RolePortalLayout /></Gate>}>
            <Route index element={<Fees readOnly />} />
            <Route path="receipts" element={<Receipts readOnly />} />
          </Route>
          <Route path="/parent" element={<Gate roles={['PARENT']}><RolePortalLayout /></Gate>}>
            <Route index element={<ParentPortal />} />
          </Route>
          <Route element={<Gate roles={['ADMIN', 'PRINCIPAL']}><Layout /></Gate>}>
            <Route index element={<Dashboard />} />
            <Route path="admissions" element={<Admissions />} />
            <Route path="faculty" element={<Faculty />} />
            <Route path="accounts" element={<Accounts />} />
            <Route path="structure" element={<Structure />} />
            <Route path="fees" element={<Fees />} />
            <Route path="notices" element={<Notices />} />
            <Route path="approvals" element={<Leaves />} />
            <Route path="reports" element={<Reports />} />
            <Route path="activity" element={<Activity />} />
            <Route path="modules" element={<Modules />} />
            <Route path="attendance" element={<Attendance />} />
            <Route path="exams" element={<Exams />} />
            <Route path="assignments" element={<Assignments />} />
            <Route path="timetable" element={<Timetable />} />
            <Route path="receipts" element={<Receipts />} />
            <Route path="counter-billing" element={<CounterBilling />} />
            <Route path="next-year-fees" element={<NextYearFees />} />
            <Route path="expense" element={<Expense />} />
            <Route path="scholarship" element={<Scholarship />} />
            <Route path="calendar" element={<Calendar />} />
            <Route path="materials" element={<Materials />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="parent-links" element={<ParentLinks />} />
            <Route path="documents" element={<Documents />} />
            <Route path="school" element={<School />} />
            <Route path="inventory" element={<Inventory />} />
            <Route path="transport" element={<Transport />} />
            <Route path="library" element={<Library />} />
            <Route path="settings" element={<Settings />} />
            <Route path="pta" element={<Pta />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
