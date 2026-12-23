import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { androidDir, panelDir } from './lib/harness.mjs';

const manifest = JSON.parse(await readFile(join(panelDir, 'docs/BACKEND_RELEASE_MANIFEST.json'), 'utf8'));
const roots = new Map([['android-base', androidDir], ['admin-canonical', panelDir], ['android-legacy', androidDir]]);
const folder = 'supabase/migrations';
const actual = [];
for (const owner of ['android-base', 'admin-canonical']) {
  const files = await readdir(join(roots.get(owner), folder));
  actual.push(...files.filter(name => name.endsWith('.sql')).sort().map(name => [owner, `${folder}/${name}`]));
}
assert.deepEqual(manifest.migrations.map(file => [file.repository, file.path]), actual, 'Migration ownership, order or inventory differs');
assert.equal(manifest.migration_count, actual.length, 'Migration count differs');
const localVersions = actual.map(([, path]) => path.split('/').at(-1).split('_')[0]);
assert.equal(new Set(localVersions).size, actual.length, 'Duplicate migration version');
for (const file of [...manifest.migrations, ...manifest.functions]) {
  const content = await readFile(join(roots.get(file.repository), file.path));
  assert.equal(createHash('sha256').update(content).digest('hex'), file.sha256, `Checksum mismatch for ${file.path}`);
}
console.log(`Manifest verified for ${actual.length} ordered migrations and ${manifest.functions.length} Edge source files.`);

const [command, first, second] = process.argv.slice(2);
if (command === 'snapshot' && first && !second) {
  const { startPg } = await import('./lib/pgharness.mjs');
  const sql = await readFile(join(panelDir, 'validation/catalog_snapshot.sql'), 'utf8');
  const db = await startPg({ seed: false });
  try {
    const results = await db.pool.query(sql);
    const snapshot = results.find(result => result.rows[0]?.snapshot).rows[0].snapshot;
    await writeFile(first, `${JSON.stringify(snapshot, null, 2)}\n`, { flag: 'wx' });
    console.log(`Exported ${Object.keys(snapshot.entries).length} local catalog entries.`);
  } finally {
    await db.stop();
  }
} else if (command === 'prepare' && first && !second) {
  const output = resolve(first);
  const configPath = 'supabase/config.toml';
  const [adminConfig, androidConfig] = await Promise.all([panelDir, androidDir].map(root => readFile(join(root, configPath), 'utf8')));
  // The package has no linked project, provider credentials, or seed data.
  await mkdir(output);
  for (const file of [...manifest.migrations, ...manifest.functions]) {
    const target = join(output, file.path);
    await mkdir(dirname(target), { recursive: true });
    await copyFile(join(roots.get(file.repository), file.path), target);
  }
  const config = `project_id = "revenex-staging-package"\n\n[db.seed]\nenabled = false\n\n${adminConfig}\n${androidConfig.replace(/^project_id[^\r\n]*\r?\n/, '')}`;
  await writeFile(join(output, configPath), config, { flag: 'wx' });
  await writeFile(join(output, 'BACKEND_RELEASE_MANIFEST.json'), `${JSON.stringify(manifest, null, 2)}\n`, { flag: 'wx' });
  console.log('Prepared a local Supabase package with 8 function entries. No remote project was contacted.');
} else if (command === 'diff' && first && second) {
  const [expected, hosted] = await Promise.all([first, second].map(async path => JSON.parse(await readFile(path, 'utf8'))));
  for (const snapshot of [expected, hosted]) assert.equal(snapshot.catalog_version, 1, 'Unsupported catalog format');
  const missing = Object.keys(expected.entries).filter(key => !Object.hasOwn(hosted.entries, key)).sort();
  const additional = Object.keys(hosted.entries).filter(key => !Object.hasOwn(expected.entries, key)).sort();
  const changed = Object.keys(expected.entries).filter(key => Object.hasOwn(hosted.entries, key)
    && !isDeepStrictEqual(expected.entries[key], hosted.entries[key])).sort();
  console.log(JSON.stringify({ missing, additional, changed }, null, 2));
  if (missing.length || additional.length || changed.length) process.exitCode = 1;
} else if (command === 'ledger' && first && !second) {
  const hosted = (await readFile(first, 'utf8')).trim().split(/\s+/).filter(Boolean);
  assert(hosted.every(version => /^\d+$/.test(version)), 'Use a text file with migration version numbers only');
  const missing = localVersions.filter(version => !hosted.includes(version));
  const additional = hosted.filter(version => !localVersions.includes(version));
  console.log(JSON.stringify({ matching: localVersions.length - missing.length, missing, additional }, null, 2));
  if (missing.length || additional.length) process.exitCode = 1;
} else if (command) {
  throw new Error('Use [prepare NEW_DIRECTORY | snapshot OUTPUT.json | diff LOCAL.json HOSTED.json | ledger VERSIONS.txt].');
}
