// Actual HTTP stale-object conflicts must return promptly, never enter serialization retry.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { totp } from './lib/totp.mjs';
process.loadEnvFile('.env.showcase.local');
const env = parseEnv(await readFile('.env.local', 'utf8'));
const fixture = JSON.parse(await readFile('.local/showcase-auth-acceptance.json', 'utf8'));
const db = new pg.Client({ connectionString: process.env.SHOWCASE_DB_URL, connectionTimeoutMillis: 15000 });
const client = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
const evidence = { observed_at: new Date().toISOString(), checks: [] };
let stage = 'connect';
const ok = result => { if (result.error) throw Object.assign(new Error(), { code: result.error.code ?? String(result.status) }); return result.data; };
try {
 await db.connect(); const principal = fixture.users.principal;
 ok(await client.auth.signInWithPassword({ email: principal.email, password: principal.password }));
 ok(await client.auth.mfa.challengeAndVerify({ factorId: principal.factorId, code: totp(principal.totpSecret) }));
 for (const [name, args] of [
  ['update_admission_application', { p_id: fixture.admissionId, p_payload: {}, p_expected_version: -1 }],
  ['assign_student_transport', { p_student: fixture.studentId, p_route: null, p_expected_route: 'synthetic-stale-route', p_reason: 'Synthetic stale request verification' }],
 ]) {
  stage = name;
  const started = Date.now();
  const response = await client.rpc(name, args).abortSignal(AbortSignal.timeout(15000));
  assert.equal(response.status, 409); assert.equal(response.error?.code, 'PT409');
  evidence.checks.push({ name, http_status: response.status, sqlstate: response.error.code, duration_ms: Date.now() - started }); console.log(`PASS ${name}`);
 }
 stage = 'service-only document object-version conflict';
 const file = (await db.query('select id,owner_id,content_object_updated_at from public.file_metadata where id=$1 and school_id=$2', [fixture.documentId, fixture.school])).rows[0]; assert(file);
 await db.query('begin;set local role service_role');
 let code;
 try { await db.query('select public.confirm_document_inspection($1,$2,$3,$4,$5)', [file.id, file.owner_id, randomUUID(), file.content_object_updated_at, 'a'.repeat(64)]); }
 catch (error) { code = error.code; }
 await db.query('rollback'); assert.equal(code, 'PT409'); evidence.checks.push({ name: stage, sqlstate: code }); console.log(`PASS ${stage}`);
 stage = 'no custom serialization failures remain in application routines';
 const remaining = (await db.query("select count(*)::int n from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','erp_private') and p.prokind='f' and p.prosrc like '%40001%'" )).rows[0].n;
 assert.equal(remaining, 0); evidence.checks.push({ name: stage, remaining }); console.log(`PASS ${stage}`);
 evidence.success = true;
} catch (error) { await db.query('rollback').catch(() => {}); evidence.success = false; evidence.failure = { stage, code: error.code ?? 'ASSERTION_FAILED', actual: error.actual, expected: error.expected }; console.error(JSON.stringify(evidence.failure)); process.exitCode = 1; }
finally { client.auth.stopAutoRefresh(); await db.end().catch(() => {}); const file = `test-results/showcase-conflict-acceptance-${Date.now()}.json`; await writeFile(file, JSON.stringify(evidence, null, 2), { flag: 'wx' }); console.log(JSON.stringify({ success: evidence.success, checks: evidence.checks.length, evidence: file })); }
