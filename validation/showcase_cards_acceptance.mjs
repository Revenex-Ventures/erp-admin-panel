// Hosted-only card/report compatibility. Tokens stay in memory and are never logged.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { totp } from './lib/totp.mjs';
process.loadEnvFile('.env.showcase.local');
const env = parseEnv(await readFile('.env.local', 'utf8'));
const fixture = JSON.parse(await readFile('.local/showcase-auth-acceptance.json', 'utf8'));
const db = new pg.Client({ connectionString: process.env.SHOWCASE_DB_URL, connectionTimeoutMillis: 15000 });
const clients = [];
const evidence = { observed_at: new Date().toISOString(), checks: [] };
let stage = 'connect';
const ok = result => { if (result.error) throw Object.assign(new Error(), { code: result.error.code ?? String(result.status) }); return result.data; };
async function login(name, mfa = false) {
 const user = fixture.users[name]; const client = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }); clients.push(client);
 ok(await client.auth.signInWithPassword({ email: user.email, password: user.password }));
 if (mfa) ok(await client.auth.mfa.challengeAndVerify({ factorId: user.factorId, code: totp(user.totpSecret) })); return client;
}
const pass = () => { evidence.checks.push(stage); console.log(`PASS ${stage}`); };
try {
 await db.connect(); const principal = await login('principal', true), student = await login('student'), teacher = await login('teacher'), other = await login('otherPrincipal', true);
 stage = 'existing synthetic student card reads and no-replacement issue is idempotent';
 const card = ok(await principal.rpc('get_student_card', { p_student_id: fixture.studentId }));
 assert.equal(typeof card.token, 'string');
 const again = ok(await principal.rpc('issue_student_card', { p_student_id: fixture.studentId, p_replace: false }));
 assert.equal(again.token, card.token); pass();
 stage = 'Student reads own card and foreign school is denied';
 assert.equal(ok(await student.rpc('get_student_card', { p_student_id: fixture.studentId })).token, card.token);
 assert.equal((await other.rpc('get_student_card', { p_student_id: fixture.studentId })).error?.code, '42501'); pass();
 stage = 'assigned Teacher card lookup retains the correct student scope';
 const lookup = ok(await teacher.rpc('lookup_student_card', { p_token: card.token, p_slot: 'Morning Roll Call' }));
 assert.equal(lookup.student_id, fixture.studentId);
 assert.equal((await other.rpc('lookup_student_card', { p_token: card.token, p_slot: 'Morning Roll Call' })).error?.code, '42501'); pass();
 stage = 'report summary reads published synthetic marks and rejects foreign school';
 const summary = ok(await principal.rpc('report_card_summary', { p_student_id: fixture.studentId, p_term: 'Synthetic Hosted Publication' }));
 assert.equal(summary.student_id, fixture.studentId); assert.equal(summary.published, true); assert.equal(Number(summary.total_obtained), 80);
 assert.equal((await other.rpc('report_card_summary', { p_student_id: fixture.studentId, p_term: 'Synthetic Hosted Publication' })).error?.code, '42501'); pass();
 evidence.success = true;
} catch (error) { evidence.success = false; evidence.failure = { stage, code: error.code ?? 'ASSERTION_FAILED', actual: typeof error.actual === 'number' ? error.actual : undefined, expected: typeof error.expected === 'number' ? error.expected : undefined }; console.error(JSON.stringify(evidence.failure)); process.exitCode = 1; }
finally { for (const client of clients) client.auth.stopAutoRefresh(); await db.end().catch(() => {}); const file = `test-results/showcase-cards-acceptance-${Date.now()}.json`; await writeFile(file, JSON.stringify(evidence, null, 2), { flag: 'wx' }); console.log(JSON.stringify({ success: evidence.success, checks: evidence.checks.length, evidence: file })); }
