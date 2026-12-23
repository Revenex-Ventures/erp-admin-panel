// Local tests for the admin-accounts handler. Run: node --test core.test.mjs
// No network: every dependency is a stub recording calls and answering from fixtures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleAdminRequest } from './core.mjs';

const ME = { id: '11111111-1111-1111-1111-111111111111', school_id: 'schoolA', session_id: 'sess1', role: 'PRINCIPAL', name: 'Principal A', email: 'p@a.test' };
const OTHER = { id: '22222222-2222-2222-2222-222222222222', school_id: 'schoolA', session_id: 'sess1', role: 'TEACHER', name: 'Teach', email: 't@a.test' };
const NEW = '33333333-3333-3333-3333-333333333333';

function makeDeps(overrides = {}) {
  const calls = [];
  const deps = {
    enabled: true,
    authUser: async () => ({ id: ME.id }),
    admin: async (path, method = 'GET', body) => {
      calls.push({ kind: 'admin', path, method, body });
      if (path === '/users' && method === 'POST') return { id: '33333333-3333-3333-3333-333333333333' };
      if (path.startsWith('/users?')) return { users: [{ id: ME.id }, { id: OTHER.id, banned_until: null }] };
      return {};
    },
    db: async (path, method = 'GET', body, prefer) => {
      calls.push({ kind: 'db', path, method, body, prefer });
      if (path === 'rpc/reserve_account_request' || path === 'rpc/set_account_access' || path === 'rpc/principal_recovery_actor_allowed') return true;
      if (path === 'rpc/principal_recovery_is_authority') return false;
      // PostgREST paths: single-row lookups start 'profiles?id=eq.<uuid>'; the
      // school-wide list starts 'profiles?school_id=eq.' (note: contains 'id=eq.').
      if (path.startsWith(`profiles?id=eq.${ME.id}`)) return [ME];
      if (path.startsWith(`profiles?id=eq.${OTHER.id}`)) return [OTHER];
      if (path.startsWith('profiles?id=eq.')) return []; // unknown or foreign-school user
      if (path.startsWith('profiles?')) return [ME, OTHER];
      if (path.startsWith('audit_logs?')) return []; // no recent actions: under the rate limit
      if (path.startsWith('sections?')) return path.includes('school_id=eq.schoolA') && path.includes('id=eq.sec_10_a') ? [{ id: 'sec_10_a', class_id: 'class_10', division: 'A' }] : [];
      if (path.startsWith('classes?')) return [{ id: 'class_10', grade: '10' }];
      if (path.startsWith('students?') && method === 'GET') {
        if (!path.includes('school_id=eq.schoolA')) return [];
        if (path.includes('stu_taken')) return [{ id: 'stu_taken', profile_id: 'someone' }];
        if (path.includes('stu_foreign')) return [];
        if (path.includes('id=in.')) return [{ id: 'stu_1' }];
        return [{ id: 'stu_1', profile_id: null }];
      }
      if (path.startsWith('students?') && method === 'PATCH' && path.includes('profile_id=is.null')) {
        return [{ id: 'stu_1', profile_id: body.profile_id }];
      }
      return method === 'GET' ? [] : {};
    },
    ...overrides,
  };
  return { deps, calls };
}

// Unsigned JWT-shaped bearer; signature checking is GoTrue's job (deps.authUser).
const jwt = (claims) => `Bearer ${Buffer.from('{}').toString('base64url')}.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.sig`;
const AAL2 = jwt({ sub: ME.id, aal: 'aal2' });

function req(body, bearer = AAL2) {
  return new Request('https://fn.test', {
    method: 'POST',
    headers: bearer ? { authorization: bearer, 'content-type': 'application/json' } : { 'content-type': 'application/json' },
    body: body == null ? '' : JSON.stringify(body),
  });
}

test('rejects non-POST', async () => {
  const { deps } = makeDeps();
  const res = await handleAdminRequest(new Request('https://fn.test', { method: 'GET' }), deps);
  assert.equal(res.status, 405);
});

