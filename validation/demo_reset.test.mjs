// Demo reset safety. Run: node validation/demo_reset.test.mjs
import { readFile } from 'node:fs/promises';
import { bootstrap, check, finish } from './lib/harness.mjs';
import { checkGuards } from '../scripts/demo-reset.mjs';

// ---- 1. wrapper guards (pure function, no database)
const good = { APP_ENV: 'demo', DEMO_DATABASE_URL: 'postgres://u:p@db.demo.example.co:5432/postgres', DEMO_ALLOWED_HOSTS: 'db.demo.example.co' };
const args = ['--confirm', 'db.demo.example.co'];
check(checkGuards(good, args).ok, 'guards pass for a fully confirmed demo target');
check(!checkGuards({ ...good, APP_ENV: 'production' }, args).ok, 'refuses APP_ENV=production');
check(!checkGuards({ ...good, APP_ENV: undefined }, args).ok, 'refuses a missing APP_ENV');
check(!checkGuards({ ...good, APP_ENV: 'Demo' }, args).ok, 'APP_ENV must match exactly');
check(!checkGuards({ ...good, NODE_ENV: 'production' }, args).ok, 'refuses NODE_ENV=production');
check(!checkGuards({ ...good, DEMO_ALLOWED_HOSTS: '' }, args).ok, 'refuses an empty allow list');
check(!checkGuards({ ...good, DEMO_ALLOWED_HOSTS: 'db.other.co' }, args).ok, 'refuses a host that is not allowed');
check(!checkGuards({ ...good, PRODUCTION_DB_HOSTS: 'db.demo.example.co' }, args).ok, 'refuses a host on the production deny list');
check(!checkGuards(good, []).ok, 'refuses without --confirm');
check(!checkGuards(good, ['--confirm', 'db.wrong.co']).ok, 'refuses a wrong --confirm host');
check(!checkGuards({ ...good, DEMO_DATABASE_URL: 'not a url' }, args).ok, 'refuses an invalid URL');
check(!JSON.stringify(checkGuards({ ...good, APP_ENV: 'x' }, args)).includes('u:p'), 'messages never contain the connection credentials');

// ---- 2. SQL guard and behaviour
const { db } = await bootstrap();
const seed = await readFile('supabase/seed.sql', 'utf8');
const reset = await readFile('supabase/demo_reset.sql', 'utf8');
await db.exec(seed);
const count = async (sql, p = []) => Number((await db.query(sql, p)).rows[0].c);

// Android's own seed created a school that is not a demo school: reset must refuse.
check(await count(`select count(*) c from public.schools where id not like 'school_demo\\_%' escape '\\'`) > 0, 'precondition: the database also holds a non-demo school');
let refused = false;
try { await db.exec(reset); } catch (e) { refused = /DEMO RESET REFUSED/.test(e.message); }
await db.exec('rollback');
check(refused, 'reset refuses when any non-demo school exists');
check(await count(`select count(*) c from public.schools where id like 'school_demo\\_%' escape '\\'`) === 2, 'refused reset deleted nothing');
check(await count(`select count(*) c from public.students where school_id='school_demo_01'`) === 3, 'demo students are still there');

// Remove the non-demo school, leaving a demo-only database, then reset.
const other = (await db.query(`select id from public.schools where id not like 'school_demo\\_%' escape '\\'`)).rows.map((r) => r.id);
await db.exec(`set session_replication_role = replica`);
for (const s of other) {
  const tabs = (await db.query(`select c.table_name from information_schema.columns c join information_schema.tables x on x.table_schema=c.table_schema and x.table_name=c.table_name and x.table_type='BASE TABLE' where c.table_schema='public' and c.column_name='school_id'`)).rows;
  for (const t of tabs) await db.query(`delete from public.${t.table_name} where school_id=$1`, [s]);
  await db.query(`delete from public.academic_sessions where school_id=$1`, [s]);
  await db.query(`delete from public.schools where id=$1`, [s]);
}
await db.exec(`set session_replication_role = origin`);
await db.exec(`delete from auth.users where id not in (select id from public.profiles)`);
await db.exec(reset);
check(await count(`select count(*) c from public.schools`) === 0, 'reset removes both demo schools');
for (const t of ['students', 'fee_records', 'profiles', 'expenses', 'notices', 'parent_student_links', 'admission_applications', 'audit_logs']) {
  check(await count(`select count(*) c from public.${t}`) === 0, `reset leaves no ${t} rows`);
}
check(await count(`select count(*) c from auth.users where email like '%@revenex.demo'`) === 0, 'reset removes the demo logins');
await db.exec(seed);
check(await count(`select count(*) c from public.students where school_id='school_demo_02'`) === 1, 'seeding again restores the demo data');
await db.exec(seed);
check(await count(`select count(*) c from public.schools`) === 2, 'seed is repeatable after a reset');
finish('Demo reset test');
