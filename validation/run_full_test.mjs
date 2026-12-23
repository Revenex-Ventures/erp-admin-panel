// Runs validation/full_test.sql (the 80+ check RLS suite) on a throw-away PostgreSQL.
//   node validation/run_full_test.mjs
// The SQL file was written for psql. psql meta-commands are dropped and the
// statements are sent one at a time so a statement that errors does not stop the run
// (psql behaves the same way). Every SELECT that returns PASS or "### FAIL" is reported.
import { readFile } from 'node:fs/promises';
import { startPg } from './lib/pgharness.mjs';

function split(sql) {
  const out = []; let cur = ''; let dollar = null; let quote = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (!quote && !dollar && ch === '-' && sql[i + 1] === '-') { const e = sql.indexOf('\n', i); i = e < 0 ? sql.length : e - 1; continue; }
    if (!dollar && ch === "'") quote = !quote;
    if (!quote && ch === '$') {
      const m = sql.slice(i).match(/^\$[A-Za-z_]*\$/);
      if (m) { if (!dollar) dollar = m[0]; else if (dollar === m[0]) dollar = null; cur += m[0]; i += m[0].length - 1; continue; }
    }
    cur += ch;
    if (ch === ';' && !quote && !dollar) { if (cur.trim()) out.push(cur.trim()); cur = ''; }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

const db = await startPg({ seed: false });
let pass = 0, fail = 0, errors = 0;
try {
  const sql = (await readFile(new URL('./full_test.sql', import.meta.url), 'utf8')).split('\n').filter((l) => !l.startsWith('\\')).join('\n');
  const c = await db.pool.connect();
  try {
    // The suite sets only request.jwt.claim.sub. Grant an aal2 assurance level for the
    // whole run so privileged staff writes pass; explicit aal1 denial is tested separately.
    await c.query("select set_config('request.jwt.claim.aal', 'aal2', false)");
    for (const stmt of split(sql)) {
      try {
        const res = await c.query(stmt);
        for (const r of Array.isArray(res) ? res : [res]) for (const row of r.rows ?? []) {
          const text = Object.values(row)[0];
          if (typeof text !== 'string') continue;
          if (text.startsWith('PASS')) pass++;
          else if (text.startsWith('### FAIL')) { fail++; console.log(text); }
        }
      } catch (e) { errors++; console.log(`ERROR (${e.code}): ${e.message.slice(0, 160)}\n   in: ${stmt.replace(/\s+/g, ' ').slice(0, 140)}`); }
    }
  } finally { c.release(); }
} finally { await db.stop(); }
console.log(`\n${pass} PASS, ${fail} FAIL, ${errors} statement errors`);
process.exit(fail || errors ? 1 : 0);