test('invitation provisions school links without returning a password', async () => {
  const { deps, calls } = makeDeps();
  deps.invite = async (email) => {
    assert.equal(email, 'invited@example.test');
    assert.ok(calls.some(call => call.path === 'parent_student_links' && call.method === 'POST'));
    return { id: '33333333-3333-3333-3333-333333333333' };
  };
  const response = await handleAdminRequest(req({ action: 'invite', role: 'PARENT', name: 'Invited Parent', email: 'invited@example.test', student_ids: ['stu_1'] }), deps);
  assert.equal(response.status, 200);
  const body = await response.json(); assert.equal(body.invited, true); assert.equal(body.temporary_password, undefined);
  assert.ok(calls.some(call => call.path === 'profiles' && call.method === 'POST'));
  assert.ok(calls.some(call => call.path === 'parent_student_links' && call.method === 'POST'));
  const created = calls.find(call => call.path === '/users' && call.method === 'POST');
  assert.deepEqual(created.body, {
    email: 'invited@example.test', email_confirm: false, app_metadata: { revenex_invitation: true },
  });
});

test('invitation refuses cross-school links before invoking email delivery', async () => {
  let sent = false;
  const { deps } = makeDeps({ invite: async () => { sent = true; return {}; } });
  const response = await handleAdminRequest(req({ action: 'invite', role: 'PARENT', name: 'Invited Parent', email: 'invited@example.test', student_ids: ['stu_foreign'] }), deps);
  assert.equal(response.status, 400); assert.equal(sent, false);
});

test('student provisioning confirms the linked row and reports a concurrent claim', async () => {
  const action = { action: 'create', role: 'STUDENT', name: 'Synthetic Student', email: 'student@example.test', student_id: 'stu_1' };
  const { deps, calls } = makeDeps();
  const linked = await handleAdminRequest(req(action), deps);
  assert.equal(linked.status, 200);
  assert.deepEqual((await linked.json()).linked, { student_id: 'stu_1' });
  assert.ok(calls.some(call => call.path.includes('profile_id=is.null') && call.prefer === 'return=representation'));

  calls.length = 0;
  const original = deps.db;
  deps.db = (path, ...args) => path.includes('profile_id=is.null') ? [] : original(path, ...args);
  const conflict = await handleAdminRequest(req(action), deps);
  assert.equal(conflict.status, 409);
  assert.ok(calls.some(call => call.path.includes(`profile_id=eq.${NEW}`) && call.body?.profile_id === null));
  assert.ok(calls.some(call => call.path === `/users/${NEW}` && call.method === 'DELETE'));
  assert.ok(!calls.some(call => call.body?.action === 'create_account'));
});

test('unconfirmed delivery retains the provisioned profile and does not delete an Auth identity', async () => {
  const { deps, calls } = makeDeps({ invite: async () => { throw new Error('provider timeout'); } });
  const response = await handleAdminRequest(req({ action: 'invite', role: 'ACCOUNTANT', name: 'Office User', email: 'office@example.test' }), deps);
  assert.equal(response.status, 200);
  const result = await response.json();
  assert.equal(result.invited, false);
  assert.ok(result.user_id);
  assert.ok(calls.some(call => call.path === 'profiles' && call.method === 'POST'));
  assert.ok(!calls.some(call => call.method === 'DELETE'));
  assert.ok(calls.some(call => call.body?.action === 'invitation_delivery_unconfirmed'));
});

test('a duplicate Auth identity cannot be invited, linked or deleted as part of provisioning', async () => {
  let sent = false;
  const { deps, calls } = makeDeps({
    admin: async () => { throw new Error('existing Auth identity'); },
    invite: async () => { sent = true; },
  });
  const response = await handleAdminRequest(req({ action: 'invite', role: 'ACCOUNTANT', name: 'Office User', email: 'office@example.test' }), deps);
  assert.equal(response.status, 500);
  assert.ok(!sent);
  assert.ok(!calls.some(call => call.path === 'profiles' && call.method === 'POST'));
  assert.ok(!calls.some(call => call.method === 'DELETE'));
});

