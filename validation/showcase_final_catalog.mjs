// Read-only post-execution metadata acceptance. Never logs connection settings.
import { readFile, writeFile } from 'node:fs/promises';
import pg from 'pg';
process.loadEnvFile('.env.showcase.local');
const client = new pg.Client({ connectionString: process.env.SHOWCASE_DB_URL, connectionTimeoutMillis: 15000 });
try {
  await client.connect();
  const results = await client.query(await readFile('validation/showcase_plan_verification.sql', 'utf8'));
  const sections = results.filter(result => result.rows.length).map(result => ({ fields: result.fields.map(field => field.name), rows: result.rows }));
  const tables = sections.find(section => section.fields.includes('rls_enabled'))?.rows ?? [];
  const constraints = sections.find(section => section.fields.includes('convalidated'))?.rows ?? [];
  const triggers = sections.find(section => section.fields.includes('tgenabled'))?.rows ?? [];
  const expected = ['assignment_inspected_object', 'material_inspected_object', 'mark_inspected_object', 'submission_inspected_object'];
  const success = tables.length === 14 && tables.every(table => table.present && table.rls_enabled) &&
    constraints.every(constraint => constraint.convalidated) && expected.every(name => triggers.some(trigger => trigger.tgname === name && trigger.tgenabled === 'O'));
  const file = `test-results/showcase-final-catalog-${Date.now()}.json`;
  await writeFile(file, JSON.stringify({ observed_at: new Date().toISOString(), success, sections }, null, 2), { flag: 'wx' });
  console.log(JSON.stringify({ success, feature_tables: tables.length, constraints: constraints.length, document_triggers_enabled: expected.length, evidence: file }));
  if (!success) process.exitCode = 1;
} catch (error) {
  await client.query('rollback').catch(() => {});
  console.error(JSON.stringify({ success: false, code: error.code ?? 'FAILED' }));
  process.exitCode = 1;
} finally { await client.end().catch(() => {}); }
