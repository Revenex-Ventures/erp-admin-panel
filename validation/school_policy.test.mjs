// School policy RPC (migration 23). Run: node validation/school_policy.test.mjs
import { bootstrap, IDS, SCHOOL, check, rejectsWith, finish } from './lib/harness.mjs';

const { db, asUser } = await bootstrap();
const save = (uid, policy) => asUser(uid, `select public.save_school_policy($1::jsonb) as r`, [JSON.stringify(policy)]).then((r) => r[0].r);
const stored = async () => (await db.query(`select payload from public.school_profile where school_id=$1`, [SCHOOL])).rows[0]?.payload;

await db.query(`insert into public.school_profile(school_id,payload) values ($1,'{"address":"1 Main Road","phone":"123"}') on conflict (school_id) do update set payload=excluded.payload`, [SCHOOL]);

const r = await save(IDS.admin, { photoRequired: true, domicileMode: 'required', capacityMode: 'enforce', sectionCapacity: 40, admissionPrefix: 'GW-26' });
check(r.photoRequired === true && r.domicileMode === 'REQUIRED' && r.capacityMode === 'ENFORCE' && r.sectionCapacity === 40 && r.admissionPrefix === 'GW-26', 'policy saved and returned normalized');
const p1 = await stored();
check(p1.address === '1 Main Road' && p1.phone === '123' && p1.policy.sectionCapacity === 40, 'other profile fields are kept');
const r2 = await save(IDS.admin, { capacityMode: 'WARN' });
check(r2.capacityMode === 'WARN' && r2.photoRequired === true && r2.sectionCapacity === 40, 'a partial save keeps earlier policy values');
check((await db.query(`select 1 from public.audit_logs where table_name='school_profile' and record_id=$1`, [SCHOOL])).rows.length >= 1, 'policy change is audited');

for (const [bad, label] of [
  [{ photoRequired: 'yes' }, 'non-boolean photoRequired'], [{ domicileMode: 'MAYBE' }, 'bad domicileMode'], [{ capacityMode: 'HARD' }, 'bad capacityMode'],
  [{ sectionCapacity: -1 }, 'negative capacity'], [{ sectionCapacity: '40' }, 'text capacity'], [{ sectionCapacity: 1000 }, 'capacity above 999'],
  [{ admissionPrefix: 'bad prefix!' }, 'prefix with symbols'], [{ admissionPrefix: '' }, 'empty prefix'], [{ other: 1 }, 'unknown key'],
]) await rejectsWith(save(IDS.admin, bad), '23514', `rejects ${label}`);
await rejectsWith(save(IDS.admin, []), '23514', 'rejects a non-object');
await rejectsWith(save(IDS.teacher, { photoRequired: false }), '42501', 'teacher cannot change policy');
await rejectsWith(save(IDS.parent, { photoRequired: false }), '42501', 'parent cannot change policy');
await db.query('update public.profiles set deactivated_at=now() where id=$1', [IDS.admin]);
await rejectsWith(save(IDS.admin, { photoRequired: false }), '42501', 'deactivated admin cannot change policy');
await db.query('update public.profiles set deactivated_at=null where id=$1', [IDS.admin]);
check((await stored()).policy.photoRequired === true, 'refused calls changed nothing');

// a school without a profile row gets one
await db.query(`delete from public.school_profile where school_id=$1`, [SCHOOL]);
const r3 = await save(IDS.admin, { admissionPrefix: 'NEW' });
check(r3.admissionPrefix === 'NEW' && r3.domicileMode === 'OPTIONAL' && r3.capacityMode === 'WARN', 'first save creates the profile row with defaults for the rest');
finish('School policy test');
