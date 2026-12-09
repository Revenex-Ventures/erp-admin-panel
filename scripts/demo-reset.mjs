#!/usr/bin/env node
// Guarded demo reset. Dry run by default.
//
//   APP_ENV=demo DEMO_DATABASE_URL=postgres://... DEMO_ALLOWED_HOSTS=db.abcd.supabase.co \
//     node scripts/demo-reset.mjs --confirm db.abcd.supabase.co --execute
//
// Refuses unless ALL of these hold:
//   * APP_ENV is exactly "demo" (and NODE_ENV is not "production")
//   * DEMO_DATABASE_URL host is listed in DEMO_ALLOWED_HOSTS
//   * the host is not listed in PRODUCTION_DB_HOSTS (optional deny list)
//   * --confirm repeats the host name
// The SQL then adds its own check: it deletes nothing if the database holds any
// school whose id does not start with "school_demo_".
// Needs the psql client installed. The URL is read from the environment only and is never printed.
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve, dirname } from 'node:path';

export function checkGuards(env, argv) {
  const problems = [];
  if (env.APP_ENV !== 'demo') problems.push(`APP_ENV must be exactly "demo" (found ${JSON.stringify(env.APP_ENV ?? null)}).`);
  if ((env.NODE_ENV ?? '').toLowerCase() === 'production') problems.push('NODE_ENV is production.');
  let host = '';
  try { host = new URL(env.DEMO_DATABASE_URL ?? '').hostname; } catch { /* handled below */ }
  if (!host) problems.push('DEMO_DATABASE_URL is missing or not a valid URL.');
  const allowed = (env.DEMO_ALLOWED_HOSTS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (allowed.length === 0) problems.push('DEMO_ALLOWED_HOSTS must list the demo database host(s).');
  else if (host && !allowed.includes(host)) problems.push(`Host ${host} is not in DEMO_ALLOWED_HOSTS.`);
  const denied = (env.PRODUCTION_DB_HOSTS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (host && denied.includes(host)) problems.push(`Host ${host} is listed in PRODUCTION_DB_HOSTS.`);
  const i = argv.indexOf('--confirm');
  if (i < 0 || argv[i + 1] !== host) problems.push(`Pass --confirm ${host || '<host>'} to confirm the target.`);
  return { ok: problems.length === 0, problems, host };
}

const here = dirname(fileURLToPath(import.meta.url));
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { ok, problems, host } = checkGuards(process.env, process.argv.slice(2));
  if (!ok) {
    console.error('Demo reset refused:');
    for (const p of problems) console.error(` - ${p}`);
    process.exit(2);
  }
  const execute = process.argv.includes('--execute');
  const files = [resolve(here, '../supabase/demo_reset.sql'), resolve(here, '../supabase/seed.sql')];
  console.log(`Target host: ${host}`);
  console.log(`Would run: ${files.map((f) => f.split(/[\\/]/).slice(-2).join('/')).join(' then ')}`);
  if (!execute) { console.log('Dry run only. Add --execute to run it.'); process.exit(0); }
  for (const f of files) {
    const r = spawnSync('psql', [process.env.DEMO_DATABASE_URL, '-v', 'ON_ERROR_STOP=1', '-f', f], { stdio: 'inherit' });
    if (r.status !== 0) { console.error(`Stopped: ${f} failed (exit ${r.status ?? 'psql not found'}).`); process.exit(1); }
  }
  console.log('Demo data reset and reseeded.');
}
