# Implementation report

Running log of the master plan execution. Every result below was produced by a command run in this session on branch `wip/reconciliation`.

## Phase 1: Baseline (done)

- **T1.1** Branch `wip/reconciliation` created from `main`; all dirty and untracked work committed as `405002e`. Nothing discarded.
- **T1.2/T1.3** Six baseline commands run; see `docs/BASELINE_RESULTS.md`. All passed. Lint: 0 errors, 16 warnings.

## Phase 2: Architecture docs (done)

Created `docs/MIGRATION_OWNERSHIP.md`, `docs/ARCHITECTURE_DECISIONS.md`, `docs/SCREEN_BACKEND_MATRIX.md`, `docs/POLICY_DECISIONS.md`. No code changes.

## Phase 3: Security and data corrections

### T3.1 Edge Function `admin-accounts` (done)
Files: `supabase/functions/admin-accounts/core.mjs`, `core.test.mjs`.
- Callers with `deactivated_at` set get 403 on every action, before any auth-admin call.
- `student_id`, `student_ids` and `section_ids` are validated against the caller's school and session before anything is created. Unknown ids give 400, a student who already has a login gives 409. Link fields that do not fit the role give 400.
- Parent link inserts ignore duplicates; duplicate ids in one request collapse.
- Failure after the profile insert undoes section, teacher, link and profile rows, then deletes the auth user.
- Reactivation (`set_active` with `active: true`) is covered by a test.
- Result: `node --test supabase/functions/admin-accounts/core.test.mjs`: 22 tests, 22 pass (was 15).
- Deferred: `must_change_password` flag. The `profiles` column does not exist yet; it ships in migration `...023`.

### T3.2 Fee publication approval (done)
Files: `supabase/migrations/202612010019_fee_publication_approval.sql`, `src/api.ts`, `src/pages/NextYearFees.tsx`, `mock/supabase.mjs`, `validation/fee_publication.test.mjs`, `validation/lib/harness.mjs`, `validation/full_test.sql`, `validation/reconcile_test.mjs`.
- New table `fee_publication_approvals` (no client policies), RPCs `approve_fee_publication`, `revoke_fee_publication`, `fee_publication_status`; `publish_fee_structure` now needs an unexpired, unused, unrevoked approval and consumes it with a row lock.
- UI: Approve publishing, Publish and Withdraw approval actions; the unreachable `confirmPublish` modal is replaced by a working approve/publish dialog; draft load errors are shown.
- Result: `node validation/fee_publication.test.mjs`: 23 checks, all pass (publish without approval 42501; teacher, parent and deactivated admin denied; direct table access and forged insert denied; 24 hour window; single use; expired and revoked refused; audit rows; failed publish leaves approval unconsumed).
- Mock: publish without approval returns 403 `42501`; approve then publish works once (checked over HTTP).
- `validation/full_test.sql` was edited for the new gate (N5a, N8a, an approve call) but **was not run**: no `psql` on this machine. Run it on a machine with PostgreSQL before relying on it.
- `validation/reconcile_test.mjs` hard-coded "exactly 10 admin migrations"; changed to "at least 10".
- Re-ran after the change: reconcile 10/10, attendance 8/8.

### T3.3 Seed and second school (done)
Files: `supabase/seed.sql`, `validation/test_seed.mjs`, `validation/lib/harness.mjs`.
- Payload keys now match `src/types.ts` for expenses, library, inventory, transport, leave requests and teachers. Events added.
- Second school `school_demo_02` (Riverdale Public School) with its own session, users, students, fees, notices and more.
- `auth.identities` rows and empty-string token columns added (GoTrue sign-in needs both). Passwords are hashed at seed time with `pgcrypto` instead of the earlier hard-coded hash string, which was not a verified bcrypt of the demo password.
- `academic_sessions` upsert now restores name, school and dates.
- `test_seed.mjs` rewritten on the shared harness: runs the seed twice, checks payload shapes, identities, token columns, password hashes, relationships, and tenant isolation as real users for both schools. 33 checks, all pass.
- Not changed: `mock/fixtures.json` keeps one school. The mock server does not enforce tenancy, so a second mock school would prove nothing.
- Not verified: actual sign-in against GoTrue (needs a hosted or self-hosted Supabase; Phase 10).

### T3.4 Storage and indexes (done, narrower than planned)
Files: `supabase/migrations/202612010020_storage_and_indexes.sql`, `validation/storage_notifications.test.mjs`.
- Reading the Android base showed the bucket is already private, storage policies already key off tenant-scoped `file_metadata`, and notifications already grant `UPDATE(is_read)` with a recipient-only policy. I did not add duplicate policies. The migration only adds three indexes.
- Test proves it: owner and same-school principal read an object; another school's admin and a same-school parent cannot; cross-tenant object and metadata inserts are denied; a user can mark only their own notification read and cannot change other columns. 13 checks, all pass.
- Not done: signed URL helper in `api.ts` (belongs with the Documents work in Phase 5). Staging upload/download check needs a hosted project.

## Commits so far

`405002e` WIP, then one commit each for T3.1, T3.2, T3.3, T3.4 and the Phase 2 docs.

## Not run / blocked

- `validation/full_test.sql` (needs PostgreSQL).
- Anything against a hosted Supabase project (no credentials, none created).
- Android app cross-verification (read-only inspection planned in Phase 8).

## Next

Phase 4: admissions workflow.
