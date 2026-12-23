// Read-only hosted drift probe for migration 202612140042 transport fleet registry.
// Loads SHOWCASE_DB_URL from the ignored env file; never logs connection settings
// or row contents. Performs SELECTs only and writes a local evidence receipt.
import { writeFile } from 'node:fs/promises';
import pg from 'pg';
process.loadEnvFile('.env.showcase.local');
const client = new pg.Client({ connectionString: process.env.SHOWCASE_DB_URL, connectionTimeoutMillis: 15000 });
const TABLES = ['transport_vehicles', 'transport_staff', 'transport_route_crew'];
const FUNCTIONS = ['save_transport_vehicle', 'delete_transport_vehicle', 'save_transport_staff', 'delete_transport_staff', 'set_route_crew'];
try {
  await client.connect();
  await client.query('begin read only');
  const tables = (await client.query(
    "select table_name from information_schema.tables where table_schema='public' and table_name = any($1) order by 1", [TABLES])).rows.map((r) => r.table_name);
  const functions = (await client.query(
    `select p.proname, pg_get_function_identity_arguments(p.oid) as arguments
     from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='public' and p.proname = any($1) order by 1,2`, [FUNCTIONS])).rows;
  const helper = (await client.query(
    `select count(*)::int c from pg_proc p join pg_namespace n on n.oid=p.pronamespace
     where n.nspname='erp_private' and p.proname='transport_date'`)).rows[0].c;
  const routes = (await client.query('select count(*)::int c from public.transport_routes')).rows[0].c;
  const allocations = (await client.query('select count(*)::int c from public.transport_allocations')).rows[0].c;
  await client.query('rollback');
  const clean = tables.length === 0 && functions.length === 0 && helper === 0;
  const file = `test-results/showcase-transport-fleet-probe-${Date.now()}.json`;
  await writeFile(file, JSON.stringify({
    observed_at: new Date().toISOString(), clean, tables, functions,
    helper_present: helper === 1, route_rows: routes, allocation_rows: allocations,
  }, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({ clean, tables: tables.length, functions: functions.length, helper: helper === 1, route_rows: routes, allocation_rows: allocations, evidence: file }));
  if (!clean) process.exitCode = 1;
} catch (error) {
  console.error(JSON.stringify({ success: false, code: error.code ?? 'FAILED' }));
  process.exitCode = 1;
} finally {
  await client.end().catch(() => {});
}
