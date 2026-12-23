// Anonymous, read-only API/deployment discovery; never log keys or response bodies.
import { writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
process.loadEnvFile('.env.local');
const origin = process.env.VITE_SUPABASE_URL;
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY;
assert.equal(new URL(origin).hostname, 'nhaxnuaxyqkgnlkwpqkw.supabase.co');
assert(key && (key.startsWith('sb_publishable_') || JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role === 'anon'));
const headers = { apikey: key };
const result = { observed_at: new Date().toISOString(), tables: [], functions: [] };
try {
  for (const table of ['profiles','school_profile','expenses','pta_members','pta_meetings','offline_fee_receipts',
    'admission_applications','record_revisions','school_login_codes','school_payment_settings','payment_events',
    'fee_refunds','push_devices','transport_allocations','school_reporting_periods','attendance_summaries','result_publication_scopes']) {
    const r = await fetch(`${origin}/rest/v1/${table}?select=*&limit=0`, { headers, signal: AbortSignal.timeout(15000) });
    result.tables.push({ table, status: r.status });
  }
  for (const name of ['admin-accounts','login-id','push-dispatch','auth-email','payment-refunds','razorpay-payments','inspect-document','revenex-ai']) {
    const r = await fetch(`${origin}/functions/v1/${name}`, { method: 'OPTIONS', headers: { ...headers, Origin: 'http://localhost:5173' }, signal: AbortSignal.timeout(15000) });
    result.functions.push({ name, status: r.status });
  }
  result.success = result.tables.every(t => [200,401,403].includes(t.status));
} catch { result.success = false; result.failure = 'HTTP_PROBE_FAILED'; process.exitCode = 1; }
const path = `test-results/showcase-http-${Date.now()}.json`;
await writeFile(path, JSON.stringify(result, null, 2), { flag: 'wx' });
console.log(JSON.stringify({ ...result, evidence: path }, null, 2));