test('resend uses identity and scope checks and never provisions a second account', async () => {
  let sends = 0;
  let identity = { id: OTHER.id, email: OTHER.email, app_metadata: { revenex_invitation: true } };
  const { deps, calls } = makeDeps({
    admin: async (path, method = 'GET') => {
      assert.equal(path, `/users/${OTHER.id}`);
      assert.equal(method, 'GET');
      return identity;
    },
    invite: async (email) => {
      assert.equal(email, OTHER.email);
      sends++;
      return identity;
    },
  });
  const action = { action: 'resend_invitation', user_id: OTHER.id };
  assert.equal((await handleAdminRequest(req({ ...action, user_id: '99999999-9999-9999-9999-999999999999' }), deps)).status, 404);
  assert.equal((await handleAdminRequest(req(action, jwt({ sub: ME.id, aal: 'aal1' })), deps)).status, 403);
  const response = await handleAdminRequest(req(action), deps);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).invited, true);
  assert.ok(calls.some(call => call.body?.action === 'resend_invitation'));
  identity = { ...identity, email_confirmed_at: '2026-12-13T12:00:00Z' };
  assert.equal((await handleAdminRequest(req(action), deps)).status, 409);
  identity = { ...identity, email: 'other@example.test' };
  assert.equal((await handleAdminRequest(req(action), deps)).status, 409);
  assert.equal(sends, 1);
});

test('rejects when server is not configured', async () => {
  const { deps } = makeDeps({ enabled: false });
  const res = await handleAdminRequest(req({ action: 'list' }), deps);
  assert.equal(res.status, 503);
});

test('rejects missing and bad bearer tokens', async () => {
  const { deps } = makeDeps();
  assert.equal((await handleAdminRequest(req({ action: 'list' }, null), deps)).status, 401);
  assert.equal((await handleAdminRequest(req({ action: 'list' }, 'Bearer x'), deps)).status, 401);
  const { deps: dead } = makeDeps({ authUser: async () => null });
  assert.equal((await handleAdminRequest(req({ action: 'list' }), dead)).status, 401);
});

test('rejects callers who are not principal or admin', async () => {
  const teacherCaller = { ...ME, id: OTHER.id, role: 'TEACHER' };
  const { deps } = makeDeps({
    authUser: async () => ({ id: OTHER.id }),
    db: async (path) => (path.startsWith('profiles?id=eq.') ? [teacherCaller] : []),
  });
  const res = await handleAdminRequest(req({ action: 'list' }), deps);
  assert.equal(res.status, 403);
});

test('rejects malformed requests and unknown fields', async () => {
  const { deps } = makeDeps();
  assert.equal((await handleAdminRequest(req(null), deps)).status, 400);
  assert.equal((await handleAdminRequest(req({ action: 'nuke' }), deps)).status, 400);
  assert.equal((await handleAdminRequest(req({ action: 'list', extra: true }), deps)).status, 400);
});

test('create validates role, name, email and password', async () => {
  const { deps } = makeDeps();
  const bad = [
    { action: 'create', role: 'PRINCIPAL', name: 'Valid Name', email: 'v@a.test' },
    { action: 'create', role: 'TEACHER', name: 'No', email: 'v@a.test' },
    { action: 'create', role: 'TEACHER', name: 'Valid Name', email: 'not-an-email' },
    { action: 'create', role: 'TEACHER', name: 'Valid Name', email: 'v@a.test', password: 'short' },
    { action: 'create', role: 'ACCOUNTANT', name: 'Valid Name', email: 'v@a.test', student_id: 'stu_1' },
  ];
  for (const b of bad) {
    assert.equal((await handleAdminRequest(req(b), deps)).status, 400, JSON.stringify(b));
  }
});

test('create teacher binds to caller school/session, links sections, audits', async () => {
  const { deps, calls } = makeDeps();
  const res = await handleAdminRequest(req({
    action: 'create', role: 'TEACHER', name: 'New Teacher', email: 'new@a.test',
    teacher: { department: 'Science', designation: 'Teacher' },
    section_ids: ['sec_10_a'],
  }), deps);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.user_id, '33333333-3333-3333-3333-333333333333');
  assert.match(body.login_id, /^T[A-F0-9]{24}$/);
  const login = calls.find((c) => c.path === 'account_login_ids' && c.method === 'POST');
  assert.equal(login.body.login_id, body.login_id);
  assert.equal(login.body.school_id, 'schoolA');
  assert.ok(body.temporary_password.length >= 8);
  const profile = calls.find((c) => c.kind === 'db' && c.path === 'profiles' && c.method === 'POST');
  assert.equal(profile.body.school_id, 'schoolA');
  assert.equal(profile.body.session_id, 'sess1');
  const st = calls.find((c) => c.kind === 'db' && c.path === 'section_teachers' && c.method === 'POST');
  assert.ok(st, 'section assignment written');
  assert.equal(st.body.school_id, 'schoolA');
  const audit = calls.find((c) => c.kind === 'db' && c.path === 'audit_logs' && c.method === 'POST');
  assert.equal(audit.body.action, 'create_account');
  assert.equal(audit.body.school_id, 'schoolA');
});

