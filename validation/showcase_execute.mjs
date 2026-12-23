// Operator-only incremental execution. Never log driver messages or connection settings.
import pg from 'pg';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { statements, commandText } from './lib/sql-statements.mjs';
const [mode, file] = process.argv.slice(2);
if (!['inspect', 'rehearse', 'apply'].includes(mode)) throw new Error('Use inspect | rehearse SQL_FILE | apply SQL_FILE');
const ref = 'nhaxnuaxyqkgnlkwpqkw';
let client; let currentStatement;
try {
  const url = new URL(process.env.SHOWCASE_DB_URL);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !(url.hostname === `db.${ref}.supabase.co` ||
    (url.hostname.endsWith('.pooler.supabase.com') && decodeURIComponent(url.username) === `postgres.${ref}`))) throw new Error();
  client = new pg.Client({ connectionString: process.env.SHOWCASE_DB_URL, connectionTimeoutMillis: 15000, application_name: 'revenex_reviewed_incremental' });
  await client.connect();
  await mkdir('test-results', { recursive: true });
  const evidence = { observed_at: new Date().toISOString(), project_ref: ref, mode };
  if (mode === 'inspect') {
    await client.query('begin read only');
    await client.query("set local statement_timeout='30s'");
    evidence.routines = (await client.query("select n.nspname as schema, p.proname as name, pg_get_function_identity_arguments(p.oid) as arguments, pg_get_functiondef(p.oid) as definition from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','erp_private') and p.prokind='f' and not exists(select 1 from pg_depend d where d.classid='pg_proc'::regclass and d.objid=p.oid and d.deptype='e')")).rows;
    const tables = (await client.query("select schemaname,tablename from pg_tables where schemaname in ('public','erp_private') or (schemaname='auth' and tablename='users') order by 1,2")).rows;
    evidence.records = [];
    for (const t of tables) {
      const name = `"${t.schemaname}"."${t.tablename}"`;
      const r = await client.query(`select count(*)::int as count, md5(coalesce(string_agg(h,'' order by h),'')) as fingerprint from (select md5(to_jsonb(t)::text) h from ${name} t) s`);
      evidence.records.push({ table: `${t.schemaname}.${t.tablename}`, ...r.rows[0] });
    }
    await client.query('rollback');
    const path = `test-results/showcase-baseline-${Date.now()}.json`;
    await writeFile(path, JSON.stringify(evidence, null, 2), { flag: 'wx' });
    console.log(JSON.stringify({ inspected: true, tables: evidence.records.length, routines: evidence.routines.length, evidence: path }));
  } else {
    const path = resolve(file);
    if (!path.startsWith(resolve('supabase/reconciliation') + '\\') &&
      path !== resolve('supabase/migrations/202612140041_postgrest_conflicts.sql')) throw new Error();
    const sql = await readFile(path, 'utf8');
    evidence.file = file; evidence.sha256 = createHash('sha256').update(sql).digest('hex');
    const commands = statements(sql).filter(s => commandText(s) && !/^(begin|commit|rollback)\s*;?$/i.test(commandText(s)));
    await client.query('begin');
    await client.query("set local lock_timeout='3s'; set local statement_timeout='45s'");
    await client.query("select pg_advisory_xact_lock(hashtextextended('revenex-showcase-migrations',0))");
    for (let i = 0; i < commands.length; i++) {
      evidence.statement = i + 1;
      currentStatement = i + 1;
      await client.query(commands[i]);
    }
    await client.query(mode === 'apply' ? 'commit' : 'rollback');
    evidence.success = true; evidence.statements = commands.length;
    const output = `test-results/showcase-${mode}-${Date.now()}.json`;
    await writeFile(output, JSON.stringify(evidence, null, 2), { flag: 'wx' });
    console.log(JSON.stringify({ ...evidence, evidence: output }));
  }
} catch (error) {
  await client?.query('rollback').catch(() => {});
  console.error(JSON.stringify({ success: false, statement: currentStatement, code: error.code ?? 'EXECUTION_FAILED', position: error.position ?? null, routine: error.routine ?? null }));
  process.exitCode = 1;
} finally { await client?.end().catch(() => {}); }
