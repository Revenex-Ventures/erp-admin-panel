import { readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const androidDir = 'D:/VS Code/Revenex Android';
const { PGlite } = await import(pathToFileURL(join(androidDir, 'supabase/tests/node_modules/@electric-sql/pglite/dist/index.js')).href);

async function test() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    create table auth.users(
      id uuid primary key default gen_random_uuid(),
      instance_id uuid,
      aud text,
      role text,
      email text,
      encrypted_password text,
      email_confirmed_at timestamptz,
      raw_app_meta_data jsonb,
      raw_user_meta_data jsonb,
      created_at timestamptz,
      updated_at timestamptz
    );
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create schema storage;
    create table storage.buckets(id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]);
    create table storage.objects(id uuid primary key default gen_random_uuid(), bucket_id text, name text, updated_at timestamptz default now());
    create publication supabase_realtime;
  `);

  const androidFiles = (await readdir(join(androidDir, 'supabase/migrations'))).filter(f => f.endsWith('.sql')).sort();
  for (const f of androidFiles) {
    let content = (await readFile(join(androidDir, 'supabase/migrations', f))).toString('latin1').replace(/\x97/g, '-');
    await db.exec(content);
  }

  const adminFiles = (await readdir('supabase/migrations')).filter(f => f.endsWith('.sql')).sort();
  for (const f of adminFiles) {
    await db.exec(await readFile(join('supabase/migrations', f), 'utf8'));
  }

  console.log('Migrations applied cleanly.');
  console.log('Testing supabase/seed.sql...');
  const seed = await readFile('supabase/seed.sql', 'utf8');
  await db.exec(seed);
  console.log('PASS: supabase/seed.sql executed successfully with 0 errors!');

  const profiles = await db.query('select count(*) as count from public.profiles');
  console.log(`PASS: Seeded ${profiles.rows[0].count} profiles.`);
  const receipts = await db.query('select count(*) as count from public.offline_fee_receipts');
  console.log(`PASS: Seeded ${receipts.rows[0].count} offline receipts.`);
}

test().catch(err => {
  console.error('Seed test failed:', err);
  process.exit(1);
});