test('create parent links the student within the caller scope', async () => {
  const { deps, calls } = makeDeps();
  const res = await handleAdminRequest(req({
    action: 'create', role: 'PARENT', name: 'New Parent', email: 'parent@a.test', student_ids: ['stu_1'],
  }), deps);
  assert.equal(res.status, 200);
  const link = calls.find((c) => c.kind === 'db' && c.path === 'parent_student_links' && c.method === 'POST');
  assert.ok(link, 'parent link written');
  assert.equal(link.body.student_id, 'stu_1');
  assert.equal(link.body.school_id, 'schoolA');
});

test('rolls back the auth user if the profile insert fails', async () => {
  const { deps, calls } = makeDeps({
    db: async (path, method = 'GET') => {
      if (path === 'rpc/reserve_account_request') return true;
      if (path.startsWith('profiles?')) return [ME];
      if (path.startsWith('audit_logs?')) return [];
      if (path === 'profiles' && method === 'POST') throw new Error('db down');
      return {};
    },
  });
  const res = await handleAdminRequest(req({ action: 'create', role: 'ACCOUNTANT', name: 'New Acc', email: 'a@a.test' }), deps);
  assert.equal(res.status, 500);
  const del = calls.find((c) => c.kind === 'admin' && c.method === 'DELETE');
  assert.ok(del, 'orphaned auth user deleted');
});

test('cannot target accounts outside the caller school or self', async () => {
  const { deps } = makeDeps();
  const foreign = await handleAdminRequest(req({ action: 'reset_password', user_id: '99999999-9999-9999-9999-999999999999' }), deps);
  assert.equal(foreign.status, 404);
  const self = await handleAdminRequest(req({ action: 'reset_password', user_id: ME.id }), deps);
  assert.equal(self.status, 409);
  const notUuid = await handleAdminRequest(req({ action: 'reset_password', user_id: 'abc' }), deps);
  assert.equal(notUuid.status, 400);
});

test('reset password and deactivate act on a same-school target and audit', async () => {
  const { deps, calls } = makeDeps();
  const res = await handleAdminRequest(req({ action: 'reset_password', user_id: OTHER.id }), deps);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.temporary_password);
  const put = calls.find((c) => c.kind === 'admin' && c.method === 'PUT');
  assert.equal(put.path, `/users/${OTHER.id}`);

  const res2 = await handleAdminRequest(req({ action: 'set_active', user_id: OTHER.id, active: false }), deps);
  assert.equal(res2.status, 200);
  const ban = calls.filter((c) => c.kind === 'admin' && c.method === 'PUT').at(-1);
  assert.equal(ban.body.ban_duration, '876000h');
  const audits = calls.filter((c) => c.kind === 'db' && c.path === 'audit_logs' && c.method === 'POST');
  assert.deepEqual(audits.map((a) => a.body.action), ['reset_password']);
  assert.ok(calls.some(call => call.path === 'rpc/set_account_access' && call.body.p_active === false));
});

test('rate limits after 100 account changes in an hour', async () => {
  const { deps } = makeDeps({
    db: async (path) => {
      if (path === 'rpc/reserve_account_request') return false;
      if (path.startsWith('profiles?')) return [ME];
      if (path.startsWith('audit_logs?')) return Array.from({ length: 100 }, (_, i) => ({ id: `a${i}` }));
      return [];
    },
  });
  const res = await handleAdminRequest(req({ action: 'reset_password', user_id: OTHER.id }), deps);
  assert.equal(res.status, 429);
});

test('list returns same-school accounts with active flags only', async () => {
  const { deps } = makeDeps();
  const res = await handleAdminRequest(req({ action: 'list' }), deps);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.accounts.length, 2);
  assert.ok(body.accounts.every((a) => typeof a.active === 'boolean'));
});

