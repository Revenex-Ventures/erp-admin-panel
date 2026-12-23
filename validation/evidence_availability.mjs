// Read-only availability audit for the surviving verification receipts.
// The 2026-12-14 Playwright cleanup removed historical ignored evidence. This
// script records which referenced files still exist, records hashes and key
// facts from the surviving receipts, and labels the incident inventory.
import { createHash } from 'node:crypto';
import { readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const root = process.cwd();
const inventoryPath = 'test-results/recovery/missing-receipts-20261214.json';
const surviving = {
  catalog: 'test-results/showcase-final-catalog-1797260092668.json',
  comparison: 'test-results/showcase-source-comparison-1797260090971.json',
  baseline: 'test-results/showcase-baseline-1797260127103.json',
  android: 'test-results/showcase-android-principal-1797260136752.json',
  release: 'test-results/admin-release-candidate-1797260189744.json',
};
const worktree = 'docs/CODEX_WORKTREE_STATUS_2026-12-14.json';
const recoveryFiles = [
  'test-results/recovery/execution-summary-20261214.json',
  'test-results/recovery/lint-daemon-markers-20261214.json',
  inventoryPath,
];

async function digest(path) {
  return createHash('sha256').update(await readFile(join(root, path))).digest('hex');
}

async function exists(path) {
  try {
    const info = await stat(join(root, path));
    return info.isFile();
  } catch {
    return false;
  }
}

const evidence = {
  observed_at: new Date().toISOString(),
  mode: 'read-only file availability audit',
  incident: 'Playwright default-output cleanup removed historical receipts; see docs/EVIDENCE_RECOVERY_2026-12-14.md',
  missing_inventory: { path: inventoryPath, entries: 0, still_absent: 0, unexpectedly_present: [] },
  surviving: {},
  recovery: [],
  worktree_inventory: worktree,
  checks: [],
  success: false,
};

function check(name, ok, detail) {
  evidence.checks.push({ name, ok, detail });
  if (!ok) evidence.success = false;
}

const inventory = JSON.parse(await readFile(join(root, inventoryPath), 'utf8'));
evidence.missing_inventory.entries = inventory.missing.length;
for (const path of inventory.missing) {
  if (await exists(path)) evidence.missing_inventory.unexpectedly_present.push(path);
  else evidence.missing_inventory.still_absent += 1;
}

for (const [name, path] of Object.entries(surviving)) {
  const present = await exists(path);
  evidence.surviving[name] = { path, present };
  if (present) evidence.surviving[name].sha256 = await digest(path);
  check(`surviving ${name}`, present, path);
}

for (const path of recoveryFiles) {
  const present = await exists(path);
  evidence.recovery.push({ path, present });
  check(`recovery ${path}`, present, path);
}

check('worktree inventory present', await exists(worktree), worktree);

const catalog = JSON.parse(await readFile(join(root, surviving.catalog), 'utf8'));
const sections = Object.fromEntries(catalog.sections.map((section) => [section.name ?? section.title ?? 'unnamed', section.rows]));
const sectionCounts = Object.fromEntries(
  catalog.sections.map((section, index) => [`section_${index}`, Array.isArray(section.rows) ? section.rows.length : 0]),
);
evidence.catalog_section_counts = sectionCounts;
check('catalog captured 180 routines', sectionCounts.section_5 === 180, String(sectionCounts.section_5));
check('catalog captured 319 constraints', sectionCounts.section_1 === 319, String(sectionCounts.section_1));

const comparison = JSON.parse(await readFile(join(root, surviving.comparison), 'utf8'));
evidence.comparison_counts = {
  matched: comparison.matched.length,
  changed: comparison.changed.length,
  hosted_only: comparison.hosted_only.length,
};
check('comparison retained 166 matched bodies', comparison.matched.length === 166, String(comparison.matched.length));
check('comparison changed bodies recorded', comparison.changed.length >= 1, String(comparison.changed.length));
check('comparison preserves hosted-only routines', comparison.hosted_only.length === 13, String(comparison.hosted_only.length));

const baseline = JSON.parse(await readFile(join(root, surviving.baseline), 'utf8'));
evidence.baseline_counts = { records: baseline.records.length, routines: baseline.routines.length, mode: baseline.mode };
check('baseline is the 69-table checkpoint', baseline.records.length === 69, String(baseline.records.length));
check('baseline records 180 routines', baseline.routines.length === 180, String(baseline.routines.length));

const android = JSON.parse(await readFile(join(root, surviving.android), 'utf8'));
evidence.android = { checks: android.checks.length, package: android.package, physical_device: android.physical_device, success: android.success };
check('physical Android receipt available', android.physical_device === true && android.success === true, android.package);

const release = JSON.parse(await readFile(join(root, surviving.release), 'utf8'));
evidence.release = {
  files: release.files.length,
  scan: release.private_configuration_scan,
  deployment: release.deployment,
};
check('release candidate has 12 assets', release.files.length === 12, String(release.files.length));
check('release configuration scan passed', release.private_configuration_scan === 'PASS', release.private_configuration_scan);

check('no missing receipt reappeared', evidence.missing_inventory.unexpectedly_present.length === 0, String(evidence.missing_inventory.still_absent));
evidence.success = evidence.checks.every((entry) => entry.ok);

const out = `test-results/recovery/evidence-availability-${Date.now()}.json`;
await writeFile(out, JSON.stringify(evidence, null, 2), { flag: 'wx' });
console.log(JSON.stringify({ success: evidence.success, surviving: Object.keys(evidence.surviving).length, missing: evidence.missing_inventory.still_absent, evidence: out }));
if (!evidence.success) process.exitCode = 1;
