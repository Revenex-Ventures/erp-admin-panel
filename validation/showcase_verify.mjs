// Hosted checks use transaction-local database roles/claims, never forged API tokens.
import assert from 'node:assert/strict';
import pg from 'pg';
import { readFile, writeFile } from 'node:fs/promises';
const [baselinePath, mode = 'readonly', retainedSyntheticId] = process.argv.slice(2);
if (retainedSyntheticId) assert.match(retainedSyntheticId, /^book_[a-f0-9]{16}$/);
const baseline = JSON.parse(await readFile(baselinePath, 'utf8'));
const ref = 'nhaxnuaxyqkgnlkwpqkw';
const evidence = { observed_at: new Date().toISOString(), project_ref: ref,
  authentication: 'PostgreSQL authenticated role with operator-set transaction-local claims; not GoTrue login', checks: [] };
let c; let check = 'connect';
const passed = (name, detail) => { evidence.checks.push({ name, passed: true, ...detail }); console.log(`PASS ${name}`); };
try {
  const u = new URL(process.env.SHOWCASE_DB_URL);
  assert(u.hostname === `db.${ref}.supabase.co` || (u.hostname.endsWith('.pooler.supabase.com') && decodeURIComponent(u.username) === `postgres.${ref}`));
  c = new pg.Client({ connectionString: process.env.SHOWCASE_DB_URL, connectionTimeoutMillis: 15000 });
  await c.connect();
  await c.query("set statement_timeout='30s'; set lock_timeout='3s'");
  check = 'preserve pre-existing records';
  for (const before of baseline.records) {
    const [schema, name] = before.table.split('.');
    const exclusion = before.table === 'public.file_metadata' ? "-array['staged_at','content_object_id','content_object_updated_at','content_sha256','inspected_at']" : '';
    const filter = retainedSyntheticId && ['public.library_books','public.audit_logs'].includes(before.table)
      ? ` where ${name==='library_books'?'id':'record_id'} is distinct from $1` : '';
    const after = (await c.query(`select count(*)::int count,md5(coalesce(string_agg(h,'' order by h),'')) fingerprint from (select md5((to_jsonb(t)${exclusion})::text) h from "${schema}"."${name}" t${filter}) s`, filter ? [retainedSyntheticId] : [])).rows[0];
    assert.deepEqual(after, { count: before.count, fingerprint: before.fingerprint }, before.table);
  }
  passed(check, { tables: baseline.records.length, includes_auth_users: true });
  check = 'hosted-only original function bodies preserved';
  for (const f of baseline.routines.filter(f => /student_card|report_card_summary|allocate_profile_card/.test(f.name))) {
    const originalName = f.name === 'allocate_profile_card' ? f.name : `${f.name}_showcase_unchecked`;
    const after = (await c.query("select p.prosrc from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname=$1 and p.proname=$2", [f.schema, originalName])).rows;
    assert.equal(after.length, 1);
    const body = f.definition.slice(f.definition.indexOf('AS $function$') + 13, f.definition.lastIndexOf('$function$'));
    assert.equal(after[0].prosrc.trim(), body.trim());
  }
  passed(check, { routines: 7 });
  check = 'public tables have RLS';
  assert.equal((await c.query("select count(*)::int n from pg_tables where schemaname='public' and not rowsecurity")).rows[0].n, 0);
  passed(check);
  check = 'indexes and constraints valid';
  assert.equal((await c.query("select count(*)::int n from pg_index i join pg_class t on t.oid=i.indrelid join pg_namespace n on n.oid=t.relnamespace where n.nspname in ('public','erp_private') and (not i.indisvalid or not i.indisready)")).rows[0].n, 0);
  assert.equal((await c.query("select count(*)::int n from pg_constraint c join pg_namespace n on n.oid=c.connamespace where n.nspname in ('public','erp_private') and not c.convalidated")).rows[0].n, 0);
  passed(check);
  const principal = (await c.query("select id,school_id,session_id from public.profiles where role in ('PRINCIPAL','ADMIN') and deactivated_at is null order by role='PRINCIPAL' desc,id limit 1")).rows[0];
  assert(principal);
  async function configureRole(id, aal = 'aal2', role = 'authenticated') {
    await c.query(`set local role ${role}`);
    await c.query("select set_config('request.jwt.claims',$1,true),set_config('request.jwt.claim.sub',$2,true),set_config('request.jwt.claim.aal',$3,true)",
      [JSON.stringify({ sub: id, role, aal, amr: [{ method: 'totp', timestamp: Math.floor(Date.now()/1000) }] }), id, aal]);
  }
  async function beginRole(id, aal = 'aal2', role = 'authenticated') {
    await c.query('begin'); await configureRole(id, aal, role);
  }
  const payload = { title: '[SHOWCASE VERIFICATION 2026-12-14] Backend read-back', author: 'Synthetic verification', isbn: '', category: 'Showcase verification', totalCopies: 1, availableCopies: 1, shelfLocation: 'Demo' };
  const saveSql = "select public.save_catalog_record('library_books',null,$1::jsonb,'Synthetic hosted backend verification') result";
  async function denied(name, id, aal, sql, params = [], role = 'authenticated') {
    check = name; await beginRole(id, aal, role);
    let code;
    try { await c.query(sql, params); } catch (error) { code = error.code; }
    await c.query('rollback'); assert.equal(code, '42501'); passed(name);
  }
  await denied('anonymous module reads denied', principal.id, 'aal1', 'select * from public.expenses', [], 'anon');
  await denied('AAL1 catalog mutation denied', principal.id, 'aal1', saveSql, [JSON.stringify(payload)]);
  await denied('unlinked identity mutation denied', 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'aal2', saveSql, [JSON.stringify(payload)]);
  check = 'authenticated capability and reports'; await beginRole(principal.id);
  const cap = (await c.query('select public.erp_capabilities() result')).rows[0].result;
  await c.query('select public.fee_totals(),public.receipt_totals(),public.expense_totals()');
  await c.query('select count(*) from public.attendance_summaries');
  await c.query('rollback'); passed(check, { capabilities: cap });
  check = 'authenticated cross-school reads excluded'; await beginRole(principal.id);
  for (const table of ['students','expenses','pta_members','admission_applications','transport_allocations'])
    assert.equal((await c.query(`select count(*)::int n from public.${table} where school_id<>$1`, [principal.school_id])).rows[0].n, 0);
  await c.query('rollback'); passed(check);
  check = 'guarded card unlinked-identity denial';
  await denied(check, 'ffffffff-ffff-4fff-8fff-ffffffffffff', 'aal2', "select public.get_student_card('synthetic-missing-student')");
  check = 'deactivated profile denied with unchanged claims (rollback only)';
  await c.query('begin');
  await c.query('update public.profiles set deactivated_at=now() where id=$1', [principal.id]);
  await configureRole(principal.id);
  assert.equal((await c.query('select count(*)::int n from public.students')).rows[0].n, 0);
  await c.query('savepoint card_denial');
  let inactiveCardCode;
  try { await c.query("select public.get_student_card('synthetic-missing-student')"); }
  catch (error) { inactiveCardCode = error.code; }
  await c.query('rollback to savepoint card_denial');
  assert.equal(inactiveCardCode, '42501');
  await c.query('rollback');
  assert.equal((await c.query('select deactivated_at from public.profiles where id=$1', [principal.id])).rows[0].deactivated_at, null);
  passed(check, { profile_change_rolled_back: true, auth_users_untouched: true });
  if (mode === 'save') {
    check = 'AAL2 synthetic library save'; await beginRole(principal.id);
    const result = (await c.query(saveSql, [JSON.stringify(payload)])).rows[0].result;
    await c.query('commit');
    const id = result.id; assert.match(id, /^book_/); evidence.synthetic_record = { table: 'public.library_books', id, retained: true };
    // A fresh connection and transaction verify persistence beyond the writer session.
    await c.end(); c = new pg.Client({ connectionString: process.env.SHOWCASE_DB_URL, connectionTimeoutMillis: 15000 }); await c.connect();
    await beginRole(principal.id);
    const row = (await c.query('select payload from public.library_books where id=$1', [id])).rows[0];
    assert.equal(row.payload.title, payload.title);
    assert.equal((await c.query("select count(*)::int n from public.record_revisions where table_name='library_books' and record_id=$1 and action='CREATE'", [id])).rows[0].n, 1);
    await c.query('rollback'); passed(check, { record_id: id, independent_connection_readback: true, revision_present: true });
  }
  evidence.success = true;
} catch (error) {
  await c?.query('rollback').catch(() => {});
  evidence.success = false; evidence.failure = { check, code: error.code ?? 'ASSERTION_FAILED' };
  console.error(JSON.stringify(evidence.failure)); process.exitCode = 1;
} finally {
  await c?.end().catch(() => {});
  const path = `test-results/showcase-verification-${Date.now()}.json`;
  await writeFile(path, JSON.stringify(evidence, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({ success: evidence.success, checks: evidence.checks.length, evidence: path, synthetic_record: evidence.synthetic_record }));
}