test('set_active rejects deactivating the last active administrator', async () => {
  const { deps } = makeDeps({
    db: async (path, method = 'GET') => {
      if (path === 'rpc/reserve_account_request' || path === 'rpc/set_account_access' || path === 'rpc/principal_recovery_actor_allowed') return true;
      if (path === 'rpc/principal_recovery_is_authority') return false;
      if (path.startsWith(`profiles?id=eq.${ME.id}`)) return [ME];
      if (path.startsWith(`profiles?id=eq.${OTHER.id}`)) return [{ ...OTHER, role: 'ADMIN' }];
      if (path.startsWith('profiles?school_id=eq.schoolA&role=in.')) return []; // no other active admins
      if (path.startsWith('audit_logs?')) return [];
      return method === 'GET' ? [] : {};
    },
  });
  // caller is ME (principal); target is OTHER (the only OTHER admin? no - ME also admin) -> need target=admin and no others besides target
  const res = await handleAdminRequest(req({ action: 'set_active', user_id: OTHER.id, active: false }), deps);
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.match(body.message, /only active administrator/);
});

test('set_active allows deactivating an admin when another stays active', async () => {
  const { deps } = makeDeps({
    db: async (path, method = 'GET') => {
      if (path === 'rpc/reserve_account_request' || path === 'rpc/set_account_access' || path === 'rpc/principal_recovery_actor_allowed') return true;
      if (path === 'rpc/principal_recovery_is_authority') return false;
      if (path.startsWith(`profiles?id=eq.${ME.id}`)) return [ME];
      if (path.startsWith(`profiles?id=eq.${OTHER.id}`)) return [{ ...OTHER, role: 'ADMIN' }];
      if (path.startsWith('profiles?school_id=eq.schoolA&role=in.')) return [{ id: ME.id }]; // caller remains active
      if (path.startsWith('audit_logs?')) return [];
      return method === 'GET' ? [] : {};
    },
  });
  const res = await handleAdminRequest(req({ action: 'set_active', user_id: OTHER.id, active: false }), deps);
  assert.equal(res.status, 200);
});

test('deactivated caller with a live token is refused', async () => {
  const { deps, calls } = makeDeps({
    db: async (path, method = 'GET') => {
      if (path.startsWith(`profiles?id=eq.${ME.id}`)) return [{ ...ME, deactivated_at: '2026-01-01T00:00:00Z' }];
      return method === 'GET' ? [] : {};
    },
  });
  for (const body of [{ action: 'list' }, { action: 'create', role: 'TEACHER', name: 'New Teacher', email: 'n@a.test' }, { action: 'reset_password', user_id: OTHER.id }, { action: 'set_active', user_id: OTHER.id, active: false }]) {
    const res = await handleAdminRequest(req(body), deps);
    assert.equal(res.status, 403, body.action);
  }
  assert.equal(calls.filter((c) => c.kind === 'admin').length, 0, 'no auth-admin call made');
});

test('create rejects foreign or unknown students and sections without creating anything', async () => {
  const { deps, calls } = makeDeps();
  const cases = [
    { action: 'create', role: 'PARENT', name: 'New Parent', email: 'p1@a.test', student_ids: ['stu_foreign'] },
    { action: 'create', role: 'PARENT', name: 'New Parent', email: 'p2@a.test', student_ids: ['stu_1', 'stu_foreign'] },
    { action: 'create', role: 'STUDENT', name: 'New Student', email: 's1@a.test', student_id: 'stu_foreign' },
    { action: 'create', role: 'TEACHER', name: 'New Teacher', email: 't1@a.test', section_ids: ['sec_unknown'] },
  ];
  for (const body of cases) {
    const res = await handleAdminRequest(req(body), deps);
    assert.equal(res.status, 400, JSON.stringify(body));
  }
  assert.equal(calls.filter((c) => c.kind === 'admin' && c.method === 'POST').length, 0, 'no auth user created');
  assert.equal(calls.filter((c) => c.kind === 'db' && c.method === 'POST' && !c.path.startsWith('rpc/')).length, 0, 'no school records written');
});

test('create rejects linking a student who already has a login', async () => {
  const { deps, calls } = makeDeps();
  const res = await handleAdminRequest(req({ action: 'create', role: 'STUDENT', name: 'New Student', email: 's@a.test', student_id: 'stu_taken' }), deps);
  assert.equal(res.status, 409);
  assert.equal(calls.filter((c) => c.kind === 'admin').length, 0);
});

