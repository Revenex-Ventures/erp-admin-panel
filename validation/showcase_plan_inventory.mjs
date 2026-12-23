// Local source/catalog comparison only. Writes documentation and never connects to a database.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { statements, commandText } from './lib/sql-statements.mjs';

const [snapshotFile, inspectionFile] = process.argv.slice(2);
const snapshot = JSON.parse(await readFile(snapshotFile, 'utf8'));
const inspection = JSON.parse(await readFile(inspectionFile, 'utf8'));
const live = inspection.checks;
const relationNames = new Set(Object.keys(snapshot.entries).filter(k => k.startsWith('relation:')).map(k => k.slice(9)));
const routineNames = new Set(live.routines.map(r => `${r.schema}.${r.name}`));
const rows = [];
const selected = new Set('offline_fee_receipts expenses pta_members pta_meetings admission_applications fee_structure_drafts fee_refunds payment_events school_payment_settings transport_allocations record_revisions school_login_codes push_devices account_request_limits'.split(' '));
const contracts = new Map([...selected].map(name => [name, []]));

for (const [owner, root] of [['Android', 'D:/VS Code/Revenex Android'], ['Admin', '.']]) {
  for (const file of (await readdir(`${root}/supabase/migrations`)).filter(f => f.endsWith('.sql')).sort()) {
    const source = await readFile(`${root}/supabase/migrations/${file}`, 'utf8');
    const present = [], missing = [], definitions = [];
    for (const raw of statements(source)) {
      const sql = commandText(raw);
      let kind, name;
      const relation = sql.match(/^create (?:or replace )?(?:table|view)(?: if not exists)?\s+([\w.]+)/i);
      const routine = sql.match(/^create (?:or replace )?function\s+([\w.]+)/i);
      if (relation) { kind = 'relation'; name = relation[1]; }
      else if (routine) { kind = 'routine'; name = routine[1]; }
      else {
        const policy = sql.match(/^create policy\s+(\w+)\s+on\s+([\w.]+)/i);
        const trigger = sql.match(/^create (?:or replace )?trigger\s+(\w+)[\s\S]*?\bon\s+([\w.]+)/i);
        const index = sql.match(/^create (?:unique )?index(?: if not exists)?\s+(?!on\b)([\w.]+)/i);
        if (policy) { kind = 'policy'; name = `${policy[2]}.${policy[1]}`; }
        else if (trigger) { kind = 'trigger'; name = `${trigger[2]}.${trigger[1]}`; }
        else if (index) { kind = 'index'; name = index[1]; }
      }
      if (kind) {
        const exists = kind === 'relation' ? relationNames.has(name)
          : kind === 'routine' ? routineNames.has(name)
            : kind === 'index' ? Object.keys(snapshot.entries).some(k => k.startsWith('index:') && k.endsWith(`.${name}`))
              : Object.hasOwn(snapshot.entries, `${kind}:${name}`);
        (exists ? present : missing).push(`${kind} ${name}`);
        if (routine) {
          const delimiter = sql.match(/\$(?:[A-Za-z_][\w]*)?\$/)?.[0];
          if (delimiter) {
            const body = sql.slice(sql.indexOf(delimiter) + delimiter.length, sql.lastIndexOf(delimiter));
            const fingerprint = createHash('md5').update(body).digest('hex');
            const matches = live.routines.filter(r => `${r.schema}.${r.name}` === name);
            if (matches.length) definitions.push(`${name} ${matches.some(r => r.body_fingerprint === fingerprint) ? 'body matches one hosted overload' : 'body differs; inspect final signature/version'}`);
          }
        }
      }
      if (/^create (?:table|policy|(?:unique )?index|trigger)\b/i.test(sql)) {
        for (const table of selected) {
          const pattern = new RegExp(`\\b(?:public\\.)?${table}\\b`);
          if (pattern.test(sql)) contracts.get(table).push({ owner, file, sql });
        }
      }
    }
    rows.push({ owner, file, present, missing, definitions });
  }
}

const lines = ['# All 56 migration sources compared with the hosted showcase', '',
  'Planning evidence only. No migration was executed by this planning turn. The refreshed hosted catalog contains 2,193 entries. A full snapshot initially timed out, then completed after disabling JIT compilation for the inspection session. Routine body checks also use a separate read-only routine inventory. Local apply receipts for batches 04/05 were discovered and are reported separately from this turn.', '',
  'A represented name does not prove its complete definition, signature, grants, body or historical migration version. Function body comparisons use exact text fingerprints and can differ because of whitespace or later intentional replacements. Unnamed indexes and dynamically created objects require their batch verification. The standard migration ledger is absent.', '',
  '| Repository / migration | Represented markers | Absent markers | Decision |', '| --- | ---: | ---: | --- |'];
for (const row of rows) {
  const decision = row.missing.length ? (row.present.length ? 'Partial; select missing/final definitions' : 'Absent declared markers; inspect dependencies') : 'Markers represented; preserve and compare final behavior';
  lines.push(`| ${row.owner} / \`${row.file}\` | ${row.present.length} | ${row.missing.length} | ${decision} |`);
}
for (const row of rows) {
  lines.push('', `## ${row.owner} ${row.file}`, '',
    `Represented markers — ${row.present.join(', ') || 'No direct marker found'}.`, '',
    `Absent markers — ${row.missing.join(', ') || 'None among directly declared markers'}.`);
  if (row.definitions.length) lines.push('', ...row.definitions.map(text => `- ${text}.`));
}
await writeFile('docs/SHOWCASE_MIGRATION_INVENTORY.md', `${lines.join('\n')}\n`);
const detail = ['# Source SQL contracts for the 14 missing feature tables', '',
  'Reference appendix for the consolidated plan. These are historical source declarations, not an executable reconciliation script. Select final policies, function guards and grants described in the plan. Install each trigger once and preserve hosted objects. Each CREATE TABLE includes its primary/unique/check/foreign-key constraints. Additional ALTER constraints and transitive function dependencies are identified in the plan.', ''];
for (const [table, items] of contracts) {
  detail.push(`## public.${table}`, '');
  for (const item of items) detail.push(`Source — ${item.owner} \`${item.file}\`.`, '', '```sql', item.sql, '```', '');
}
await writeFile('docs/SHOWCASE_OBJECT_CONTRACTS.md', `${detail.join('\n')}\n`);
console.log(JSON.stringify({ sources_compared: rows.length, feature_tables: contracts.size, read_only_source_analysis: true }));
