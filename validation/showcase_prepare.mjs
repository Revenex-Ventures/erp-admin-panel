// Explicit incremental selection against the 14 December hosted inventory.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { statements, commandText } from './lib/sql-statements.mjs';
const roots = ['D:/VS Code/Revenex Android', '.'];
const output = []; const review = []; const deferred = [];
for (const root of roots) {
  const folder = `${root}/supabase/migrations`;
  for (const file of (await readdir(folder)).filter(f => f.endsWith('.sql')).sort()) {
    if (root !== '.' && file < '202610300020') continue;
    const raw = await readFile(`${folder}/${file}`, 'utf8');
    const source = raw.includes('\uFFFD') ? (await readFile(`${folder}/${file}`)).toString('latin1') : raw;
    let selected = 0;
    for (const original of statements(source)) {
      let s = commandText(original);
      if (!s || /^(begin|commit)\s*;?$/i.test(s)) continue;
      // Phase 02 already exists and is stricter. Retain its table, policies and audit.
      if (file.includes('0014_school_settings') && !(
        /^(create or replace function|revoke|grant).*erp_private\.school_member/i.test(s) || /academic_sessions|session_dates_order|session_staff_dates|audit_session_dates/.test(s)
      )) continue;
      // Do not replace/remove an existing object merely for idempotency.
      if (/^drop trigger if exists/i.test(s) || /drop constraint if exists session_dates_order/i.test(s)) continue;
      // All four inspection-enforcing triggers await the matching deployed inspector.
      if (file.startsWith('202610300024') && /^create trigger/i.test(s) && !s.startsWith('create trigger document_inspection_fields')) {
        deferred.push({ file, reason: 'Matching inspect-document release required', statement: s.split('\n')[0] }); continue;
      }
      // Keep the existing server usable until its replacement is deployed. The new
      // actor-authorized reservation RPC is installed; no new legacy grant is added.
      if (file.startsWith('202612130030') && /^revoke execute on function public.reserve_razorpay_order/i.test(s)) {
        deferred.push({ file, reason: 'Matching razorpay-payments release required', statement: s }); continue;
      }
      // Replace this policy within the newly created table without DROP.
      if (/^drop policy push_devices_read_own/i.test(s)) continue;
      if (file.startsWith('202612130029') && /^create policy push_devices_read_own/i.test(s))
        s = 'alter policy push_devices_read_own on public.push_devices using (user_id=auth.uid() and erp_private.school_member(school_id));';
      // Canonical migration 16 replaces audit triggers just created by 12/15.
      if (file.startsWith('202611180016') && /^create trigger/i.test(s)) s = s.replace(/^create trigger/i, 'create or replace trigger');
      if (/^(delete|update|truncate|drop)\s/i.test(s)) throw new Error(`Unreviewed destructive statement in ${file}`);
      output.push(`-- Source: ${file}\n${s}`); selected++;
    }
    review.push({ file, sha256: createHash('sha256').update(raw).digest('hex'), selected });
  }
}
const preflight = `do $preflight$ begin
  if to_regclass('public.student_id_cards') is null or to_regclass('public.school_profile') is null then
    raise exception 'Expected hosted-only contracts missing'; end if;
  if to_regclass('public.expenses') is not null or to_regclass('public.admission_applications') is not null then
    raise exception 'Partial or applied batch: inspect before retry'; end if;
end $preflight$;`;
await writeFile('supabase/reconciliation/showcase_04_incremental_contracts.sql', `-- Reviewed incremental adaptation; see docs/SHOWCASE_EXECUTION_2026-12-14.md\nbegin;\n${preflight}\n${output.join('\n\n')}\nnotify pgrst, 'reload schema';\ncommit;\n`);
await writeFile('test-results/showcase-selection.json', JSON.stringify({ review, deferred, statements: output.length }, null, 2));
console.log(JSON.stringify({ sources: review.length, statements: output.length, deferred }, null, 2));
