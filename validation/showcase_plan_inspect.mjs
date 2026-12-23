// Read-only aggregate preconditions for planning. No migration or row mutation path.
import { writeFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import pg from 'pg';

process.loadEnvFile(resolve('.env.showcase.local'));
const target = new URL(process.env.SHOWCASE_DB_URL);
const ref = 'nhaxnuaxyqkgnlkwpqkw';
if (!(target.hostname === `db.${ref}.supabase.co` ||
  (target.hostname.endsWith('.pooler.supabase.com') && decodeURIComponent(target.username) === `postgres.${ref}`))) {
  throw new Error('Unexpected showcase target');
}
const client = new pg.Client({ connectionString: process.env.SHOWCASE_DB_URL, connectionTimeoutMillis: 15000 });
const evidence = { checks: {}, observed_at: new Date().toISOString() };
let stage = 'connect';
try {
  await client.connect();
  await client.query("begin read only; set local statement_timeout='30s'");
  const checks = {
    session_date_order: 'select count(*)::int as conflicts from public.academic_sessions where starts_on > ends_on',
    transport_scope_duplicates: 'select count(*)::int as conflicts from (select school_id,session_id,id from public.transport_routes group by 1,2,3 having count(*)>1) q',
    fees_non_numeric: "select count(*)::int as conflicts from public.fee_records where coalesce(payload->>'paidAmount','0') !~ '^[0-9]+$' or coalesce(payload->>'totalFee','0') !~ '^[0-9]+$'",
    fees_paid_above_total: "select count(*)::int as conflicts from public.fee_records where case when coalesce(payload->>'paidAmount','0') ~ '^[0-9]+$' and coalesce(payload->>'totalFee','0') ~ '^[0-9]+$' then coalesce(payload->>'paidAmount','0')::numeric > coalesce(payload->>'totalFee','0')::numeric else false end",
    receipt_event_duplicates: 'select count(*)::int as conflicts from (select payment_id from public.fee_payment_receipts group by 1 having count(*)>1) q',
    revoked_card_count: 'select count(*)::int as records from public.student_id_cards where revoked',
    counts: 'select (select count(*) from public.profiles)::int as profiles, (select count(*) from auth.users)::int as auth_users, (select count(*) from public.file_metadata)::int as file_metadata, (select count(*) from public.student_id_cards)::int as student_cards',
    relations: "select n.nspname as schema,c.relname as name,c.relkind,c.relrowsecurity as rls from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','erp_private') and c.relkind in ('r','p','v','m') order by 1,2",
    routines: "select n.nspname as schema,p.proname as name,pg_get_function_identity_arguments(p.oid) as arguments,md5(p.prosrc) as body_fingerprint from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','erp_private') and p.prokind='f' and not exists(select 1 from pg_depend d where d.classid='pg_proc'::regclass and d.objid=p.oid and d.deptype='e') order by 1,2,3",
    policy_inventory: "select schemaname,tablename,policyname,cmd from pg_policies where schemaname in ('public','erp_private') order by 1,2,3",
    constraints_invalid: "select n.nspname as schema,c.relname as table_name,k.conname as constraint_name from pg_constraint k join pg_class c on c.oid=k.conrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','erp_private') and not k.convalidated order by 1,2,3",
  };
  for (const [name, sql] of Object.entries(checks)) {
    stage = name;
    evidence.checks[name] = (await client.query(sql)).rows;
  }
  await client.query('rollback');
  await mkdir('test-results', { recursive: true });
  const file = `test-results/showcase-plan-preflight-${Date.now()}.json`;
  await writeFile(file, JSON.stringify(evidence, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({ inspected: true, file, checks: Object.fromEntries(Object.entries(evidence.checks).filter(([name]) => !['policy_inventory', 'counts', 'relations', 'routines'].includes(name))) }, null, 2));
} catch (error) {
  await client.query('rollback').catch(() => {});
  console.error(JSON.stringify({ inspected: false, stage, code: error.code ?? 'FAILED' }));
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
