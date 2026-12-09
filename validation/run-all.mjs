// Runs every database and Edge Function validation suite and prints a summary.
//   node validation/run-all.mjs
// Exit code: 0 all passed, 1 a suite failed, 2 a suite was BLOCKED (Android checkout missing).
// Uses --liftoff-only: on low-memory machines V8 can run out of compiler memory while
// compiling the PGlite WebAssembly, before any test starts. That flag avoids it.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const suites = [
  ['migrations reconcile', ['validation/reconcile_test.mjs']],
  ['attendance RPC', ['validation/attendance_rpc.test.mjs']],
  ['fee publication approval', ['validation/fee_publication.test.mjs']],
  ['seed contract', ['validation/test_seed.mjs']],
  ['storage and notifications', ['validation/storage_notifications.test.mjs']],
  ['admissions', ['validation/admissions_rpc.test.mjs']],
  ['parent links', ['validation/parent_links.test.mjs']],
  ['school policy', ['validation/school_policy.test.mjs']],
  ['multi-school negative', ['validation/multitenant_negative.test.mjs']],
  ['demo reset safety', ['validation/demo_reset.test.mjs']],
  ['records, faculty, rename, document protection', ['validation/records_faculty.test.mjs']],
  ['concurrency (real PostgreSQL, separate connections)', ['validation/concurrency.test.mjs']],
  ['full RLS suite (real PostgreSQL)', ['validation/run_full_test.mjs']],
  ['admin-accounts function', ['--test', 'supabase/functions/admin-accounts/core.test.mjs']],
];

const results = [];
for (const [name, args] of suites) {
  const r = spawnSync(process.execPath, ['--liftoff-only', ...args], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const out = (r.stdout ?? '') + (r.stderr ?? '');
  const status = r.status === 0 ? 'pass' : r.status === 2 ? 'BLOCKED' : 'FAIL';
  results.push({ name, status });
  console.log(`${status.padEnd(8)} ${name}${r.status === 0 ? '' : `  (exit ${r.status})`}`);
  if (r.status !== 0) console.log(out.split('\n').filter((l) => /FAIL|BLOCKED|rror/.test(l)).slice(0, 8).map((l) => '         ' + l.slice(0, 200)).join('\n'));
}
const failed = results.filter((r) => r.status === 'FAIL').length;
const blocked = results.filter((r) => r.status === 'BLOCKED').length;
console.log(`\n${results.length - failed - blocked} passed, ${failed} failed, ${blocked} blocked`);
process.exit(failed ? 1 : blocked ? 2 : 0);
