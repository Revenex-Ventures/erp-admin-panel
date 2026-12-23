import { readFile } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';

// One account per invocation. The review manifest must be independently approved.
// No operation is performed unless --execute is supplied explicitly.
const run = promisify(execFile);
const [manifestPath, id, mode] = process.argv.slice(2);
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
let db;
try {
  if (!manifestPath || !uuid.test(id ?? '') || (mode && mode !== '--execute')) throw new Error('arguments');
  const manifest = JSON.parse(await readFile(manifestPath, 'utf8'));
  const approval = manifest.approved?.find(x => x.id === id);
  const ref = manifest.projectRef;
  const connection = new URL(process.env.SHOWCASE_DB_URL);
  if (!/^[a-z0-9]{20}$/.test(ref ?? '') ||
      !(connection.hostname === `${ref}.supabase.co` || decodeURIComponent(connection.username).endsWith(`.${ref}`)) ||
      !approval?.syntheticVerified || !approval?.email) throw new Error('approval_or_project');
  const reviewScript = fileURLToPath(new URL('./review-account-deletion.mjs', import.meta.url));
  const { stdout } = await run(process.execPath, [reviewScript, manifestPath], { maxBuffer: 8 * 1024 * 1024, env: process.env });
  const result = JSON.parse(stdout).results.find(x => x.id === id);
  if (result?.decision !== 'eligible') throw new Error('dependencies_or_protection');
  db = new Client({ connectionString: process.env.SHOWCASE_DB_URL, connectionTimeoutMillis: 8000 });
  await db.connect();
  const profile = await db.query('select id,school_id,session_id,email from public.profiles where id=$1', [id]);
  if (profile.rowCount !== 1 || profile.rows[0].email.toLowerCase() !== approval.email.toLowerCase()) throw new Error('identity');
  if (!mode) { console.log('Eligible for reviewed deletion. No changes made.'); }
  else {
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!key) throw new Error('server_key_required');
    const endpoint = `https://${ref}.supabase.co/auth/v1/admin/users/${id}`;
    const headers = { apikey: key, Authorization: `Bearer ${key}` };
    const identity = await fetch(endpoint, { headers });
    if (!identity.ok || (await identity.json()).email?.toLowerCase() !== approval.email.toLowerCase()) throw new Error('auth_identity');
    const p = profile.rows[0];
    const audit = action => db.query('insert into public.audit_logs(school_id,session_id,actor_id,action,table_name,record_id) values($1,$2,null,$3,\'auth.users\',$4)', [p.school_id,p.session_id,action,id]);
    await audit('synthetic_account_delete_started');
    const response = await fetch(endpoint, { method: 'DELETE', headers });
    if (!response.ok) { await audit('synthetic_account_delete_failed'); throw new Error('auth_delete_failed'); }
    const remaining = await db.query('select exists(select 1 from auth.users where id=$1) as present', [id]);
    if (remaining.rows[0].present) throw new Error('deletion_unconfirmed');
    await audit('synthetic_account_delete_completed');
    console.log('Auth deletion verified and audited.');
  }
} catch (error) {
  console.error('Deletion stopped', /^[a-z_]+$/.test(error.message) ? error.message : 'review_required');
  process.exitCode = 1;
} finally { await db?.end().catch(() => {}); }
