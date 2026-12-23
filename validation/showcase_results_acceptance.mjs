// Operator-configured synthetic exam, real assigned-teacher draft/review and leadership publication.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { totp } from './lib/totp.mjs';
process.loadEnvFile('.env.showcase.local');
const env = parseEnv(await readFile('.env.local', 'utf8'));
const fixturePath = '.local/showcase-auth-acceptance.json';
const fixture = JSON.parse(await readFile(fixturePath, 'utf8'));
const db = new pg.Client({ connectionString: process.env.SHOWCASE_DB_URL, connectionTimeoutMillis: 15000 });
const clients = [];
const evidence = { observed_at: new Date().toISOString(), configuration: 'Synthetic scored Mathematics exam; no absence/exemption or real-school policy invented', checks: [] };
let stage = 'connect';
const ok = result => { if (result.error) throw Object.assign(new Error(), { code: result.error.code ?? String(result.status) }); return result.data; };
const pass = () => { evidence.checks.push(stage); console.log(`PASS ${stage}`); };
async function login(name, mfa = false) {
  const user = fixture.users[name]; const client = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (input, options = {}) => fetch(input, { ...options, signal: options.signal ? AbortSignal.any([options.signal, AbortSignal.timeout(30000)]) : AbortSignal.timeout(30000) }) },
  }); clients.push(client);
  ok(await client.auth.signInWithPassword({ email: user.email, password: user.password }));
  if (mfa) ok(await client.auth.mfa.challengeAndVerify({ factorId: user.factorId, code: totp(user.totpSecret) })); return client;
}
try {
  await db.connect();
  const principal = await login('principal', true), teacher = await login('teacher'), parent = await login('parent'), other = await login('otherPrincipal', true);
  const section = `section_${fixture.suffix}`, term = 'Synthetic Hosted Publication', scopeId = `synthetic_scope_${fixture.suffix}`, examId = `synthetic_exam_${fixture.suffix}`;
  stage = 'configure explicit synthetic exam maxima and eligible roster';
  const roster = (await db.query("select id from public.students where school_id=$1 and session_id=$2 and section_id=$3 and coalesce(payload->>'status','ACTIVE')<>'ARCHIVED' order by id", [fixture.school, fixture.session, section])).rows.map(row => row.id);
  assert(roster.length > 0);
  // The publication contract checks the academic subject directory independently
  // from a teacher's draft labels. Configure it through the current Admin API shape.
  const subjects = ok(await principal.from('subjects').select('id').eq('name', 'Mathematics'));
  if (!subjects.length) ok(await principal.from('subjects').insert({ id: `synthetic_math_${fixture.suffix}`, school_id: fixture.school, session_id: fixture.session, name: 'Mathematics' }));
  const exam = { name: 'Synthetic hosted exam', term, subjects: [{ subjectName: 'Mathematics', maxMarks: 100 }] };
  await db.query('insert into public.exams(id,school_id,session_id,section_id,payload) values($1,$2,$3,$4,$5::jsonb) on conflict(id) do nothing', [examId, fixture.school, fixture.session, section, JSON.stringify(exam)]);
  await db.query('insert into public.result_publication_scopes(id,school_id,session_id,section_id,exam_id,term,required_subjects,eligible_student_ids) values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(id) do nothing', [scopeId, fixture.school, fixture.session, section, examId, term, ['Mathematics'], roster]);
  const scope = (await db.query('select version,published_at from public.result_publication_scopes where id=$1', [scopeId])).rows[0];
  assert.equal(scope.published_at, null, 'This one-time synthetic exam is already published; preserve its history.'); pass();
  stage = 'assigned Teacher saves and submits complete marks while Parent sees none';
  for (const student of roster) {
    const prior = ok(await teacher.from('marks').select('version').eq('student_id', student).eq('term', term).eq('subject', 'Mathematics'))[0];
    const mark = ok(await teacher.rpc('save_draft_mark', { p_student: student, p_term: term, p_subject: 'Mathematics', p_obtained: 80, p_maximum: 100, p_expected_version: prior?.version ?? 0 }));
    ok(await teacher.rpc('submit_mark_review', { p_student: student, p_term: term, p_subject: 'Mathematics', p_expected_version: mark.version }));
  }
  assert.equal(ok(await parent.from('marks').select('id').eq('term', term)).length, 0); pass();
  stage = 'publication rejects unauthorized roles incomplete batches and stale scope';
  const marks = ok(await principal.from('marks').select('id,version').eq('term', term));
  const request = { p_scope: scopeId, p_expected_scope_version: scope.version, p_expected_marks: marks };
  stage = 'Teacher publication authorization denial';
  assert.equal((await teacher.rpc('publish_result_batch', request)).error?.code, '42501');
  stage = 'Parent publication authorization denial';
  assert.equal((await parent.rpc('publish_result_batch', request)).error?.code, '42501');
  stage = 'incomplete publication batch denied';
  assert.equal((await principal.rpc('publish_result_batch', { ...request, p_expected_marks: [] })).error?.code, '23514');
  stage = 'stale publication scope denied';
  const stale = await principal.rpc('publish_result_batch', { ...request, p_expected_scope_version: scope.version + 1 });
  evidence.stale_scope_response = { status: stale.status, error_code: stale.error?.code ?? null, has_data: stale.data !== null };
  assert.equal(stale.status, 409); assert.equal(stale.error?.code, 'PT409'); pass();
  stage = 'leadership publishes full batch exactly once with independent read-back';
  const published = ok(await principal.rpc('publish_result_batch', request));
  const replay = ok(await principal.rpc('publish_result_batch', request));
  assert.equal(published.published, true); assert.equal(replay.version, published.version);
  const saved = (await db.query('select id,version,published from public.marks where school_id=$1 and term=$2', [fixture.school, term])).rows;
  assert.equal(saved.length, roster.length); assert(saved.every(mark => mark.published));
  for (const mark of saved) assert.equal(mark.version, marks.find(before => before.id === mark.id).version + 1); pass();
  stage = 'published results visible only to linked family and remain correction-protected';
  const family = ok(await parent.from('marks').select('student_id').eq('term', term));
  assert.equal(family.length, 1); assert.equal(family[0].student_id, fixture.studentId);
  assert.equal(ok(await other.from('marks').select('id').eq('term', term)).length, 0);
  assert((await teacher.rpc('save_draft_mark', { p_student: fixture.studentId, p_term: term, p_subject: 'Mathematics', p_obtained: 90, p_maximum: 100, p_expected_version: saved.find(mark => mark.id === marks[0].id).version })).error);
  assert((await principal.rpc('set_result_publication', { p_student: fixture.studentId, p_term: term, p_published: false })).error);
  fixture.publishedScopeId = scopeId; await writeFile(fixturePath, JSON.stringify(fixture, null, 2), { mode: 0o600 }); pass();
  evidence.success = true;
} catch (error) {
  evidence.success = false; evidence.failure = { stage, code: error.code ?? 'ASSERTION_FAILED', actual: error.actual, expected: error.expected };
  console.error(JSON.stringify(evidence.failure)); process.exitCode = 1;
} finally {
  await db.end().catch(() => {}); for (const client of clients) client.auth.stopAutoRefresh();
  const file = `test-results/showcase-results-acceptance-${Date.now()}.json`;
  await writeFile(file, JSON.stringify(evidence, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({ success: evidence.success, checks: evidence.checks.length, evidence: file }));
}