test('create rejects link fields that do not fit the role', async () => {
  const { deps } = makeDeps();
  const bad = [
    { action: 'create', role: 'TEACHER', name: 'New Teacher', email: 'a@a.test', student_ids: ['stu_1'] },
    { action: 'create', role: 'PARENT', name: 'New Parent', email: 'b@a.test', section_ids: ['sec_10_a'] },
    { action: 'create', role: 'PARENT', name: 'New Parent', email: 'c@a.test', student_ids: Array.from({ length: 13 }, (_, i) => `s${i}`) },
  ];
  for (const b of bad) assert.equal((await handleAdminRequest(req(b), deps)).status, 400, JSON.stringify(b));
});

test('failure while linking undoes teacher, section and profile rows and the auth user', async () => {
  const calls = [];
  const { deps } = makeDeps({
    admin: async (path, method = 'GET', body) => {
      calls.push({ kind: 'admin', path, method, body });
      if (path === '/users' && method === 'POST') return { id: '33333333-3333-3333-3333-333333333333' };
      return {};
    },
    db: async (path, method = 'GET', body) => {
      if (path === 'rpc/reserve_account_request') return true;
      calls.push({ kind: 'db', path, method, body });
      if (path.startsWith(`profiles?id=eq.${ME.id}`)) return [ME];
      if (path.startsWith('audit_logs?') && method === 'GET') return [];
      if (path.startsWith('sections?')) return [{ id: 'sec_10_a', class_id: 'class_10', division: 'A' }];
      if (path.startsWith('classes?')) return [{ id: 'class_10', grade: '10' }];
      if (path === 'audit_logs' && method === 'POST') throw new Error('audit down');
      return method === 'GET' ? [] : {};
    },
  });
  const res = await handleAdminRequest(req({
    action: 'create', role: 'TEACHER', name: 'New Teacher', email: 'new@a.test', teacher: { department: 'Sci' }, section_ids: ['sec_10_a'],
  }), deps);
  assert.equal(res.status, 500);
  const deletes = calls.filter((c) => c.kind === 'db' && c.method === 'DELETE').map((c) => c.path.split('?')[0]);
  assert.deepEqual(deletes, ['account_login_ids', 'section_teachers', 'teachers', 'profiles']);
  assert.ok(calls.find((c) => c.kind === 'admin' && c.method === 'DELETE'), 'auth user removed');
});

test('duplicate student ids collapse to one parent link', async () => {
  const { deps, calls } = makeDeps();
  const res = await handleAdminRequest(req({ action: 'create', role: 'PARENT', name: 'New Parent', email: 'pp@a.test', student_ids: ['stu_1', 'stu_1'] }), deps);
  assert.equal(res.status, 200);
  assert.equal(calls.filter((c) => c.path === 'parent_student_links' && c.method === 'POST').length, 1);
});

test('reactivation lifts the ban and clears deactivated_at', async () => {
  const { deps, calls } = makeDeps();
  const res = await handleAdminRequest(req({ action: 'set_active', user_id: OTHER.id, active: true }), deps);
  assert.equal(res.status, 200);
  const put = calls.filter((c) => c.kind === 'admin' && c.method === 'PUT').at(-1);
  assert.equal(put.body.ban_duration, '0s');
  const transition = calls.find((c) => c.path === 'rpc/set_account_access');
  assert.equal(transition.body.p_active, true);
  assert.equal(transition.body.p_aal, 'aal2');
});

test('requires a two-step-verified token even if an old configuration tries to switch it off', async () => {
  const { deps, calls } = makeDeps();
  const r1 = await handleAdminRequest(req({ action: 'list' }, jwt({ sub: ME.id, aal: 'aal1' })), deps);
  assert.equal(r1.status, 403);
  assert.match((await r1.json()).message, /Two-step verification/);
  assert.equal(calls.filter((c) => c.kind === 'admin').length, 0, 'no service-role call is made for an aal1 token');
  const r2 = await handleAdminRequest(req({ action: 'list' }, 'Bearer not-a-jwt-at-all'), deps);
  assert.equal(r2.status, 403);
  const r3 = await handleAdminRequest(req({ action: 'list' }), deps);
  assert.equal(r3.status, 200);
  const off = makeDeps({ requireMfa: false });
  const r4 = await handleAdminRequest(req({ action: 'list' }, jwt({ sub: ME.id, aal: 'aal1' })), off.deps);
  assert.equal(r4.status, 403);
});

