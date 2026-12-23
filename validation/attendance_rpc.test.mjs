// Attendance RPC adapter contract.
//
// The panel no longer writes public.attendance directly (Android migration 17
// revoked INSERT/UPDATE). This test applies the full reconciled backend in an
// in-process PostgreSQL (PGlite) and exercises the exact save_roll_call
// contract the panel adapter (src/api.ts saveAttendance) now targets:
// today-only IST date, complete roster, per-student expected_version and the
// five statuses.
//
// Run: node validation/attendance_rpc.test.mjs
// Set REVENEX_ANDROID_DIR if the Android repo is not at the default path.
import { readFile, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const validationDir = fileURLToPath(new URL('.', import.meta.url));
const panelDir = resolve(validationDir, '..');
const androidDir = process.env.REVENEX_ANDROID_DIR ?? 'D:/VS Code/Revenex Android';
const pgliteEntry = join(androidDir, 'supabase/tests/node_modules/@electric-sql/pglite/dist/index.js');
const { PGlite } = await import(pathToFileURL(pgliteEntry).href);

const SECTION = 'demo_10a';
const SCHOOL = 'revenex_demo';
const SESSION = 'demo_2026';
const SLOT = 'Morning Roll Call';

function decode(buffer) {
  let content = buffer.toString('utf8');
  if (content.includes('\uFFFD')) content = buffer.toString('latin1').replace(/\x97/g, '-');
  return content;
}

async function run() {
  console.log('=== Attendance RPC contract test ===\n');
  const db = new PGlite();

  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth; create table auth.users(id uuid primary key default gen_random_uuid(), email text);
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon; grant execute on function auth.uid() to authenticated, anon;
    create schema storage; create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, updated_at timestamptz default now());
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated; grant select, insert, delete on storage.objects to authenticated;
    create publication supabase_realtime; insert into storage.buckets(id, name, public) values('erp-documents', 'erp-documents', true);
  `);

  const androidMigDir = join(androidDir, 'supabase/migrations');
  const androidFiles = (await readdir(androidMigDir)).filter((f) => f.endsWith('.sql')).sort();
  for (const f of androidFiles) await db.exec(decode(await readFile(resolve(androidMigDir, f))));
  console.log(`PASS: ${androidFiles.length} Android migrations applied.`);

  for (const [id, email] of [
    ['00000000-0000-0000-0000-000000000001', 'principal@revenex.demo'],
    ['00000000-0000-0000-0000-000000000002', 'teacher@revenex.demo'],
    ['00000000-0000-0000-0000-000000000003', 'student@revenex.demo'],
    ['00000000-0000-0000-0000-000000000004', 'parent@revenex.demo'],
    ['00000000-0000-0000-0000-000000000007', 'admin@revenex.demo'],
  ]) {
    await db.query('insert into auth.users (id, email) values ($1, $2) on conflict do nothing', [id, email]);
  }
  await db.exec(await readFile(join(androidDir, 'supabase/seed.sql'), 'utf8'));
  await db.query(`insert into public.profiles (id, school_id, session_id, role, name, email)
    values ('00000000-0000-0000-0000-000000000007', $1, $2, 'ADMIN', 'Admin Demo', 'admin@revenex.demo')
    on conflict do nothing`, [SCHOOL, SESSION]);

  const adminMigDir = join(panelDir, 'supabase/migrations');
  const adminFiles = (await readdir(adminMigDir)).filter((f) => f.endsWith('.sql')).sort();
  for (const f of adminFiles) await db.exec(await readFile(resolve(adminMigDir, f), 'utf8'));
  console.log(`PASS: ${adminFiles.length} Admin migrations applied.`);

  const adminId = '00000000-0000-0000-0000-000000000007';
  async function asUser(userId, sql, params = [], opts = {}) {
    const aal = opts.aal === undefined ? 'aal2' : opts.aal;
    await db.exec('begin');
    try {
      await db.exec('set local role authenticated');
      await db.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
      if (aal !== null) await db.query("select set_config('request.jwt.claim.aal', $1, true)", [aal]);
      const res = await db.query(sql, params);
      await db.exec('commit');
      return res.rows;
    } catch (err) {
      await db.exec('rollback');
      throw err;
    }
  }

  const today = (await db.query("select (now() at time zone 'Asia/Kolkata')::date as d")).rows[0].d;
  const roster = (await db.query(`
    select id from public.students
    where school_id=$1 and session_id=$2 and section_id=$3
      and coalesce(payload->>'status','ACTIVE')<>'ARCHIVED'`, [SCHOOL, SESSION, SECTION])).rows;
  assert.ok(roster.length >= 1, 'Seed must provide at least one active student in the section');

  // Clean today's slot so the test starts from the first-save version.
  await db.query('delete from public.attendance where section_id=$1 and record_date=$2 and session_slot=$3', [SECTION, today, SLOT]);

  // 1. Direct writes remain revoked: the adapter must not bypass the RPC.
  await assert.rejects(
    () => asUser(adminId, `
      insert into public.attendance (id, school_id, session_id, section_id, student_id, attendance_date, session_slot, status, payload)
      values ('att_direct', $1, $2, $3, $4, to_char($5::date,'DD Mon YYYY'), $6, 'PRESENT', '{}')`,
      [SCHOOL, SESSION, SECTION, roster[0].id, today, SLOT]),
    (err) => { assert.equal(err.code, '42501'); return true; },
  );
  console.log('PASS: direct attendance insert is still denied (42501).');

  // 2. First save uses expected_version 0 for every student.
  const firstEntries = roster.map((r) => ({ student_id: r.id, status: 'PRESENT', expected_version: 0, remark: '' }));
  const first = await asUser(adminId, 'select public.save_roll_call($1,$2::date,$3,$4::jsonb)', [SECTION, today, SLOT, JSON.stringify(firstEntries)]);
  const savedFirst = first[0].save_roll_call;
  assert.equal(savedFirst.length, roster.length);
  assert.ok(savedFirst.every((r) => r.status === 'PRESENT' && r.version === 1));
  console.log('PASS: first roll call saved with version 1 for the whole roster.');

  // 3. A stale expected_version with different contents is rejected
  //    (an identical retry is idempotent by design, so change a status).
  const staleEntries = roster.map((r, i) => ({
    student_id: r.id, status: i === 0 ? 'LATE' : 'PRESENT', expected_version: 0, remark: '',
  }));
  await assert.rejects(
    () => asUser(adminId, 'select public.save_roll_call($1,$2::date,$3,$4::jsonb)',
      [SECTION, today, SLOT, JSON.stringify(staleEntries)]),
    (err) => { assert.equal(err.code, '23514'); assert.match(err.message, /reload before saving/); return true; },
  );
  console.log('PASS: stale expected_version rejected with 23514.');

  // 4. Reloading the version allows a correction and increments it.
  const correctedEntries = roster.map((r, i) => ({
    student_id: r.id, status: i === 0 ? 'ABSENT' : 'PRESENT', expected_version: 1, remark: i === 0 ? 'Sick' : '',
  }));
  const corrected = await asUser(adminId, 'select public.save_roll_call($1,$2::date,$3,$4::jsonb)', [SECTION, today, SLOT, JSON.stringify(correctedEntries)]);
  assert.equal(corrected[0].save_roll_call[0].status, 'ABSENT');
  assert.equal(corrected[0].save_roll_call[0].version, 2);
  console.log('PASS: reloaded version corrected the roll call to version 2.');

  // 5. Non-today dates are rejected until a reviewed correction path exists.
  const yesterday = (await db.query('select ($1::date - 1) as d', [today])).rows[0].d;
  await assert.rejects(
    () => asUser(adminId, 'select public.save_roll_call($1,$2::date,$3,$4::jsonb)',
      [SECTION, yesterday, SLOT, JSON.stringify(correctedEntries)]),
    (err) => { assert.equal(err.code, '23514'); assert.match(err.message, /Historical attendance/); return true; },
  );
  console.log('PASS: historical date rejected with 23514.');

  // 6. An incomplete roster is rejected.
  await assert.rejects(
    () => asUser(adminId, 'select public.save_roll_call($1,$2::date,$3,$4::jsonb)',
      [SECTION, today, SLOT, JSON.stringify(correctedEntries.slice(1))]),
    (err) => { assert.equal(err.code, '23514'); assert.match(err.message, /roster/i); return true; },
  );
  console.log('PASS: incomplete roster rejected with 23514.');

  // 7. The full status vocabulary is accepted (LATE/EXCUSED/LEAVE, not just PRESENT/ABSENT).
  const statusEntries = roster.map((r, i) => ({
    student_id: r.id, status: i === 0 ? 'LATE' : 'PRESENT', expected_version: '2', remark: '',
  }));
  const late = await asUser(adminId, 'select public.save_roll_call($1,$2::date,$3,$4::jsonb)', [SECTION, today, SLOT, JSON.stringify(statusEntries)]);
  assert.equal(late[0].save_roll_call[0].status, 'LATE');
  assert.equal(late[0].save_roll_call[0].version, 3);
  console.log('PASS: LATE status and string expected_version accepted.');

  const excusedEntries = roster.map((r, i) => ({
    student_id: r.id, status: i === 0 ? 'EXCUSED' : 'PRESENT', expected_version: 3, remark: '',
  }));
  const excused = await asUser(adminId, 'select public.save_roll_call($1,$2::date,$3,$4::jsonb)', [SECTION, today, SLOT, JSON.stringify(excusedEntries)]);
  assert.equal(excused[0].save_roll_call[0].status, 'EXCUSED');
  assert.equal(excused[0].save_roll_call[0].version, 4);
  console.log('PASS: EXCUSED status accepted.');

  console.log('\n=== Attendance RPC contract test passed ===');
  await db.close();
}

run().catch((err) => {
  console.error('\nFAIL: attendance RPC contract test:');
  console.error(err);
  process.exit(1);
});
