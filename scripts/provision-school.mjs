// Controlled operator onboarding. Defaults to read-only inspection; never creates Auth users.
//
// Three operator modes, all read-only unless --apply is passed:
//   node scripts/provision-school.mjs .local/INPUT.json [--apply]
//     Seven provisioning fields, delegates to canonical provision_school().
//   node scripts/provision-school.mjs .local/REVIEW.json --review [--apply]
//     request_id, operator_id, decision (APPROVED|REJECTED), note, expected_version.
//   node scripts/provision-school.mjs .local/ACTIVATE.json --activate [--apply]
//     request_id, operator_id, expected_version.
//
// The operator ID must be a confirmed Auth identity, and it must differ from the
// requesting identity. The service secret stays with the operator; nothing secret
// is printed. Input files must stay inside ignored .local.
import assert from 'node:assert/strict';
import {readFile,realpath} from 'node:fs/promises';
import {relative,isAbsolute} from 'node:path';
import pg from 'pg';

const USAGE = 'Use: node scripts/provision-school.mjs .local/INPUT.json [--apply] | .local/REVIEW.json --review [--apply] | .local/ACTIVATE.json --activate [--apply]';
const args = process.argv.slice(2);
const flags = args.filter((a) => a.startsWith('--'));
assert(flags.every((f) => ['--apply','--review','--activate'].includes(f)), USAGE);
assert(flags.filter((f) => f === '--review' || f === '--activate').length <= 1, USAGE);
const apply = flags.includes('--apply');
const mode = flags.includes('--review') ? 'REVIEW' : flags.includes('--activate') ? 'ACTIVATE' : 'PROVISION';
const input = args.find((a) => !a.startsWith('--'));
assert(input, USAGE);

const base = await realpath('.local');
const path = await realpath(input);
const rel = relative(base, path);
assert(rel && !rel.startsWith('..') && !isAbsolute(rel), 'Input must be inside ignored .local');
const x = JSON.parse(await readFile(path, 'utf8'));

const uuid = /^[0-9a-f-]{36}$/i;
const strings = (keys) => keys.every((k) => typeof x[k] === 'string' && x[k].length > 0);
const only = (keys) => Object.keys(x).every((k) => keys.includes(k));

if (mode === 'PROVISION') {
  const fields = ['school_id','school_name','session_id','session_name','principal_id','principal_name','principal_email'];
  assert(strings(fields), 'Seven provisioning fields are required');
  assert(only(fields), 'Unexpected input fields');
  assert(/^[a-z0-9][a-z0-9_-]{2,63}$/.test(x.school_id), 'Invalid school ID');
  assert(/^[a-z0-9][a-z0-9_-]{2,95}$/.test(x.session_id), 'Invalid session ID');
  assert(uuid.test(x.principal_id), 'Invalid Principal ID');
} else {
  const fields = mode === 'REVIEW'
    ? ['request_id','operator_id','decision','note','expected_version']
    : ['request_id','operator_id','expected_version'];
  assert(strings(mode === 'REVIEW' ? ['request_id','operator_id','decision'] : ['request_id','operator_id']), 'Required operator fields are missing');
  assert(only(fields), 'Unexpected input fields');
  assert(uuid.test(x.request_id) && uuid.test(x.operator_id), 'Invalid request or operator ID');
  assert(Number.isInteger(x.expected_version) && x.expected_version > 0, 'expected_version must be a positive integer');
  if (mode === 'REVIEW') {
    assert(typeof x.note === 'string' && x.note.length <= 1000, 'note must be a string');
    assert(['APPROVED','REJECTED'].includes(x.decision), 'decision must be APPROVED or REJECTED');
    assert(x.decision !== 'REJECTED' || x.note.trim().length >= 3, 'A rejection needs a short reason');
  }
}

