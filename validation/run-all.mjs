// Runs every database and Edge Function validation suite and prints a summary.
//   node validation/run-all.mjs
// Exit code: 0 all passed, 1 a suite failed, 2 a suite was BLOCKED (Android checkout missing).
// Uses --liftoff-only: on low-memory machines V8 can run out of compiler memory while
// compiling the PGlite WebAssembly, before any test starts. That flag avoids it.
import { spawnSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';
import { androidDir } from './lib/harness.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const suites = [
  ['manual scholarship application and award', ['validation/scholarship_workflow.test.mjs']],
  ['migrations reconcile', ['validation/reconcile_test.mjs']],
  ['attendance RPC', ['validation/attendance_rpc.test.mjs']],
  ['fee publication approval', ['validation/fee_publication.test.mjs']],
  ['seed contract', ['validation/test_seed.mjs']],
  ['storage and notifications', ['validation/storage_notifications.test.mjs']],
  ['communication: notices, leave, notifications', ['validation/communication.test.mjs']],
  ['admissions', ['validation/admissions_rpc.test.mjs']],
  ['parent links', ['validation/parent_links.test.mjs']],
  ['school policy', ['validation/school_policy.test.mjs']],
  ['multi-school negative', ['validation/multitenant_negative.test.mjs']],
  ['demo reset safety', ['validation/demo_reset.test.mjs']],
  ['records, faculty, rename, document protection', ['validation/records_faculty.test.mjs']],
  ['login ids: School Code + Login ID resolution', ['validation/login_ids.test.mjs']],
  ['student transport allocation', ['validation/transport_allocations.test.mjs']],
  ['transport fleet registry (vehicles, crew)', ['validation/transport_fleet.test.mjs']],
  ['role portal reports and Realtime publication', ['validation/role_portals.test.mjs']],
  ['payment authorization: accountant read-only, multi-school test payments', ['validation/payment_authorization.test.mjs']],
  ['linked-child online receipt reads (real PostgreSQL)', ['validation/payment_receipt_parent.test.mjs']],
  ['TEST refunds: approval, partial/full reversal, idempotency', ['validation/refunds.test.mjs']],
  ['MFA: aal2 required for privileged staff writes', ['validation/mfa_aal2.test.mjs']],
  ['Principal recovery authorization and state', ['validation/principal_recovery.test.mjs']],
  ['atomic account lifecycle and quotas', ['validation/account_lifecycle.test.mjs']],
  ['operator school provisioning (real PostgreSQL)', ['validation/school_provisioning.test.mjs']],
  ['operator-reviewed school onboarding (real PostgreSQL)', ['validation/school_onboarding.test.mjs']],
  ['push devices and delivery outbox', ['validation/push_delivery.test.mjs']],
  ['concurrency (real PostgreSQL, separate connections)', ['validation/concurrency.test.mjs']],
  ['full RLS suite (real PostgreSQL)', ['validation/run_full_test.mjs']],
  ['admin-accounts function', ['--test', 'supabase/functions/admin-accounts/core.test.mjs']],
  ['login-id function', ['--test', 'supabase/functions/login-id/core.test.mjs']],
  ['push-dispatch function', ['--test', 'supabase/functions/push-dispatch/core.test.mjs', 'supabase/functions/push-dispatch/config.test.mjs']],
  ['signed Auth email hook', ['--test', 'supabase/functions/auth-email/core.test.mjs']],
  ['TEST refund handler', ['--test', 'supabase/functions/payment-refunds/core.test.mjs']],
  ['bounded server HTTP transport', ['--test', 'supabase/functions/_shared/http.test.mjs']],
  ['browser CORS and preflight authorization', ['--test', 'supabase/functions/_shared/cors.test.mjs']],
  ['shared payment handler (Android server source)', ['--test', resolve(androidDir, 'supabase/tests/razorpay-edge.test.mjs')]],
];

const results = [];
for (const [name, args] of suites) {
  const started = Date.now();
  const r = spawnSync(process.execPath, ['--liftoff-only', ...args], { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, timeout: 180000 });
  const out = (r.stdout ?? '') + (r.stderr ?? '');
  const status = r.status === 0 ? 'pass' : r.status === 2 ? 'BLOCKED' : 'FAIL';
  results.push({ name, status, duration_ms: Date.now() - started, error_code: r.error?.code ?? null });
  if (r.error) console.error(`Runner error for ${name}: ${r.error.code ?? 'UNKNOWN'}`);
  console.log(`${status.padEnd(8)} ${name}${r.status === 0 ? '' : `  (exit ${r.status})`}`);
  if (r.status !== 0) console.log(out.split('\n').filter((l) => /FAIL|BLOCKED|rror/.test(l)).slice(0, 8).map((l) => '         ' + l.slice(0, 200)).join('\n'));
}
const failed = results.filter((r) => r.status === 'FAIL').length;
const blocked = results.filter((r) => r.status === 'BLOCKED').length;
console.log(`\n${results.length - failed - blocked} passed, ${failed} failed, ${blocked} blocked`);
await mkdir(resolve(root, 'test-results'), { recursive: true });
const evidence = `test-results/backend-regression-${Date.now()}.json`;
await writeFile(resolve(root, evidence), JSON.stringify({ observed_at: new Date().toISOString(), local_only: true,
  passed: results.length - failed - blocked, failed, blocked, results }, null, 2), { flag: 'wx' });
console.log(`Evidence: ${evidence}`);
process.exit(failed ? 1 : blocked ? 2 : 0);
