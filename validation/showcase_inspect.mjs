// Read-only hosted catalog inspection. Never print connection settings or driver messages.
import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const config = resolve(root, '.env.showcase.local');
if (!process.env.SHOWCASE_DB_URL && existsSync(config)) process.loadEnvFile(config);
if (!process.env.SHOWCASE_DB_URL) {
  console.error('BLOCKED: SHOWCASE_DB_URL is unavailable. Configure the ignored .env.showcase.local file.');
  process.exit(2);
}

let target;
try {
  target = new URL(process.env.SHOWCASE_DB_URL);
} catch {
  console.error('BLOCKED: the configured connection string is invalid.');
  process.exit(2);
}
const ref = 'nhaxnuaxyqkgnlkwpqkw';
const direct = target.hostname === `db.${ref}.supabase.co`;
const pooler = target.hostname.endsWith('.pooler.supabase.com')
  && decodeURIComponent(target.username) === `postgres.${ref}`;
if (!['postgres:', 'postgresql:'].includes(target.protocol) || (!direct && !pooler)) {
  console.error('BLOCKED: connection target does not match the canonical showcase project.');
  process.exit(2);
}

const client = new pg.Client({
  connectionString: process.env.SHOWCASE_DB_URL,
  connectionTimeoutMillis: 15000,
  application_name: 'revenex_showcase_readonly_catalog',
});
let stage = 'connection';
try {
  await client.connect();
  // This catalog query has many branches. Avoid long JIT compilation in this session.
  await client.query('set jit=off');
  stage = 'database_metadata';
  await client.query('begin read only');
  await client.query("set local statement_timeout='15s'");
  const { rows: metadata } = await client.query("select current_database() as database, current_setting('server_version') as server_version");
  const { rows: exists } = await client.query("select to_regclass('supabase_migrations.schema_migrations') is not null as ledger_present");
  let migrations = null;
  if (exists[0].ledger_present) {
    const result = await client.query("select version, to_jsonb(m)->>'name' as name from supabase_migrations.schema_migrations m order by version");
    migrations = result.rows;
  }
  await client.query('rollback');
  console.log(JSON.stringify({ connected: true, project_ref: ref, ...metadata[0], ledger_present: exists[0].ledger_present }));
  stage = 'catalog_snapshot';
  const sql = await readFile(resolve(root, 'validation/catalog_snapshot.sql'), 'utf8');
  const results = await client.query(sql.replace("statement_timeout = '15s'", "statement_timeout = '60s'"));
  const snapshot = results.find(result => result.rows[0]?.snapshot)?.rows[0].snapshot;
  if (!snapshot) throw Object.assign(new Error(), { code: 'CATALOG_RESULT_MISSING' });
  const output = resolve(root, 'test-results', `showcase-catalog-${Date.now()}.json`);
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify({ ...snapshot, observed_at: new Date().toISOString(), migrations }, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({
    connected: true, project_ref: ref, ...metadata[0],
    ledger_present: exists[0].ledger_present,
    entries: Object.keys(snapshot.entries).length,
    catalog_file: output,
  }, null, 2));
} catch (error) {
  await client.query('rollback').catch(() => {});
  console.error(JSON.stringify({ inspected: false, stage, code: error.code ?? 'INSPECTION_FAILED' }));
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
