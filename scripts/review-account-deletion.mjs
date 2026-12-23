import { Client } from 'pg';
import { readFile } from 'node:fs/promises';
import { deletionDecision } from './account-deletion-policy.mjs';

// Read-only review. Approval is an operator attestation, never inferred from an email domain.
const quote = value => '"' + value.replaceAll('"', '""') + '"';
const db = new Client({ connectionString: process.env.SHOWCASE_DB_URL, connectionTimeoutMillis: 8000, statement_timeout: 10000 });
try {
  if (!process.env.SHOWCASE_DB_URL) throw new Error('configuration');
  const manifest = process.argv[2] ? JSON.parse(await readFile(process.argv[2], 'utf8')) : { approved: [] };
  if (!Array.isArray(manifest.approved)) throw new Error('manifest');
  await db.connect();
  await db.query('begin isolation level repeatable read read only');
  const keep = await db.query('select id from auth.users where lower(email)=lower($1)', ['prasannamate1754@gmail.com']);
  if (keep.rowCount !== 1) throw new Error('protected_identity');
  const users = await db.query('select u.id,p.id as profile_id,p.role,p.school_id from auth.users u left join public.profiles p on p.id=u.id order by u.id');
  const keys = await db.query(`select n.nspname as schema_name,r.relname as table_name,
    pn.nspname as parent_schema,pr.relname as parent_table,co.conname,co.confdeltype,
    json_agg(json_build_array(a.attname,b.attname) order by k.ord) as columns
    from pg_constraint co join pg_class r on r.oid=co.conrelid join pg_namespace n on n.oid=r.relnamespace
    join pg_class pr on pr.oid=co.confrelid join pg_namespace pn on pn.oid=pr.relnamespace
    join lateral unnest(co.conkey,co.confkey) with ordinality k(c,p,ord) on true
    join pg_attribute a on a.attrelid=co.conrelid and a.attnum=k.c
    join pg_attribute b on b.attrelid=co.confrelid and b.attnum=k.p
    where co.contype='f' and co.confrelid in ('auth.users'::regclass,'public.profiles'::regclass)
    group by n.nspname,r.relname,pn.nspname,pr.relname,co.conname,co.confdeltype`);
  const approved = new Map(manifest.approved.map(x => [x.id, x]));
  const referencesById = new Map(users.rows.map(user => [user.id, []]));
  for (const key of keys.rows) {
    if (key.confdeltype === 'c' && (key.schema_name === 'auth' ||
        (key.schema_name === 'public' && key.table_name === 'profiles' && key.parent_schema === 'auth'))) continue;
    const join = key.columns.map(([child, parent]) => `c.${quote(child)}=p.${quote(parent)}`).join(' and ');
    const parent = `${quote(key.parent_schema)}.${quote(key.parent_table)}`;
    const child = `${quote(key.schema_name)}.${quote(key.table_name)}`;
    const counts = await db.query(`select p.id,count(*)::int n from ${child} c join ${parent} p on ${join} group by p.id`);
    for (const row of counts.rows) referencesById.get(row.id)?.push({ table: `${key.schema_name}.${key.table_name}`, constraint: key.conname, count: row.n });
  }
  const results = [];
  for (const user of users.rows) {
    const references = referencesById.get(user.id);
    const decision = deletionDecision({ id: user.id, keepId: keep.rows[0].id, approvedIds: new Set(approved.keys()),
      syntheticVerified: approved.get(user.id)?.syntheticVerified === true && Boolean(user.profile_id), references });
    results.push({ id: user.id, role: user.role, decision, references });
  }
  await db.query('rollback');
  console.log(JSON.stringify({ mode: 'read-only', results }, null, 2));
} catch (error) {
  await db.query('rollback').catch(() => {});
  console.error('Account review failed', error.code ?? 'configuration or identity check');
  process.exitCode = 1;
} finally { await db.end().catch(() => {}); }
