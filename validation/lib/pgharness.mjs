// Real PostgreSQL harness for tests that need several simultaneous connections
// (PGlite is single-connection). Starts a throw-away server from the
// `embedded-postgres` dev dependency in a temp directory on a free port, builds
// the same database as validation/lib/harness.mjs, and hands out pooled clients.
// Nothing here touches any real project. The server version is whatever the
// package ships (PostgreSQL 19 beta at the time of writing), not Supabase's.
import { readFile, readdir, mkdtemp, rm, realpath } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, basename } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import net from 'node:net';
import pg from 'pg';
import EmbeddedPostgres from 'embedded-postgres';
import { androidDir, panelDir, IDS, SCHOOL, SESSION } from './harness.mjs';
const execFileAsync = promisify(execFile);

export { IDS, SCHOOL, SESSION };

function freePort() {
  return new Promise((res, rej) => {
    const s = net.createServer();
    s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); });
    s.on('error', rej);
  });
}
function decode(buffer) {
  let content = buffer.toString('utf8');
  if (content.includes('\uFFFD')) content = buffer.toString('latin1').replace(/\x97/g, '-');
  return content;
}

export async function startPg({ adminUpTo, seed = true } = {}) {
  if (!existsSync(join(androidDir, 'supabase/migrations'))) {
    console.error(`BLOCKED: Android migrations not found at ${androidDir}. This suite did NOT run.`);
    process.exit(2);
  }
  const dir = await mkdtemp(join(tmpdir(), 'revenex-pg-'));
  const port = await freePort();
  const server = new EmbeddedPostgres({ postgresFlags: ['-c','unix_socket_directories='], databaseDir: join(dir, 'data'), user: 'postgres', password: 'postgres', port, persistent: false, onLog: () => {}, onError: () => {} });
  await server.initialise();
  await server.start();
  await server.createDatabase('revenex');
  const url = `postgres://postgres:postgres@127.0.0.1:${port}/revenex`;
  const pool = new pg.Pool({ connectionString: url, max: 24, connectionTimeoutMillis: 10000, statement_timeout: 20000 });
  const admin = await pool.connect();
  try {
    await admin.query(`
      create role anon; create role authenticated; create role service_role;
      create schema extensions;
      create schema auth;
      create table auth.users(id uuid primary key default gen_random_uuid(), instance_id uuid, aud text, role text, email text,
        encrypted_password text, email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb, created_at timestamptz, updated_at timestamptz,
        confirmation_token text, recovery_token text, email_change_token_new text, email_change text);
      create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated, anon; grant execute on function auth.uid() to authenticated, anon;
      create schema storage; create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
      create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, updated_at timestamptz default now());
      alter table storage.objects enable row level security;
      grant usage on schema storage to authenticated; grant select, insert, delete on storage.objects to authenticated;
      create publication supabase_realtime; insert into storage.buckets(id, name, public) values('erp-documents', 'erp-documents', true);
    `);
    const androidMigDir = join(androidDir, 'supabase/migrations');
    for (const f of (await readdir(androidMigDir)).filter((x) => x.endsWith('.sql')).sort()) await admin.query(decode(await readFile(resolve(androidMigDir, f))));
    if (seed) for (const [id, email] of [[IDS.principal, 'principal@revenex.demo'], [IDS.teacher, 'teacher@revenex.demo'], [IDS.student, 'student@revenex.demo'], [IDS.parent, 'parent@revenex.demo'], [IDS.admin, 'admin@revenex.demo']])
      await admin.query('insert into auth.users (id, email) values ($1, $2) on conflict do nothing', [id, email]);
    if (seed) await admin.query(await readFile(join(androidDir, 'supabase/seed.sql'), 'utf8'));
    if (seed) await admin.query(`insert into public.profiles (id, school_id, session_id, role, name, email) values ($1, $2, $3, 'ADMIN', 'Admin Demo', 'admin@revenex.demo') on conflict do nothing`, [IDS.admin, SCHOOL, SESSION]);
    const adminMigDir = join(panelDir, 'supabase/migrations');
    const files = (await readdir(adminMigDir)).filter((f) => f.endsWith('.sql')).sort().filter((f) => !adminUpTo || f <= adminUpTo);
    for (const f of files) await admin.query(await readFile(resolve(adminMigDir, f), 'utf8'));
  } finally { admin.release(); }

  // One call = one transaction on its own connection, acting as the given user.
  async function asUser(userId, sql, params = [], opts = {}) {
    const aal = opts.aal === undefined ? 'aal2' : opts.aal;
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query('set local role authenticated');
      await c.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
      if (aal !== null) await c.query("select set_config('request.jwt.claim.aal', $1, true)", [aal]);
      const res = await c.query(sql, params);
      await c.query('commit');
      return res.rows;
    } catch (err) {
      await c.query('rollback').catch(() => {});
      throw err;
    } finally { c.release(); }
  }
  const q = async (sql, params = []) => (await pool.query(sql, params)).rows;
  async function stop() {
    // This is a newly created disposable cluster, never a shared or hosted DB.
    const target = await realpath(dir);
    const taskTempRoot = await realpath(tmpdir());
    if (dirname(target) !== taskTempRoot || !basename(target).startsWith('revenex-pg-')) {
      throw new Error('Refusing disposal outside the test-created temporary cluster');
    }
    await pool.end().catch(() => {});
    if (process.platform === 'win32') {
      // embedded-postgres uses taskkill + an exit listener on Windows. Repeated
      // full runs exposed intermittent teardown hangs. Use the matching native
      // pg_ctl with a bounded graceful stop for this exact temporary data dir.
      const pgCtl = join(panelDir, 'node_modules/@embedded-postgres/windows-x64/native/bin/pg_ctl.exe');
      if (existsSync(join(target, 'data/postmaster.pid'))) {
        await execFileAsync(pgCtl, ['stop', '-D', join(target, 'data'), '-m', 'fast', '-w', '-t', '10'],
          { timeout: 15000, windowsHide: true, maxBuffer: 65536 });
      }
      server.process = undefined;
    } else {
      await server.stop();
    }
  await rm(target, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  return { pool, asUser, q, stop, url };
}
