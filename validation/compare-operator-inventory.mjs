// Compare a saved operator inventory with the source migrations in a disposable database.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { androidDir } from './lib/harness.mjs';
import { startPg } from './lib/pgharness.mjs';

const [snapshotPath] = process.argv.slice(2);
if (!snapshotPath) {
  console.error('Usage: node validation/compare-operator-inventory.mjs <saved-inventory.json>');
  process.exit(2);
}

const hosted = JSON.parse(await readFile(snapshotPath, 'utf8'));
const keys = {
  relations: ['schema', 'name'],
  columns: ['table', 'column'],
  functions: ['schema', 'name', 'arguments'],
  policies: ['schema', 'table', 'name'],
  triggers: ['schema', 'table', 'name'],
  constraints: ['table', 'name'],
};

function index(rows, fields) {
  const indexed = new Map();
  for (const row of rows ?? []) {
    const key = fields.map((field) => row[field]).join('.');
    if (indexed.has(key)) throw new Error(`Duplicate inventory identifier: ${key}`);
    indexed.set(key, row);
  }
  return indexed;
}

function comparison(sourceRows, hostedRows, fields) {
  const source = index(sourceRows, fields);
  const deployed = index(hostedRows, fields);
  const sourceOnly = [];
  const different = [];
  let matching = 0;
  for (const [key, sourceRow] of source) {
    const deployedRow = deployed.get(key);
    if (!deployedRow) {
      sourceOnly.push(key);
      continue;
    }
    const changedFields = Object.keys(sourceRow).filter(
      (field) => JSON.stringify(sourceRow[field]) !== JSON.stringify(deployedRow[field]),
    );
    if (changedFields.length) different.push({ key, fields: changedFields });
    else matching++;
  }
  return {
    matching,
    sourceOnly,
    hostedOnly: [...deployed.keys()].filter((key) => !source.has(key)),
    different,
  };
}

if (!hosted.inventory_complete || Object.keys(keys).some((category) => !Array.isArray(hosted.schema?.[category]))) {
  throw new Error('The saved inventory does not contain a complete schema snapshot.');
}

const sql = await readFile(join(androidDir, 'supabase/release_preflight_readonly.sql'), 'utf8');
const database = await startPg({ seed: false });
let source;
try {
  [{ release_inventory: source }] = await database.q(sql);
} finally {
  await database.stop();
}

const schema = Object.fromEntries(Object.entries(keys).map(([category, fields]) => [
  category, comparison(source[category], hosted.schema[category], fields),
]));
const evidence = {
  snapshotDate: hosted.checked_at_utc,
  migrationHistoryAvailable: hosted.schema.migration_history_available,
  serverVersions: { local: source.server_version, hosted: hosted.schema.server_version },
  privateDocumentBucket: { local: source.private_bucket, hosted: hosted.schema.private_bucket },
  hostedEdgeDeployments: hosted.functions.map(({ slug, status, version, verify_jwt }) => ({
    slug, status, version, verify_jwt,
  })),
  schema,
};

await mkdir('test-results', { recursive: true });
const output = `test-results/operator-schema-comparison-${Date.now()}.json`;
await writeFile(output, JSON.stringify(evidence, null, 2) + '\n', { flag: 'wx' });
console.table(Object.fromEntries(Object.entries(schema).map(([category, result]) => [
  category, {
    matching: result.matching,
    sourceOnly: result.sourceOnly.length,
    hostedOnly: result.hostedOnly.length,
    different: result.different.length,
  },
])));
console.log(`Evidence: ${output}`);
