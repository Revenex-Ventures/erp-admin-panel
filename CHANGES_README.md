# Changes made on branch `wip/reconciliation`

Summary of everything changed since `main` (commit `322f9a1`). Nothing has been pushed to GitHub. All work is in local commits for review.

Full per-task detail and test output: `docs/IMPLEMENTATION_REPORT.md`.

## Status

| Phase | Status |
| --- | --- |
| 1 Baseline and preserving earlier work | Done |
| 2 Architecture docs | Done |
| 3 Security and data fixes (T3.1 to T3.4) | Done |
| 4 Admissions workflow | Done |
| 5 to 10 Module completion, rollover, demo tooling, Android review, CI/E2E tests, staging | **Not started** |

The panel is not production ready. Nothing has run against a hosted Supabase project.

## What changed

### Earlier uncommitted work, now committed (commit `405002e`)
Attendance and notice screens moved to the Android RPCs (`save_roll_call`, `write_notice`, `decide_leave`), the `202611200018` hardening migration, the first seed, and the reconcile, attendance and seed test files.

### T3.1 Edge Function `admin-accounts`
Files: `supabase/functions/admin-accounts/core.mjs`, `core.test.mjs`
- A deactivated admin with a still-valid login is refused (403).
- Student IDs and section IDs must belong to the caller's school and session, or the request is rejected before anything is created.
- A student who already has a login cannot be linked again (409). Link fields that do not fit the role are rejected.
- If creating an account fails part way, every row written is undone and the login is deleted.
- Duplicate parent links are ignored.
- Tests: 22 (was 15), all pass.

### T3.2 Fee publication approval
Files: `supabase/migrations/202612010019_fee_publication_approval.sql`, `src/api.ts`, `src/pages/NextYearFees.tsx`, `mock/supabase.mjs`, `validation/fee_publication.test.mjs`
- Publishing next year's fees now needs a server-side approval from any active principal or admin. It lasts 24 hours and one publish uses it up.
- New actions on the Next Year Fees screen: Approve publishing, Publish, Withdraw approval. The old unreachable confirm dialog is replaced. Draft load errors are now shown.
- Before this, only a disabled button blocked publishing.

### T3.3 Demo data
Files: `supabase/seed.sql`, `validation/test_seed.mjs`
- Seed values now match what the screens read (expenses, library, inventory, transport, leave, teachers).
- A second school (`school_demo_02`) was added, with its own users, students, fees and notices.
- Login identity rows and non-null token columns were added so email sign-in can work on a hosted project.
- Demo passwords are hashed when the seed runs.
- The seed test now checks value shapes, logins, and isolation between the two schools.

### T3.4 Storage and indexes
Files: `supabase/migrations/202612010020_storage_and_indexes.sql`, `validation/storage_notifications.test.mjs`
- The existing base database already had a private document bucket, tenant-scoped file policies and notification mark-as-read, so no new policies were added.
- Three indexes were added. A test confirms other schools cannot read or plant files, and that users can only mark their own notifications read.

### Phase 4 Admissions
Files: `supabase/migrations/202612010021_admissions.sql`, `src/components/AdmissionApplications.tsx`, `src/pages/Admissions.tsx`, `src/api.ts`, `src/types.ts`, `mock/supabase.mjs`, `validation/admissions_rpc.test.mjs`
- New tables for applications, documents, status history and admission-number counters. Only active principals and admins of the school can read them (teachers cannot). Changes go only through database functions.
- Flow: draft, submit, review (under review, waitlisted, approved, rejected), allocate section, enroll.
- Enrolling is all-or-nothing and uses the existing `enroll_student` function. The admission number comes from a locked counter, so two enrollments cannot get the same number.
- Edits are version-checked, so two people cannot overwrite each other.
- School policy settings (photo required, domicile required, section capacity warn or block, number prefix) are read from the school profile, with safe defaults.
- Screen: Admissions now has **Applications** and **Students** tabs. Applications has search, status filter, pagination, a form with duplicate warning, document upload and view, history, review, allocate, enroll and delete-draft, with confirmation dialogs.
- Test: 89 checks, all pass.

### Test tooling and docs
- `validation/lib/harness.mjs`: shared test database setup. It stops with a clear message if the Android repo is missing.
- `validation/reconcile_test.mjs` now accepts "at least 10" admin migrations instead of exactly 10.
- `validation/full_test.sql` was edited for the new publish gate. **It was not run** (no PostgreSQL on this machine).
- New docs: `BASELINE_RESULTS`, `MIGRATION_OWNERSHIP`, `ARCHITECTURE_DECISIONS`, `SCREEN_BACKEND_MATRIX`, `POLICY_DECISIONS`, `IMPLEMENTATION_REPORT`.

## How to run the checks

```bash
npm run lint
npm run build
node validation/reconcile_test.mjs
node validation/attendance_rpc.test.mjs
node validation/fee_publication.test.mjs
node validation/test_seed.mjs
node validation/storage_notifications.test.mjs
node validation/admissions_rpc.test.mjs
node --test supabase/functions/admin-accounts/core.test.mjs
```

The database tests need the Android repo at `D:/VS Code/Revenex Android` (read only), or set `REVENEX_ANDROID_DIR`. Last run: all pass; lint 0 errors and 17 warnings; build succeeds.

If Node stops with `Fatal process out of memory: Zone` before a test starts, run it again. It is a low-RAM problem on this PC, not a test failure.

To try the screens without a backend: `npm run mock`, then `npm run dev` (see the main README).

## Known gaps and risks
- Not tested against a hosted Supabase: real sign-in, document upload and viewing.
- Parallel enrollments are protected by a row lock but were not run concurrently in tests.
- Admission documents are not "linked" in the Android base's sense, so an Android-side cleanup of old unlinked files could delete them. This needs checking in Phase 8 and may need a coordinated Android change.
- Not done: Google sign-in, TOTP MFA, forced password change at first login (these need Supabase project settings and a later migration).
- Parent link creation, Accounts reactivation, Faculty create/archive, Structure edit, report export and the remaining items are Phase 5 and later.
- The mock server keeps one school and does not enforce tenancy.

## Reviewing the changes

```bash
git log --oneline main..HEAD
git diff --stat main..HEAD
```

Nothing is pushed. Decide after review whether to push, change, or continue with Phase 5.
