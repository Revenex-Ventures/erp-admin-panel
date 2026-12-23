import { bootstrap, IDS, check, rejectsWith, finish } from './lib/harness.mjs';
const { db, asUser } = await bootstrap();
async function service(sql, args = []) {
 await db.exec('begin; set local role service_role');
 try { const result = await db.query(sql, args); await db.exec('commit'); return result.rows; }
 catch (error) { await db.exec('rollback'); throw error; }
}
const active = (actor, target, value, aal = 'aal2') => service('select public.set_account_access($1,$2,$3,$4) r', [actor, target, value, aal]);
await rejectsWith(active(IDS.admin, IDS.teacher, false, 'aal1'), '42501', 'service role cannot waive original admin MFA');
await rejectsWith(active(IDS.admin, IDS.admin, false), '42501', 'self-deactivation is rejected atomically');
await rejectsWith(active(IDS.teacher, IDS.parent, false), '42501', 'teacher cannot use an administrative actor context');
await rejectsWith(asUser(IDS.admin, 'select public.set_account_access($1,$2,false,\'aal2\')', [IDS.admin, IDS.teacher]), '42501', 'clients cannot forge service-only account context');
await asUser(IDS.teacher, "select public.register_push_device('lifecycle','ANDROID','com.revenex.erp','lifecycle-token-12345678901234567890')");
check((await active(IDS.admin, IDS.teacher, false))[0].r === true, 'admin deactivates same-school account');
check((await asUser(IDS.teacher, 'select count(*)::int n from public.students'))[0].n === 0, 'old issued token loses school data access');
check((await db.query('select revoked_at from public.push_devices where user_id=$1', [IDS.teacher])).rows[0].revoked_at !== null, 'deactivation revokes active push devices');
check((await active(IDS.admin, IDS.teacher, false))[0].r === false, 'repeated deactivation is idempotent');
check((await db.query("select count(*)::int n from public.audit_logs where action='deactivate_account' and record_id=$1", [IDS.teacher])).rows[0].n === 1, 'transition audit is committed exactly once');
await active(IDS.admin, IDS.teacher, true);
check((await asUser(IDS.teacher, 'select count(*)::int n from public.students'))[0].n > 0, 'reactivation restores authorized data reads');
for (let i = 0; i < 100; i += 1) check((await service('select public.reserve_account_request($1) r', [IDS.admin]))[0].r, `atomic quota request ${i + 1}`);
check((await service('select public.reserve_account_request($1) r', [IDS.admin]))[0].r === false, '101st account request is refused');
await rejectsWith(asUser(IDS.parent, 'select public.reserve_account_request($1)', [IDS.admin]), '42501', 'parent cannot reserve or manipulate another actor quota');
finish('account lifecycle');
