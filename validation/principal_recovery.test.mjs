import { check, rejectsWith, finish } from './lib/harness.mjs';
import { startPg, IDS, SCHOOL, SESSION } from './lib/pgharness.mjs';
import { handleAdminRequest } from '../supabase/functions/admin-accounts/core.mjs';

const { pool: db, asUser, stop } = await startPg();
const approver = '00000000-0000-0000-0000-000000000038';
const otherAdmin = '00000000-0000-0000-0000-000000000039';
const foreignPrincipal = '00000000-0000-0000-0000-000000000042';

try {
  for (const id of [approver, otherAdmin]) {
    await db.query('insert into auth.users(id,email) values ($1,$2)', [id, `${id}@synthetic.test`]);
    await db.query("insert into public.profiles(id,school_id,session_id,role,name,email) values ($1,$2,$3,'ADMIN','Synthetic admin',$4)",
      [id, SCHOOL, SESSION, `${id}@synthetic.test`]);
  }
  await db.query("insert into erp_private.principal_recovery_authorities values ($1,$2,'VERIFY'),($1,$3,'APPROVE')",
    [SCHOOL, IDS.admin, approver]);
  await db.query("insert into public.schools(id,name) values ('synthetic_recovery_school','Synthetic second school')");
  await db.query("insert into public.academic_sessions(id,school_id,name) values ('synthetic_recovery_year','synthetic_recovery_school','Synthetic year')");
  await db.query("insert into auth.users(id,email) values ($1,'principal@other.synthetic.test')",[foreignPrincipal]);
  await db.query(`insert into public.profiles(id,school_id,session_id,role,name,email)
    values ($1,'synthetic_recovery_school','synthetic_recovery_year','PRINCIPAL','Other School Principal','principal@other.synthetic.test')`,[foreignPrincipal]);
  const manage = async (actor, action, { target = null, caseId = null, proof = null, lease = null, aal = 'aal2' } = {}) => {
    const connection = await db.connect();
    try {
      await connection.query('begin; set local role service_role');
      const result = await connection.query('select public.principal_recovery_manage($1,$2,$3,$4,$5,$6,$7) value',
        [actor, aal, action, target, caseId, proof, lease]);
      await connection.query('commit');
      return result.rows[0].value;
    } catch (error) {
      await connection.query('rollback');
      throw error;
    } finally {
      connection.release();
    }
  };
  const start = () => manage(IDS.admin, 'start', { target: IDS.principal, proof: 'SYNTH_20261213' });
  await rejectsWith(manage(otherAdmin, 'list'), '42501', 'ordinary admin has no implicit recovery authority');
  await rejectsWith(manage(IDS.teacher, 'list'), '42501', 'teacher has no recovery authority');
  await rejectsWith(manage(IDS.principal, 'list'), '42501', 'Principal cannot open or approve their own recovery');
  await rejectsWith(manage(approver, 'list', { aal: 'aal1' }), '42501', 'an approver needs fresh MFA');
  await rejectsWith(asUser(IDS.admin, 'select public.principal_recovery_manage($1,$2,$3,null,null,null,null)', [IDS.admin, 'aal2', 'list']),
    '42501', 'authenticated callers cannot forge the service RPC actor');
  await rejectsWith(manage(IDS.admin, 'start', { target: foreignPrincipal, proof: 'SYNTH_FOREIGN' }), '42501',
    'a designated verifier cannot recover a Principal in another school');
  const rejected = await start();
  await rejectsWith(start(), '23514', 'duplicate open cases are rejected');
  await rejectsWith(manage(IDS.admin, 'claim', { caseId: rejected.id }), '42501', 'verifier cannot approve');
  check((await manage(approver, 'reject', { caseId: rejected.id })).state === 'REJECTED', 'approver can reject');
  await rejectsWith(manage(approver, 'claim', { caseId: rejected.id }), '23514', 'a rejected case cannot be replayed');

  const expired = await start();
  await db.query("update erp_private.principal_recovery_cases set expires_at=now()-interval '1 second' where id=$1", [expired.id]);
  check((await manage(approver, 'claim', { caseId: expired.id })).state === 'EXPIRED', 'expired approval window never claims');
  const contenders = await Promise.allSettled(Array.from({ length: 3 }, start));
  check(contenders.filter(x => x.status === 'fulfilled').length === 1, 'concurrent case creation allows one open recovery');
  const pending = contenders.find(x => x.status === 'fulfilled').value;
  const claims = await Promise.allSettled(Array.from({ length: 3 }, () => manage(approver, 'claim', { caseId: pending.id })));
  check(claims.filter(x => x.status === 'fulfilled').length === 1, 'parallel delivery attempts allow exactly one execution lease');
  const claim = claims.find(x => x.status === 'fulfilled').value;
  check(claim.state === 'APPLYING' && !!claim.lease, 'a second authorized administrator can claim recovery');
  check((await asUser(IDS.principal, 'select id from public.students')).length === 0,
    'the old Principal session loses direct RLS access while factor reset is in progress');
  check((await asUser(IDS.principal, 'select id from public.profiles where id=$1', [IDS.principal])).length === 1,
    'the Principal can still load their own role assignment');
  await rejectsWith(asUser(IDS.principal,
    "select public.save_catalog_record('events',null,$1::jsonb,'')",
    [JSON.stringify({ title: 'Synthetic protected event', date: '2026-12-13', startTime: '09:00' })]),
    '42501', 'security-definer catalog writes cannot bypass pending Principal recovery');
  await rejectsWith(manage(approver, 'complete', { caseId: pending.id, lease: rejected.id }), '23514',
    'a mismatched execution lease cannot finish recovery');
  check((await manage(approver, 'retry', { caseId: pending.id, lease: claim.lease })).state === 'APPLYING',
    'partial failure keeps school access locked');
  await db.query("update erp_private.principal_recovery_cases set lease_until=now()-interval '1 second' where id=$1", [pending.id]);
  const resumed = await manage(approver, 'claim', { caseId: pending.id });
  check(resumed.lease !== claim.lease, 'interrupted work resumes with a different lease');
  await rejectsWith(manage(approver, 'complete', { caseId: pending.id, lease: claim.lease }), '23514',
    'obsolete leases cannot finalize a retried recovery');
  check((await manage(approver, 'complete', { caseId: pending.id, lease: resumed.lease })).state === 'COMPLETE',
    'reconciled recovery completes');
  await rejectsWith(manage(approver, 'complete', { caseId: pending.id, lease: resumed.lease }), '23514', 'finalization cannot replay');
  await rejectsWith(start(), '23514', 'the daily target recovery limit is enforced');
  check((await asUser(IDS.principal, 'select id from public.students')).length === 0,
    'an older AAL2 token without a new issue timestamp cannot read school data');
  // Separate set_config from the query so a stable RLS helper uses the intended JWT.
  const readWithClaims = async (aal, factorTime, iat = factorTime) => {
    const connection = await db.connect();
    try {
      await connection.query('begin; set local role authenticated');
      await connection.query("select set_config('request.jwt.claim.sub',$1,true),set_config('request.jwt.claims',$2,true)",
        [IDS.principal, JSON.stringify({ aal, iat, amr: [{ method: 'mfa/totp', timestamp: factorTime }] })]);
      return (await connection.query('select count(*)::integer n from public.students')).rows[0].n;
    } finally {
      await connection.query('rollback');
      connection.release();
    }
  };
  const fresh = Math.floor(Date.now() / 1000) + 2;
  check(await readWithClaims('aal1', fresh) === 0, 'fresh password-only sign-in cannot access student data');
  check(await readWithClaims('aal2', fresh - 60, fresh) === 0, 'refreshing an old MFA session does not restore access');
  check(await readWithClaims('aal2', fresh) > 0, 'a fresh AAL2 session restores scoped access');
  check((await db.query("select count(*)::int n from public.audit_logs where table_name='principal_recovery_cases'")).rows[0].n === 9,
    'case creation, rejection, expiry, claims, retry and completion are audited');

  // Drive the actual handler against Postgres. Auth's transport is simulated, including
  // a remote deletion that succeeds before the caller sees a connection failure.
  await db.query("update erp_private.principal_recovery_cases set created_at=created_at-interval '2 days'");
  const throughEdge = await start();
  const firstFactor = '00000000-0000-0000-0000-000000000040';
  const secondFactor = '00000000-0000-0000-0000-000000000041';
  let factors = [{ id: firstFactor }, { id: secondFactor }];
  let dropFirstResponse = true;
  const deps = {
    enabled: true,
    authUser: async () => ({ id: approver }),
    async db(path, method, input) {
      if (path.startsWith('profiles?id=')) return (await db.query('select * from public.profiles where id=$1', [approver])).rows;
      if (path === 'rpc/reserve_account_request') return true;
      if (path === 'rpc/principal_recovery_manage') return manage(input.p_actor, input.p_action, {
        target: input.p_target, caseId: input.p_case, proof: input.p_evidence, lease: input.p_lease, aal: input.p_aal,
      });
      throw new Error('Unexpected endpoint');
    },
    async admin(path, method = 'GET') {
      if (method === 'GET') return { factors };
      const factor = path.split('/').at(-1);
      factors = factors.filter(x => x.id !== factor);
      if (dropFirstResponse) {
        dropFirstResponse = false;
        throw new Error('Synthetic lost response after deletion');
      }
      return { id: factor };
    },
  };
  const bearer = `Bearer e30.${Buffer.from(JSON.stringify({ sub: approver, aal: 'aal2' })).toString('base64url')}.stub`;
  const approve = () => handleAdminRequest(new Request('https://localhost/admin-accounts', {
    method: 'POST', headers: { authorization: bearer },
    body: JSON.stringify({ action: 'recovery_approve', case_id: throughEdge.id, attested: true }),
  }), deps);
  check((await approve()).status === 503 && factors.length === 1, 'a lost Auth deletion response leaves a retryable case');
  check((await readWithClaims('aal2', fresh)) === 0, 'partial remote factor removal keeps the Principal locked');
  await db.query("update erp_private.principal_recovery_cases set lease_until=now()-interval '1 second' where id=$1", [throughEdge.id]);
  const result = await approve();
  check(result.status === 200 && (await result.json()).state === 'COMPLETE' && factors.length === 0,
    'the same approver retries the remaining removals and finalizes only after confirming no factors remain');

} finally {
  await stop();
}
finish('Principal recovery');
