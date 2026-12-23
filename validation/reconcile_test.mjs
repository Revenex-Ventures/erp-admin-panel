import { readFile, readdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const panelDir = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const androidDir = process.env.REVENEX_ANDROID_DIR ?? 'D:/VS Code/Revenex Android';
const { PGlite } = await import(pathToFileURL(join(androidDir, 'supabase/tests/node_modules/@electric-sql/pglite/dist/index.js')).href);

async function run() {
  console.log('=== Starting Reconciled Assertion-Based Test ===\n');
  const db = new PGlite();

  // 1. Supabase Shim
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
  console.log('PASS: Supabase Shim initialized.');

  // 2. Android Migrations (1-24)
  const androidMigDir = join(androidDir, 'supabase/migrations');
  const androidFiles = (await readdir(androidMigDir)).filter(f => f.endsWith('.sql')).sort();
  assert.equal(androidFiles.length, 24, 'Expected exactly 24 Android migrations');
  for (const f of androidFiles) {
    const buffer = await readFile(resolve(androidMigDir, f));
    let content = buffer.toString('utf8');
    if (content.includes('\uFFFD')) {
      content = buffer.toString('latin1').replace(/\x97/g, '-');
    }
    await db.exec(content);
  }
  console.log(`PASS: All ${androidFiles.length} Android migrations (0001-0024) applied cleanly.`);

  // 3. Android Seed Data
  const authUsers = [
    ['00000000-0000-0000-0000-000000000001', 'principal@revenex.demo'],
    ['00000000-0000-0000-0000-000000000002', 'teacher@revenex.demo'],
    ['00000000-0000-0000-0000-000000000003', 'student@revenex.demo'],
    ['00000000-0000-0000-0000-000000000004', 'parent@revenex.demo'],
    ['00000000-0000-0000-0000-000000000007', 'admin@revenex.demo']
  ];
  for (const [id, email] of authUsers) {
    await db.query('insert into auth.users (id, email) values ($1, $2) on conflict do nothing', [id, email]);
  }
  const seed = await readFile(join(androidDir, 'supabase/seed.sql'), 'utf8');
  await db.exec(seed);
  await db.query(`insert into public.profiles (id, school_id, session_id, role, name, email)
    values ('00000000-0000-0000-0000-000000000007', 'revenex_demo', 'demo_2026', 'ADMIN', 'Admin Demo', 'admin@revenex.demo')
    on conflict do nothing`);
  console.log('PASS: Android seed data initialized.');

  // 4. Admin Panel Migrations (0009-0018)
  const adminMigDir = join(panelDir, 'supabase/migrations');
  const adminFiles = (await readdir(adminMigDir)).filter(f => f.endsWith('.sql')).sort();
  assert.ok(adminFiles.length >= 10, 'Expected at least the 10 original Admin panel migrations');
  for (const f of adminFiles) {
    const content = await readFile(resolve(adminMigDir, f), 'utf8');
    await db.exec(content);
  }
  console.log(`PASS: All ${adminFiles.length} Admin migrations applied cleanly on top of Android schema.`);

  // Helpers for role-based execution
  const adminId = '00000000-0000-0000-0000-000000000007';
  const teacherId = '00000000-0000-0000-0000-000000000002';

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
    } catch (e) {
      await db.exec('rollback');
      throw e;
    }
  }

  // Assertion 1: Admin reads profiles and students
  const profiles = await asUser(adminId, "select count(*) from public.profiles");
  assert.ok(parseInt(profiles[0].count) >= 5, 'Admin should read school profiles');
  const students = await asUser(adminId, "select count(*) from public.students");
  assert.ok(parseInt(students[0].count) >= 1, 'Admin should read school students');
  console.log('PASS [Assertion 1]: Admin reads profiles and students.');

  // Assertion 2: Admin creates class structure
  await asUser(adminId, "insert into public.classes (id, school_id, session_id, grade) values ('cls_test', 'revenex_demo', 'demo_2026', '12')");
  const cls = await asUser(adminId, "select id from public.classes where id = 'cls_test'");
  assert.equal(cls[0]?.id, 'cls_test', 'Admin should be able to insert class');
  console.log('PASS [Assertion 2]: Admin creates class structure.');

  // Assertion 3: INTENTIONAL REPRODUCTION OF FAILURE — Direct attendance upsert (src/api.ts saveAttendance)
  // Android migration 17 revoked INSERT/UPDATE on attendance from authenticated.
  await assert.rejects(
    () => asUser(adminId, `
      insert into public.attendance (id, school_id, session_id, section_id, student_id, attendance_date, session_slot, status, payload)
      values ('att_direct_1', 'revenex_demo', 'demo_2026', 'demo_10a', 'demo_student', '2026-11-19', 'Morning Roll Call', 'PRESENT', '{}')
      on conflict (student_id, session_id, attendance_date, session_slot) do update set status = excluded.status
    `),
    (err) => {
      assert.equal(err.code, '42501', 'Should fail with 42501 (insufficient privilege)');
      assert.ok(err.message.includes('permission denied for table attendance'), 'Must fail because write is revoked');
      return true;
    }
  );
  console.log('PASS [Assertion 3 - Intentional Incompatibility Reproduced]: Direct attendance upsert fails with 42501 permission denied.');

  // Assertion 4: save_roll_call RPC operates correctly under final reconciled schema
  const todayRows = await db.query("select (now() at time zone 'Asia/Kolkata')::date as today");
  const today = todayRows.rows[0].today;
  const rollCallEntries = JSON.stringify([{
    student_id: 'demo_student',
    status: 'PRESENT',
    remark: 'Roll call test',
    expected_version: 0
  }]);
  const rollCallRes = await asUser(adminId, "select public.save_roll_call($1, $2::date, $3, $4::jsonb)", ['demo_10a', today, 'Morning Roll Call', rollCallEntries]);
  assert.ok(rollCallRes[0]?.save_roll_call, 'save_roll_call RPC should return saved array');
  assert.equal(rollCallRes[0].save_roll_call[0].status, 'PRESENT');
  assert.equal(rollCallRes[0].save_roll_call[0].version, 1);
  console.log('PASS [Assertion 4]: Android save_roll_call RPC succeeds with versioned optimistic record.');

  // Assertion 5: INTENTIONAL REPRODUCTION OF FAILURE — Direct notice upsert (src/api.ts saveNotice)
  // In src/api.ts: const row = { id: notice.id, school_id: ctx.schoolId, session_id: ctx.sessionId, payload: notice.payload };
  // supabase.from('notices').upsert(row);
  // Android migration 18 revoked INSERT/UPDATE on notices from authenticated.
  await assert.rejects(
    () => asUser(adminId, `
      insert into public.notices (id, school_id, session_id, payload)
      values ('not_direct_1', 'revenex_demo', 'demo_2026', '{"title":"Test Notice","content":"Hello"}'::jsonb)
      on conflict (id) do update set payload = excluded.payload
    `),
    (err) => {
      assert.equal(err.code, '42501', 'Should fail with 42501 (insufficient privilege)');
      assert.ok(err.message.includes('permission denied for table notices'), 'Must fail because write is revoked');
      return true;
    }
  );
  console.log('PASS [Assertion 5 - Intentional Incompatibility Reproduced]: Direct notice payload upsert fails with 42501 permission denied.');

  // Assertion 6: write_notice RPC operates correctly under final reconciled schema
  const noticeRes = await asUser(adminId, `
    select public.write_notice($1, $2::jsonb, $3, $4, $5)
  `, ['not_rpc_1', JSON.stringify({ title: 'School Notice', content: 'School is closed tomorrow.', category: 'CIRCULAR' }), 'All School', null, 0]);
  assert.ok(noticeRes[0]?.write_notice, 'write_notice RPC should return saved notice');
  console.log('PASS [Assertion 6]: Android write_notice RPC succeeds.');

  // Assertion 7: Counter payment collection and settlement
  const feeRows = await asUser(adminId, "select id from public.fee_records limit 1");
  assert.ok(feeRows.length > 0, 'Should have at least one fee record');
  const feeId = feeRows[0].id;
  const counterRes = await asUser(adminId, `
    select public.record_offline_payment($1, $2::bigint, $3, $4::jsonb, $5, $6::uuid)
  `, [feeId, 50000, 'CASH', null, 'Counter cash receipt', '00000000-0000-0000-0000-000000000099']);
  assert.equal(counterRes[0]?.record_offline_payment?.status, 'CLEARED');
  assert.equal(counterRes[0]?.record_offline_payment?.paid, 50000);
  console.log('PASS [Assertion 7]: record_offline_payment successfully processes cash payment.');

  // Assertion 8: A single leave decision produces exactly one audit row
  // Step 8a: Create a fresh pending leave request directly in database
  await db.query(`insert into public.leave_requests (id, school_id, session_id, owner_id, payload)
    values ('leave_measure_1', 'revenex_demo', 'demo_2026', '00000000-0000-0000-0000-000000000003',
    '{"status":"PENDING","leaveType":"Medical Leave","studentName":"Demo Student"}')`);
  
  // Measure audit rows immediately before approval
  const auditsBefore = (await db.query("select * from public.audit_logs where record_id = 'leave_measure_1'")).rows;
  assert.equal(auditsBefore.length, 1, 'Before approval, exactly 1 audit row (INSERT) must exist');
  assert.equal(auditsBefore[0].action, 'INSERT', 'Pre-existing audit action should be INSERT');

  // Step 8b: Execute the consolidated decide_leave approval
  await asUser(adminId, "select public.decide_leave('leave_measure_1', 'APPROVED', 'Doctor certificate verified')");

  // Measure audit rows immediately after approval
  const auditsAfter = (await db.query("select * from public.audit_logs where record_id = 'leave_measure_1' order by created_at asc")).rows;
  const newActions = auditsAfter.slice(1).map(r => r.action);
  assert.equal(auditsAfter.length, 2, 'After approval, exactly 2 total audit rows should exist');
  assert.deepEqual(newActions, ['UPDATE'], 'Approval generated exactly one event: the UPDATE trigger');
  console.log('PASS [Assertion 8]: decide_leave generated exactly 1 new audit row (UPDATE).');

  // Assertion 9: Deactivation immediately revokes data access
  const activeCount = await asUser(teacherId, "select count(*) from public.students");
  assert.ok(parseInt(activeCount[0].count) >= 1, 'Active teacher must see students');
  await db.query("update public.profiles set deactivated_at = now() where id = $1", [teacherId]);
  const deactCount = await asUser(teacherId, "select count(*) from public.students");
  assert.equal(parseInt(deactCount[0].count), 0, 'Deactivated teacher must read 0 students');
  await db.query("update public.profiles set deactivated_at = null where id = $1", [teacherId]);
  console.log('PASS [Assertion 9]: Deactivation marker cuts off teacher data access immediately.');

  // Assertion 10: A deactivated ADMIN cannot call any admin-only RPC either.
  // Migrations 0010/0011 used to read profiles directly; 0018 wraps them.
  await db.query("update public.profiles set deactivated_at = now() where id = $1", [adminId]);
  const deniedRpcs = [
    ['record_offline_payment', "select public.record_offline_payment($1,$2::bigint,$3,$4::jsonb,$5,$6::uuid)",
      [feeId, 100, 'CASH', null, 'deactivated probe', '00000000-0000-0000-0000-0000000000aa']],
    ['clear_offline_payment', "select public.clear_offline_payment($1::uuid,$2)",
      ['00000000-0000-0000-0000-0000000000aa', 'CLEARED']],
    ['copy_fee_structure', "select public.copy_fee_structure($1)", ['demo_2027']],
    ['list_fee_drafts', "select * from public.list_fee_drafts($1)", ['demo_2027']],
    ['adjust_fee_draft', "select public.adjust_fee_draft($1::uuid,$2::jsonb)",
      ['00000000-0000-0000-0000-0000000000aa', '{}']],
    ['fee_draft_preview', "select public.fee_draft_preview($1)", ['demo_2027']],
    ['publish_fee_structure', "select public.publish_fee_structure($1)", ['demo_2027']],
  ];
  for (const [name, sql, params] of deniedRpcs) {
    await assert.rejects(
      () => asUser(adminId, sql, params),
      (err) => {
        assert.equal(err.code, '42501', `${name} must be denied for a deactivated admin`);
        return true;
      },
    );
  }
  await db.query("update public.profiles set deactivated_at = null where id = $1", [adminId]);
  console.log('PASS [Assertion 10]: Deactivated admin is denied every admin-only RPC.');

  console.log('\n=== All 10 Reconciled Assertions Passed with Exit Code 0 ===');
}

run().catch((err) => {
  console.error('\nFAIL: Assertion failed:');
  console.error(err);
  process.exit(1);
});