if (!process.env.SHOWCASE_DB_URL) process.loadEnvFile('.env.showcase.local');
assert(process.env.SHOWCASE_DB_URL, 'Set SHOWCASE_DB_URL for the explicitly chosen database');
const db = new pg.Client({connectionString: process.env.SHOWCASE_DB_URL, connectionTimeoutMillis: 15000});
let stage = 'connect';
try {
  await db.connect();
  await db.query(apply ? 'begin' : 'begin read only');
  await db.query("set local statement_timeout='20s'");
  await db.query("set local lock_timeout='5s'");

  if (mode === 'PROVISION') {
    stage = 'confirmed identity preflight';
    const identity = (await db.query('select lower(email) as email, email_confirmed_at is not null as confirmed from auth.users where id=$1', [x.principal_id])).rows[0];
    assert(identity?.confirmed && identity.email === x.principal_email.toLowerCase(), 'A confirmed matching Auth identity is required');
    const profile = (await db.query('select school_id,session_id,role,deactivated_at from public.profiles where id=$1', [x.principal_id])).rows[0];
    if (profile) assert(profile.school_id === x.school_id && profile.session_id === x.session_id && profile.role === 'PRINCIPAL' && !profile.deactivated_at, 'Identity already linked elsewhere or inactive');
    if (!apply) {
      await db.query('rollback');
      console.log(JSON.stringify({mode, confirmed_identity: true, existing_matching_profile: !!profile, applied: false, note: 'Apply delegates validation, collision handling and idempotency to canonical provision_school RPC.'}));
    } else {
      stage = 'canonical provisioning';
      await db.query('select public.provision_school($1,$2,$3,$4,$5,$6,$7)', [x.school_id, x.school_name, x.session_id, x.session_name, x.principal_id, x.principal_name, x.principal_email]);
      stage = 'independent read-back';
      const row = (await db.query('select p.id from public.profiles p join public.schools s on s.id=p.school_id join public.academic_sessions a on a.id=p.session_id and a.school_id=s.id join public.school_profile sp on sp.school_id=s.id where p.id=$1 and p.school_id=$2 and p.session_id=$3 and p.role=$4', [x.principal_id, x.school_id, x.session_id, 'PRINCIPAL'])).rows;
      assert.equal(row.length, 1);
      await db.query('commit');
      console.log(JSON.stringify({mode, success: true, read_back: true, auth_users_created: 0}));
    }
  } else {
    stage = 'operator identity preflight';
    const operator = (await db.query('select email_confirmed_at is not null as confirmed from auth.users where id=$1', [x.operator_id])).rows[0];
    assert(operator?.confirmed, 'A confirmed operator identity is required');

    stage = 'request preflight';
    const request = (await db.query('select id, requester_id, state, version, school_id, session_id from public.school_onboarding_requests where id=$1', [x.request_id])).rows[0];
    assert(request, 'Onboarding request not found');
    assert(request.requester_id !== x.operator_id, 'An independent operator is required');
    if (mode === 'REVIEW') assert(request.state === 'SUBMITTED', 'Only a submitted request can be reviewed');
    else assert(['APPROVED','ACTIVATED'].includes(request.state), 'The request must be approved before activation');
    if (request.state !== 'ACTIVATED') assert.equal(request.version, x.expected_version, 'The request changed; reload before retrying');

    if (!apply) {
      await db.query('rollback');
      console.log(JSON.stringify({mode, confirmed_operator: true, independent: true, state: request.state, version: request.version, applied: false}));
    } else if (mode === 'REVIEW') {
      stage = 'operator decision';
      const decision = (await db.query('select public.review_school_onboarding($1,$2,$3,$4,$5) as decision', [x.request_id, x.operator_id, x.decision, x.note ?? '', x.expected_version])).rows[0].decision;
      stage = 'independent read-back';
      const row = (await db.query('select state, version, decided_by from public.school_onboarding_requests where id=$1', [x.request_id])).rows[0];
      assert(row.state === x.decision && row.version === x.expected_version + 1 && row.decided_by === x.operator_id, 'Review read-back failed');
      await db.query('commit');
      console.log(JSON.stringify({mode, success: true, state: row.state, version: row.version, read_back: true, decision_id: decision.request_id}));
    } else {
      stage = 'activation';
      const activation = (await db.query('select public.activate_school_onboarding($1,$2,$3) as activation', [x.request_id, x.operator_id, x.expected_version])).rows[0].activation;
      stage = 'independent read-back';
      const row = (await db.query(`select r.state, p.id as profile_id from public.school_onboarding_requests r
        join public.profiles p on p.id=r.requester_id and p.school_id=r.school_id and p.session_id=r.session_id
        where r.id=$1`, [x.request_id])).rows[0];
      assert(row?.state === 'ACTIVATED' && row.profile_id, 'Activation read-back failed');
      await db.query('commit');
      console.log(JSON.stringify({mode, success: true, state: row.state, read_back: true, idempotent: activation.idempotent === true}));
    }
  }
} catch (error) {
  await db.query('rollback').catch(() => {});
  console.error(JSON.stringify({success: false, stage, code: error?.code ?? 'PREFLIGHT_OR_VERIFICATION_FAILED'}));
  process.exitCode = 1;
} finally {
  await db.end().catch(() => {});
}
