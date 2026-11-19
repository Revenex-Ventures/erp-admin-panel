# Disposable Postgres validation (local, reproducible)

Local-only validation of the panel migrations against a real PostgreSQL engine.
Nothing here touches any live project. No secrets; fixtures are synthetic.

## Route
- Server: `apt-get download postgresql-14` + `dpkg -x` into /tmp (no root, no docker).
  Binaries at /tmp/pgsrv/usr/lib/postgresql/14/bin; cluster at /tmp/pgsrv/data, port 55432.
- Shim: `shim.sql` creates the Supabase primitives the real migrations rely on:
  roles anon/authenticated/service_role, `auth.users`, `auth.uid()` backed by the
  `request.jwt.claim.sub` GUC, storage.buckets/objects, pgcrypto, and the
  `supabase_realtime` publication. LOCAL VALIDATION ONLY - never apply anywhere real.

## Run
1. initdb + start the extracted server (see session history /tmp/pgsrv/log).
2. `psql -f shim.sql` on a fresh database.
3. Apply the 8 real migrations from the Android repo in filename order
   (0007 needs `iconv -f WINDOWS-1252 -t UTF-8` first: the repo file carries
   two 0x97 bytes in notification strings - pre-existing, reported, left unchanged).
4. Apply supabase/migrations/202611180009 through 202611180016 in order.
5. `psql -f full_test.sql` - seeds two synthetic schools and runs the suite;
   every check prints PASS / ### FAIL.

## Result (2026-11-19, PostgreSQL 14.24, second run)

Suite now 83 checks. Added L1-L5/I1-I2/E1-E2: staff add/edit allowed on
library_books, inventory and events; parent writes denied; delete refused (no
grant); cross-tenant reads denied. Earlier: A7 (deactivated admin cannot mark
attendance) and
AT1-AT7 covering the panel's attendance save path against the app's own RLS:
admin marks and corrects a roll call via upsert on
(student_id, session_id, attendance_date, session_slot), one row kept;
marked_by spoof, parent, unassigned teacher and cross-tenant reads denied.

## Result (2026-11-19, PostgreSQL 14.24)

Migration 0017 (admin accounts) added: profiles.deactivated_at plus hardened
tenant/role helpers that treat a deactivated profile as having no access, so a
banned user's already-issued JWT is cut off at the database, not at token
expiry. Suite now 66 checks (A1-A6: deactivated staff/teacher read and write
denial, self-row-only visibility, unaffected schools, reactivation restore).
The admin-accounts edge function is a portable handler (core.mjs + thin Deno
wrapper index.ts) with `node --test` coverage (13 tests) and a live
handler-path run (15 checks) against the self-hosted GoTrue+PostgREST stack:
real create/reset/deactivate, cross-tenant 404s, teacher 403, self-target 409,
issued-token data access cut on deactivate, banned sign-in refused, audit rows.

## Result (2026-11-18, PostgreSQL 14.24)
All checks green: tenant isolation, counter-payment lifecycle (cash immediate,
cheque pending->cleared/bounced, idempotency, double-settle, overpayment,
role and tenant denials), payment-field trigger both directions, panel write
paths with least-privilege grants, Next Year Fees draft/copy/preview/publish
(matching by admissionNumber), leave review with audit + notification,
expenses (E1-E6), and the fee-record totals guard (S1-S8: discount below
paid rejected, removal after partial payment allowed, paid overshoot and
negative totals rejected, RPC overpayment rejected), school settings
(G1-G7: profile upsert/read/update audited, session dates saved + audited,
inverted dates rejected, teacher and cross-tenant denials), and PTA
(P1-P6: staff CRUD + audit, teacher and cross-tenant denials), and
delete-aware audit (D1-D4: expense/member/meeting deletes audited via an
OLD-aware trigger; no-op updates still skipped).

Bugs this caught that mock/static checks missed (all fixed before the green run):
- 0009 profiles_staff_read infinite recursion (self-subquery on profiles).
- 0009 staff-write policies had no table grants: every panel write failed.
- 0011 publish/preview matched students by id, dead code in production
  (students.id is globally unique; re-enrollment creates a new id). Now matches
  by admissionNumber. Also a typed-record and a paren syntax error.

Known limits: PG14.24 vs managed Supabase Postgres; auth.uid() emulated, not
real JWT; RLS exercised over SQL not PostgREST; no storage/realtime/edge
runtime; concurrency lock-verified by design, not load-tested.
