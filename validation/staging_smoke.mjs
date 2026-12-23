// Read-only staging smoke check. Run AFTER migrations, seed and the Edge Function are deployed:
//   STAGING_URL=https://<ref>.supabase.co STAGING_ANON_KEY=<publishable key> \
//   STAGING_ADMIN_EMAIL=admin@revenex.demo STAGING_PASSWORD='DemoPass123!' node validation/staging_smoke.mjs
// It signs in as seeded demo users, reads only, and writes nothing. Exit 2 when not configured.
const { STAGING_URL: url, STAGING_PROJECT_REF: ref, STAGING_ANON_KEY: key, STAGING_PASSWORD: pw } = process.env;
const adminEmail = process.env.STAGING_ADMIN_EMAIL ?? 'admin@revenex.demo';
if (!url || !ref || !key || !pw) {
  console.error('BLOCKED: set STAGING_URL, STAGING_PROJECT_REF, STAGING_ANON_KEY and STAGING_PASSWORD for synthetic staging.');
  process.exit(2);
}
const original = URL.canParse(url) ? new URL(url) : null;
if (!/^[a-z0-9]{20}$/.test(ref) || ref === 'nhaxnuaxyqkgnlkwpqkw' ||
  original?.origin !== `https://${ref}.supabase.co` || original.href !== `${original.origin}/`) {
  console.error('Refusing: the URL must match the separate managed staging project reference.');
  process.exit(1);
}
let anonJwt = false;
try { anonJwt = JSON.parse(Buffer.from(key.split('.')[1] ?? '', 'base64url').toString()).role === 'anon'; } catch { /* Publishable keys are not JWTs. */ }
if (!/^sb_publishable_[\w-]+$/.test(key) && !anonJwt) {
  console.error('Refusing: use a Supabase publishable or legacy anon key.');
  process.exit(1);
}

const stagingFetch = (path, options) => fetch(new URL(path, original), {
  ...options, redirect: 'error', signal: AbortSignal.timeout(15_000),
});

let failures = 0;
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}: ${msg}`); if (!ok) failures++; };
const h = (token) => ({ apikey: key, Authorization: `Bearer ${token ?? key}`, 'content-type': 'application/json' });
async function signIn(email) {
  const r = await stagingFetch('/auth/v1/token?grant_type=password', { method: 'POST', headers: h(), body: JSON.stringify({ email, password: pw }) });
  return r.ok ? (await r.json()).access_token : null;
}
const get = async (token, path) => { const r = await stagingFetch(`/rest/v1/${path}`, { headers: h(token) }); return { status: r.status, rows: r.ok ? await r.json() : [] }; };
const aal = (t) => JSON.parse(Buffer.from(t.split('.')[1], 'base64url').toString()).aal;

const anon = await get(null, 'students?select=id&limit=1');
check([200, 401, 403].includes(anon.status) && anon.rows.length === 0, 'anonymous caller reads no students');

const admin = await signIn(adminEmail);
check(!!admin, 'synthetic staging administrator can sign in with a password');
if (admin) {
  check(aal(admin) === 'aal1', 'password sign-in alone is aal1 (the panel then requires TOTP)');
  const me = await get(admin, 'profiles?select=id,school_id,role&limit=50');
  const mine = me.rows.find((p) => ['ADMIN', 'PRINCIPAL'].includes(p.role));
  check(!!mine, 'admin profile is readable');
  const schools = new Set((await get(admin, 'students?select=school_id&limit=1000')).rows.map((r) => r.school_id));
  check(!!mine && schools.size === 1 && schools.has(mine.school_id), 'admin sees synthetic students only in the account school');
  for (const t of ['notices', 'leave_requests', 'fee_records', 'attendance', 'notifications', 'offline_fee_receipts', 'expenses']) {
    const r = await get(admin, `${t}?select=id&limit=1`);
    check(r.status === 200, `admin can read ${t} (HTTP ${r.status})`);
  }
  const fn = await stagingFetch('/functions/v1/admin-accounts', { method: 'POST', headers: h(admin), body: JSON.stringify({ action: 'list' }) });
  check(fn.status === 403, `admin-accounts refuses an aal1 token (HTTP ${fn.status}; 503 means ADMIN_ACCOUNTS_ENABLED is not set)`);
}
for (const email of ['accountant@revenex.demo', 'teacher@revenex.demo', 'parent@revenex.demo']) {
  const t = await signIn(email);
  if (!t) { check(false, 'expected staging role account could not sign in'); continue; }
  const r = await get(t, 'expenses?select=id&limit=1');
  check([200, 401, 403].includes(r.status) && r.rows.length === 0, 'restricted staging role reads no expenses');
}
console.log(failures ? `\n${failures} failure(s)` : '\nstaging smoke passed');
process.exit(failures ? 1 : 0);
