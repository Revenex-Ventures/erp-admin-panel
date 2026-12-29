// Shared PGlite harness for the backend validation suites: applies the 24
// Android migrations, a synthetic seed user set, and every admin migration in
// this repo. The Android repo is read-only; nothing is written to it.
//
// REVENEX_ANDROID_DIR overrides discovery of the sibling Android checkout.
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
export const panelDir = resolve(here, '..', '..');
const androidSibling = resolve(panelDir, '..', 'REVENEX-Android-App');
const legacySibling = resolve(panelDir, '..', 'Revenex Android');
export const androidDir = process.env.REVENEX_ANDROID_DIR
  ?? (existsSync(join(legacySibling, 'supabase/migrations')) && !existsSync(join(androidSibling, 'supabase/migrations'))
    ? legacySibling
    : androidSibling);

export const IDS = {
  principal: '00000000-0000-0000-0000-000000000001',
  teacher: '00000000-0000-0000-0000-000000000002',
  student: '00000000-0000-0000-0000-000000000003',
  parent: '00000000-0000-0000-0000-000000000004',
  admin: '00000000-0000-0000-0000-000000000007',
};
export const SCHOOL = 'revenex_demo';
export const SESSION = 'demo_2026';

function decode(buffer) {
  let content = buffer.toString('utf8');
  if (content.includes('\uFFFD')) content = buffer.toString('latin1').replace(/\x97/g, '-');
  return content;
}

export async function bootstrap({ adminUpTo } = {}) {
  const pgliteEntry = join(androidDir, 'supabase/tests/node_modules/@electric-sql/pglite/dist/index.js');
  if (!existsSync(pgliteEntry) || !existsSync(join(androidDir, 'supabase/migrations'))) {
    console.error(`BLOCKED: Android repo (migrations and PGlite) not found at ${androidDir}.`);
    console.error('Set REVENEX_ANDROID_DIR to a checkout with supabase/migrations and supabase/tests/node_modules. This suite did NOT run.');
    process.exit(2);
  }
  const { PGlite } = await import(pathToFileURL(pgliteEntry).href);
  const { pgcrypto } = await import(pathToFileURL(join(androidDir, 'supabase/tests/node_modules/@electric-sql/pglite/dist/contrib/pgcrypto.js')).href);
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema extensions; create extension pgcrypto with schema extensions;
    create schema auth;
    create table auth.users(
      id uuid primary key default gen_random_uuid(), instance_id uuid, aud text, role text, email text,
      encrypted_password text, email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb,
      created_at timestamptz, updated_at timestamptz,
      confirmation_token text, recovery_token text, email_change_token_new text, email_change text);
    create table auth.identities(
      id uuid primary key default gen_random_uuid(), user_id uuid not null references auth.users(id) on delete cascade,
      provider_id text not null, identity_data jsonb not null, provider text not null,
      last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz,
      unique(provider_id, provider));
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth to authenticated, anon; grant execute on function auth.uid() to authenticated, anon;
    create schema storage; create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, updated_at timestamptz default now());
    alter table storage.objects enable row level security;
    grant usage on schema storage to authenticated; grant select, insert, delete on storage.objects to authenticated;
    create publication supabase_realtime; insert into storage.buckets(id, name, public) values('erp-documents', 'erp-documents', true);
  `);
  const androidMigDir = join(androidDir, 'supabase/migrations');
  for (const f of (await readdir(androidMigDir)).filter((x) => x.endsWith('.sql')).sort()) {
    await db.exec(decode(await readFile(resolve(androidMigDir, f))));
  }
  for (const [id, email] of [
    [IDS.principal, 'principal@revenex.demo'], [IDS.teacher, 'teacher@revenex.demo'],
    [IDS.student, 'student@revenex.demo'], [IDS.parent, 'parent@revenex.demo'], [IDS.admin, 'admin@revenex.demo'],
  ]) await db.query('insert into auth.users (id, email) values ($1, $2) on conflict do nothing', [id, email]);
  await db.exec(await readFile(join(androidDir, 'supabase/seed.sql'), 'utf8'));
  await db.query(`insert into public.profiles (id, school_id, session_id, role, name, email)
    values ($1, $2, $3, 'ADMIN', 'Admin Demo', 'admin@revenex.demo') on conflict do nothing`, [IDS.admin, SCHOOL, SESSION]);

  const adminMigDir = join(panelDir, 'supabase/migrations');
  const adminFiles = (await readdir(adminMigDir)).filter((f) => f.endsWith('.sql')).sort()
    .filter((f) => !adminUpTo || f <= adminUpTo);
  for (const f of adminFiles) await db.exec(await readFile(resolve(adminMigDir, f), 'utf8'));

  async function asUser(userId, sql, params = [], opts = {}) {
    const aal = opts.aal === undefined ? 'aal2' : opts.aal;
    await db.exec('begin');
    try {
      await db.exec('set local role authenticated');
      await db.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
      if (aal !== null) await db.query("select set_config('request.jwt.claim.aal', $1, true)", [aal]);
      const res = await db.query(sql, params);
      await db.exec('commit');
      return res.rows;
    } catch (err) {
      await db.exec('rollback');
      throw err;
    }
  }
  return { db, asUser, adminFiles };
}

let failures = 0;
export function pass(msg) { console.log(`PASS: ${msg}`); }
export async function rejectsWith(promise, code, msg) {
  try { await promise; } catch (err) {
    if (err.code === code) { pass(msg); return; }
    failures++; console.error(`FAIL: ${msg}: got ${err.code} ${err.message}`); return;
  }
  failures++; console.error(`FAIL: ${msg}: no error raised`);
}
export function check(cond, msg) {
  if (cond) pass(msg); else { failures++; console.error(`FAIL: ${msg}`); }
}
export function finish(title) {
  if (failures) { console.error(`\n${title}: ${failures} failure(s)`); process.exit(1); }
  console.log(`\n=== ${title} passed ===`);
}
