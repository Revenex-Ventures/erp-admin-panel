// Read-only preparation from exactly four reviewed current definitions.
import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import pg from 'pg';
process.loadEnvFile('.env.showcase.local');
const client = new pg.Client({ connectionString: process.env.SHOWCASE_DB_URL, connectionTimeoutMillis: 15000 });
const expected = new Map([['erp_private.admission_lock', 1], ['public.assign_student_transport', 1], ['public.confirm_document_inspection', 1], ['public.publish_result_batch', 3]]);
try {
  await client.connect(); await client.query("begin read only;set local statement_timeout='10s'");
  const routines = (await client.query("select n.nspname||'.'||p.proname name,pg_get_function_identity_arguments(p.oid) arguments,pg_get_functiondef(p.oid) definition from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.prokind='f' and n.nspname||'.'||p.proname=any($1::text[]) order by 1", [[...expected.keys()]])).rows;
  assert.equal(routines.length, expected.size);
  const updates = routines.map(row => {
    assert.equal((row.definition.match(/'40001'/g) ?? []).length, expected.get(row.name));
    return { ...row, next: row.definition.replaceAll("'40001'", "'PT409'") };
  });
  await client.query('rollback');
  const header = `-- Application conflicts must return HTTP 409 without serialization retry.\n-- Supabase KB: high-cpu-and-infinite-transaction-retries-when-using-custom-error-codes-in-rpc-functions-77326b\n-- Changes only six explicit stale-object/version SQLSTATE literals in four current\n-- functions. Keeps signatures, validations, RLS, ownership, grants and all rows.\n-- Genuine PostgreSQL serialization failures are unaffected.\nbegin;\nset local lock_timeout='3s';\nset local statement_timeout='30s';\n\n`;
  const sql = header + updates.map(row => `-- ${row.name}(${row.arguments})\n${row.next.trim()};\n`).join('\n') + "\nnotify pgrst,'reload schema';\ncommit;\n";
  const file = 'supabase/migrations/202612140041_postgrest_conflicts.sql';
  await writeFile(file, sql, { flag: 'wx' });
  const evidence = `test-results/showcase-conflict-preparation-${Date.now()}.json`;
  await writeFile(evidence, JSON.stringify({ observed_at: new Date().toISOString(), file, routines: updates.map(row => ({ name: row.name, arguments: row.arguments, replacements: expected.get(row.name), previous_sha256: createHash('sha256').update(row.definition).digest('hex'), next_sha256: createHash('sha256').update(row.next).digest('hex') })), sha256: createHash('sha256').update(sql).digest('hex') }, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({ prepared: true, routines: updates.length, replacements: 6, file, evidence }));
} catch (error) { await client.query('rollback').catch(() => {}); console.error(JSON.stringify({ prepared: false, code: error.code ?? 'PREPARATION_FAILED' })); process.exitCode = 1; }
finally { await client.end().catch(() => {}); }
