// Compare all baseline rows. Read-only: the transaction is opened READ ONLY.
//
// Usage: node validation/showcase_preservation.mjs <baseline.json> [--mode=raw|exclude-synthetic] [--exclude-schools=id,id]
//
// The 2026-12-14 evidence incident removed the original 64-table baseline.
// test-results/showcase-baseline-1797260127103.json is the reviewed 69-table
// replacement. It was recorded as a raw full-table snapshot (synthetic rows
// included), so raw mode is the default: a later run must find the same rows and
// fingerprints. It proves later runs did not alter observed rows, but it cannot
// prove preservation relative to the lost original baseline.
//
// A baseline recorded with synthetic exclusions can be compared with
// --mode=exclude-synthetic, which subtracts the synthetic schools/users in the
// ignored acceptance fixture. Review that fixture scope before using it.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import pg from 'pg';
process.loadEnvFile('.env.showcase.local');

const baselinePath = process.argv[2];
assert(baselinePath, 'Pass the reviewed baseline receipt as the first argument.');
const args = process.argv.slice(3);
const modeArg = args.find((arg) => arg.startsWith('--mode='));
const mode = modeArg ? modeArg.slice('--mode='.length) : 'raw';
assert(['raw', 'exclude-synthetic'].includes(mode), `Unknown mode ${mode}`);
// Operational tables are device/anti-abuse rows that the running product may
// legitimately create, refresh or revoke without a data-preservation event.
// They are never exempted silently: the observed drift is recorded verbatim.
const operationalTables = args
  .filter((arg) => arg.startsWith('--operational-tables='))
  .flatMap((arg) => arg.slice('--operational-tables='.length).split(','))
  .filter(Boolean);
const ALLOWED_OPERATIONAL = new Set(['public.push_delivery', 'public.push_devices', 'public.login_lookup_limits', 'public.account_request_limits', 'public.backend_request_limits']);
for (const table of operationalTables) assert(ALLOWED_OPERATIONAL.has(table), `Not an operational table: ${table}`);
const extraSchools = args
  .filter((arg) => arg.startsWith('--exclude-schools='))
  .flatMap((arg) => arg.slice('--exclude-schools='.length).split(','))
  .filter(Boolean);

const baselineRaw = await readFile(baselinePath, 'utf8');
const baseline = JSON.parse(baselineRaw);
assert(Array.isArray(baseline.records) && baseline.records.length > 0, 'Baseline has no records array.');
assert(baseline.routines, 'Baseline has no routines snapshot.');
for (const row of baseline.records) {
  assert(row.table && Number.isInteger(row.count) && typeof row.fingerprint === 'string', `Malformed baseline record ${row.table}`);
}

let schools = [];
let users = [];
if (mode === 'exclude-synthetic') {
  const fixture = JSON.parse(await readFile('.local/showcase-auth-acceptance.json', 'utf8'));
  schools = [...new Set([fixture.school, fixture.otherSchool, ...(fixture.schools ?? []), ...extraSchools].filter(Boolean))];
  users = Object.values(fixture.users ?? {}).map((user) => user.id).filter(Boolean);
} else {
  assert(extraSchools.length === 0, '--exclude-schools only applies to --mode=exclude-synthetic');
}

const db = new pg.Client({ connectionString: process.env.SHOWCASE_DB_URL, connectionTimeoutMillis: 15000 });
const evidence = {
  observed_at: new Date().toISOString(),
  baseline: baselinePath,
  baseline_sha256: createHash('sha256').update(baselineRaw).digest('hex'),
  baseline_records: baseline.records.length,
  baseline_routines: baseline.routines.length,
  mode,
  excluded_schools: schools,
  excluded_auth_users: users.length,
  checked_tables: [],
  missing_tables: [],
  changed_tables: [],
  new_operational_rows: [],
  operational_changes: [],
};
try {
  await db.connect();
  await db.query("begin read only;set local statement_timeout='30s';set local jit=off");
  for (const table of baseline.records) {
    const [schema, name] = table.table.split('.');
    assert(/^[a-z_]+$/.test(schema) && /^[a-z_]+$/.test(name), `Unsafe table name ${table.table}`);
    const present = (await db.query('select to_regclass($1) is not null as present', [table.table])).rows[0].present;
    if (!present) {
      evidence.missing_tables.push(table.table);
      continue;
    }
    let filter = 'true';
    const params = [];
    if (mode === 'exclude-synthetic') {
      filter = "coalesce(to_jsonb(t)->>'school_id','') <> all($1::text[])";
      params.push(schools);
      if (table.table === 'public.schools') filter = 'id <> all($1::text[])';
      if (table.table === 'auth.users') {
        filter = 'id <> all($1::uuid[])';
        params[0] = users;
      }
    }
    const actual = (
      await db.query(
        `select count(*)::int as count,md5(coalesce(string_agg(h,'' order by h),'')) as fingerprint from (select md5(to_jsonb(t)::text) h from "${schema}"."${name}" t where ${filter}) q`,
        params,
      )
    ).rows[0];
    evidence.checked_tables.push(table.table);
    // Login ID's production resolver writes hashed anti-abuse buckets without a
    // school_id. With synthetic exclusions an empty baseline table can gain new
    // operational rows; never exempt a nonempty baseline, and retain the exact
    // observed count. Raw mode has no exemption.
    if (mode === 'exclude-synthetic' && table.table === 'public.login_lookup_limits' && table.count === 0 && actual.count > 0) {
      evidence.new_operational_rows.push({ table: table.table, baseline_count: 0, new_count: actual.count });
      continue;
    }
    if (actual.count !== table.count || actual.fingerprint !== table.fingerprint) {
      if (operationalTables.includes(table.table)) {
        evidence.operational_changes.push({
          table: table.table,
          baseline: { count: table.count, fingerprint: table.fingerprint },
          observed: { count: actual.count, fingerprint: actual.fingerprint },
        });
      } else {
        evidence.changed_tables.push(table.table);
      }
    }
  }
  await db.query('rollback');
  evidence.success = evidence.changed_tables.length === 0 && evidence.missing_tables.length === 0;
  if (!evidence.success) process.exitCode = 1;
} catch (error) {
  await db.query('rollback').catch(() => {});
  evidence.success = false;
  evidence.failure = { code: error.code ?? 'FAILED' };
  process.exitCode = 1;
} finally {
  await db.end().catch(() => {});
  const file = `test-results/showcase-preservation-${Date.now()}.json`;
  await writeFile(file, JSON.stringify(evidence, null, 2), { flag: 'wx' });
  console.log(
    JSON.stringify({
      success: evidence.success,
      mode,
      tables: evidence.checked_tables.length,
      missing_tables: evidence.missing_tables,
      changed_tables: evidence.changed_tables,
      new_operational_rows: evidence.new_operational_rows,
      operational_changes: evidence.operational_changes,
      evidence: file,
    }),
  );
}