test('reset_mfa removes every authenticator for a same-school account and audits', async () => {
  const factors = [{ id: 'factor-one', factor_type: 'totp' }, { id: 'factor-two', factor_type: 'totp' }];
  const { deps, calls } = makeDeps({
    admin: async (path, method = 'GET', body) => {
      calls.push({ kind: 'admin', path, method, body });
      if (path === `/users/${OTHER.id}/factors`) return factors;
      return {};
    },
  });
  const res = await handleAdminRequest(req({ action: 'reset_mfa', user_id: OTHER.id }), deps);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.removed_factors, 2);
  const deletes = calls.filter((c) => c.kind === 'admin' && c.method === 'DELETE').map((c) => c.path);
  assert.deepEqual(deletes, [`/users/${OTHER.id}/factors/factor-one`, `/users/${OTHER.id}/factors/factor-two`]);
  const audit = calls.find((c) => c.kind === 'db' && c.path === 'audit_logs' && c.method === 'POST');
  assert.equal(audit.body.action, 'reset_mfa');
  assert.equal(audit.body.record_id, OTHER.id);
});

test('reset_mfa is a no-op with zero authenticators and still audits', async () => {
  const { deps, calls } = makeDeps({
    admin: async (path, method = 'GET', body) => {
      calls.push({ kind: 'admin', path, method, body });
      if (path === `/users/${OTHER.id}/factors`) return [];
      return {};
    },
  });
  const res = await handleAdminRequest(req({ action: 'reset_mfa', user_id: OTHER.id }), deps);
  assert.equal(res.status, 200);
  assert.equal((await res.json()).removed_factors, 0);
  assert.equal(calls.filter((c) => c.kind === 'admin' && c.method === 'DELETE').length, 0);
  assert.ok(calls.some((c) => c.kind === 'db' && c.path === 'audit_logs' && c.method === 'POST'));
});

test('reset_mfa refuses a self-target and a foreign account', async () => {
  const { deps } = makeDeps();
  assert.equal((await handleAdminRequest(req({ action: 'reset_mfa', user_id: ME.id }), deps)).status, 409);
  assert.equal((await handleAdminRequest(req({ action: 'reset_mfa', user_id: '99999999-9999-9999-9999-999999999999' }), deps)).status, 404);
});

test('failed compensation reports reconciliation instead of hiding an orphaned identity', async () => {
 const { deps } = makeDeps();
 const originalDb = deps.db;
 deps.db = async (path, method, body) => {
  if (path === 'profiles' && method === 'POST') throw new Error('profile setup failed');
  return originalDb(path, method, body);
 };
 const originalAdmin = deps.admin;
 deps.admin = async (path, method, body) => {
  if (method === 'DELETE') throw new Error('private provider detail');
  return originalAdmin(path, method, body);
 };
 const response = await handleAdminRequest(req({ action: 'create', role: 'TEACHER', name: 'Test Teacher', email: 'teacher@example.test' }), deps);
 assert.equal(response.status, 503);
 const text = await response.text(); assert.match(text, /reconcile/); assert.ok(!text.includes('private'));
});

test('recovery authorities cannot be taken over through ordinary school account administration', async () => {
  const { deps } = makeDeps();
  const original = deps.db;
  deps.db = async (path, ...args) => {
    if (path === 'rpc/principal_recovery_is_authority') return true;
    if (path.startsWith(`profiles?id=eq.${OTHER.id}`)) return [{ ...OTHER, role: 'ADMIN' }];
    return original(path, ...args);
  };
  deps.admin = async () => assert.fail('No administrative Auth operation may run');
  for (const action of ['reset_password', 'reset_mfa', 'set_active']) {
    const result = await handleAdminRequest(req({ action, user_id: OTHER.id,
      ...(action === 'set_active' ? { active: false } : {}),
    }), deps);
    assert.equal(result.status, 403);
  }
});

test('legacy reset cannot remove Principal authenticators', async () => {
  const { deps } = makeDeps();
  const original = deps.db;
  deps.db = async (path, ...args) => path.startsWith(`profiles?id=eq.${OTHER.id}`)
    ? [{ ...OTHER, role: 'PRINCIPAL' }] : original(path, ...args);
  deps.admin = async () => assert.fail('Legacy reset must not call Auth for a Principal');
  assert.equal((await handleAdminRequest(req({ action: 'reset_mfa', user_id: OTHER.id }), deps)).status, 403);
});
