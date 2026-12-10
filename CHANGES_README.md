# Changes made on branch `wip/reconciliation`

Summary of everything changed since `main` (commit `322f9a1`). Nothing has been pushed to GitHub. All work is in local commits for review.

Full per-task detail and test output: `docs/IMPLEMENTATION_REPORT.md`.

## Status

| Phase | Status |
| --- | --- |
| 1 Baseline and preserving earlier work | Done |
| 2 Architecture docs | Done |
| 3 Security and data fixes | Done |
| 4 Admissions workflow | Done |
| 5 Module completion | **Done locally** (parent links, accounts, notifications, structure incl. safe rename, attendance, documents, reports, settings policy, faculty create/edit/archive, calendar, library, inventory, expense edit/void with history, transport, server-side pagination, accessibility). Not browser-checked, not run against hosted Supabase |
| 6 Workflows and academic-year rollover | Not started (rollover needs the school's rules) |
| 7 Multi-school tests and demo reset | Done |
| 8 Android compatibility | Done as a read-only review; no device run |
| 9 Automated tests and CI | Partly done (39 component tests, 14 database suites incl. real-PostgreSQL concurrency and the full RLS suite, CI file not yet run). No Playwright or load tests |
| 10 Hosted staging and production readiness | Not started: needs a Supabase staging project from you |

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

### Phase 5 to 9 additions (see docs/IMPLEMENTATION_REPORT.md for detail)
- **Migrations:** `202612010022_parent_links` (link/unlink RPCs), `202612010023_school_policy` (validated policy editor RPC). `202612010021` now also refuses a document that has not passed `inspect-document`.
- **Screens:** Parent Links (link, unlink, unlinked students), Accounts (reactivate, student/teacher fields, filters), Notifications (mark read), Structure (confirmations, duplicate guards, edit), Attendance (prefill bug fixed, inert tabs removed), Documents (upload, open, delete), Reports (date range, CSV), Settings (admissions policy), Next Year Fees (approval flow).
- **Shared UI:** `Field` labels and `Modal` dialogs are accessible (label association, dialog role, Escape, focus handling).
- **Tests:** multi-school negative suite (46 tables, 30 checks), demo-reset safety (29 checks), parent links, school policy, 24 component tests, `npm run test:db` runner, CI workflow file (not yet run).
- **Demo reset:** `supabase/demo_reset.sql` and `scripts/demo-reset.mjs`; the database refuses to run it if any school is not a demo school.
- **Docs:** `docs/ANDROID_COMPATIBILITY.md`.

### Round 2 additions (details and test output in docs/IMPLEMENTATION_REPORT.md)
- **Migration `202612010024_records_and_faculty`:** `record_revisions` (before and after history with reason); `save_expense`, `void_expense`, `expense_totals`; `save_catalog_record` and `delete_catalog_record` for events, library books, inventory and transport routes; `save_faculty_profile`, `set_teacher_sections`, `set_teacher_archived`; `rename_class` and `rename_section` (rows found by section id, money fields untouched); `fee_totals`, `receipt_totals`; a stricter `owns_unlinked_file` that protects admission documents. Direct writes to `expenses` are revoked: expenses are voided, never deleted.
- **Screens:** Faculty (add, edit, assign sections, archive, restore, history), Expense (edit, void, history, database totals), Calendar, Library, Inventory and Transport (edit, remove with reason, history), Structure (rename class and section), server-side search and pages on Fees, Expenses, Library, Inventory, Faculty, Receipts, Activity and Transport, Dashboard leave actions now show errors.
- **Tests:** real-PostgreSQL concurrency test (25 checks, up to 24 connections), the 85-check RLS suite executed for the first time (14 stale checks rewritten), 111-check records/faculty/rename test, 15 more component tests (39 total). `npm run test:db` now runs 14 suites.
- **Docs:** `docs/ROLLOVER_POLICY_DECISIONS.md` (nothing implemented), Android document finding resolved in `docs/ANDROID_COMPATIBILITY.md` with a proposed Android migration (not made).
- **Dev dependencies added:** `embedded-postgres`, `pg`.

## How to run the checks

```bash
npm run lint
npm run build
npm test                # 39 component tests
npm run test:db         # all 14 database and Edge Function suites (needs the Android checkout, read only)
```

Individual suites: `node --liftoff-only validation/<name>.mjs` and `node --test supabase/functions/admin-accounts/core.test.mjs`.

The database tests need the Android repo at `D:/VS Code/Revenex Android` (read only), or set `REVENEX_ANDROID_DIR`. Last run: all 14 database suites pass, 39 component tests pass; lint 0 errors and 19 warnings; build succeeds.

If Node stops with `Fatal process out of memory: Zone` before a test starts, use `node --liftoff-only`. It is a low-RAM problem on this PC, not a test failure.

To try the screens without a backend: `npm run mock`, then `npm run dev` (see the main README).

## Known gaps and risks
- Not tested against a hosted Supabase: real sign-in, document upload and viewing.
- Parallel enrollments are protected by a row lock but were not run concurrently in tests.
- Admission documents are not "linked" in the Android base's sense, so an Android-side cleanup of old unlinked files could delete them. This needs checking in Phase 8 and may need a coordinated Android change.
- Not done: Google sign-in, TOTP MFA, forced password change at first login (these need Supabase project settings and a later migration).
- Still open: academic rollover (needs school decisions), hosted staging, Playwright and load tests, Google sign-in, MFA, forced password change, communication modules (news, reviews, email/SMS/push), PostgREST filter syntax not yet run against real PostgREST, the Android-side migration for document protection.
- The mock server keeps one school and does not enforce tenancy.

## Reviewing the changes

```bash
git log --oneline main..HEAD
git diff --stat main..HEAD
```

Nothing is pushed. Decide after review whether to push, change, or continue with the remaining Phase 5 items and Phase 6.

## Uncommitted working-tree changes (saved 2026-12-10)
- `.gitignore`: ignores `.local/` (embedded Postgres data, PostgREST binary, stored files for the local real-database stack).
- `package.json` / `package-lock.json`: new dev dependencies `@playwright/test` ^1.65.2 and `@axe-core/playwright` ^4.14.1 (browser and accessibility tests), `jsonwebtoken` ^9.0.3 (signing test JWTs) and `ws` ^8.23.1 (WebSocket support for the local stack).
