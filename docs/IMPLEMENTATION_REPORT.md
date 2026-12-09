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

## Phase 4: Admissions workflow (done, locally verified)

Files: `supabase/migrations/202612010021_admissions.sql`, `validation/admissions_rpc.test.mjs`, `src/types.ts`, `src/api.ts`, `src/components/AdmissionApplications.tsx`, `src/pages/Admissions.tsx`, `mock/supabase.mjs`.

- **Schema:** `admission_applications`, `admission_documents`, `admission_status_events`, `admission_counters`. RLS lets only active PRINCIPAL/ADMIN of the same school and session read; clients cannot write. Row changes are audited through `capture_change_full`.
- **RPCs:** create, update (version-checked), submit, review, allocate section, finalize, delete draft, attach/detach document, duplicate search. A stale version raises `40001`.
- **Finalize** runs in one transaction: locks the application and the per-session counter row, generates the admission number (skipping numbers already used by manual enrollments), calls the existing `enroll_student`, links parent accounts, closes the application. A failure leaves no student, fee record or consumed number.
- **Policy** (`school_profile.payload.policy`): photoRequired, domicileMode, capacityMode (WARN default, ENFORCE blocks), sectionCapacity, admissionPrefix. Defaults follow the decisions given.
- **Stricter than the plan:** teachers cannot read applications (they hold minors' personal data); only PRINCIPAL/ADMIN can.
- **UI:** Admissions page now has Applications and Students tabs. Applications: search, status filter, pagination, create/edit form, duplicate warning, detail view with documents (upload, signed-URL view, remove), history, review, allocate, enroll, delete draft, confirmation dialogs.
- **Test result:** `node validation/admissions_rpc.test.mjs`: 89 PASS lines, 0 FAIL. It caught one real bug while being written (`text[] || 'literal'` was parsed as an array literal in the submit check); fixed.
- **Mock:** admissions RPCs and storage endpoints added; walked create, submit, approve, stale version, finalize, double finalize over HTTP.
- **Limits:** the PGlite test uses one connection, so parallel finalize is serialized by design (row lock) but not exercised concurrently. Document upload/view through real Supabase Storage is not tested (no hosted project). Uploads from the browser are not tested in a browser either.
- **Risk found:** the Android base only treats a file as "linked" when it has a `file_grants` row, and `file_grants.resource_table` is limited to assignments, study_materials and marks. Admission documents therefore count as unlinked in the base's eyes. The uploader could delete the storage object (the metadata row is protected by the foreign key). If the Android side runs a sweeper for old unlinked files, it would remove admission documents. To be checked in Phase 8; fixing it needs an Android-side or coordinated change.

## Full regression after Phase 4 (this session)

| Command | Result |
| --- | --- |
| `node validation/reconcile_test.mjs` | pass |
| `node validation/attendance_rpc.test.mjs` | pass |
| `node validation/fee_publication.test.mjs` | pass |
| `node validation/test_seed.mjs` | pass |
| `node validation/storage_notifications.test.mjs` | pass |
| `node validation/admissions_rpc.test.mjs` | pass |
| `node --test supabase/functions/admin-accounts/core.test.mjs` | 22 pass, 0 fail |
| `npm run lint` | 0 errors, 17 warnings |
| `npm run build` | success |

Environment note: on this machine Node sometimes dies with `Fatal process out of memory: Zone` while compiling the PGlite WebAssembly (low free RAM). It happens before any test runs; re-running succeeds. It is not a test failure.

## Git

Nothing has been pushed. All work is in local commits on `wip/reconciliation`; `origin` is configured but untouched.

## Phase 5: Module completion (partly done)

| Item | Result |
| --- | --- |
| Parent links | Migration `202612010022`: `link_parent_student` and `unlink_parent_student` (role, deactivation, school, limits of 6 parents per student and 12 students per parent, audit). Page rewritten: link, unlink with confirmation, search, pagination, list of students with no parent. `validation/parent_links.test.mjs` passes. |
| Accounts | Reactivate button; create form now sends the student (parent and student logins) and teacher details plus sections; search and role filter; success messages. Edge Function already supported these fields. |
| Notifications | Mark one and mark all read (own rows only), category filter, pagination. The base RLS shows a user only their own notifications, so the old "recipient" column was removed. |
| Structure | Delete confirmations, duplicate guards for class, section, subject and timetable slot, subject rename, timetable slot edit, end-after-start check. |
| Attendance | Date and section switching now shows the saved roll call (the earlier bug set a "dirty" flag on every filter change). Read errors are shown. The five inert sub-tabs and the inert settings link were removed; real links to Leave, Calendar and Settings remain. |
| Documents | Upload (PDF, JPEG, PNG, DOCX, 10 MB), open through a 60-second signed URL, delete own unattached files, search, type filter, pagination. Uploads call the Android-owned `inspect-document` function like the app does. |
| Reports | Attendance date range and CSV export (attendance, fee collection, report card). CSV cells that start with a formula character are neutralised. |
| Settings | Admissions policy editor backed by `save_school_policy` (migration `202612010023`, validated, audited, keeps other profile fields). `saveSchoolProfile` now merges instead of overwriting the whole payload, which would have erased the policy. `validation/school_policy.test.mjs` passes. |
| Accessibility | `Field` ties its label to its input, select or textarea. `Modal` has dialog semantics, an accessible name, Escape to close, focus moved in and returned, Tab kept inside. Covered by component tests. |

**Not done in Phase 5:** Faculty create and archive, Calendar delete, Library and Inventory delete or archive, Expense edit, Transport editing, pagination on the remaining list pages (Fees, Expense, Library, Inventory, Faculty, Receipts, Activity), success feedback on Dashboard leave actions, Timetable/Structure duplication, class and section rename (student and fee records store the grade and division as text, so a rename needs a product decision on how to update them), machine and RFID attendance.

## Phase 7: Multi-school tests and demo reset (done)

- `validation/multitenant_negative.test.mjs` (30 checks, passes): discovers all 46 tables with a `school_id` column and checks that no role of either school (admin, teacher, parent, both directions) reads a row of the other school; direct inserts, updates and deletes across schools fail; sensitive RPCs aimed at the other school fail (`record_offline_payment`, `decide_leave`, `enroll_student`, `save_roll_call`, admission review/update/delete, parent linking both ways, fee approval, fee copy); stored files are not visible across schools; positive controls prove the denials are real. 30 of the 276 table reads were refused outright rather than returning zero rows.
- `write_notice` takes no school id and always writes into the caller's own school; that is checked too.
- `supabase/demo_reset.sql` deletes only the demo schools and their logins, and **refuses inside the database** if any school id does not start with `school_demo_`. `scripts/demo-reset.mjs` adds guards: `APP_ENV=demo`, host allow list, optional production deny list, `--confirm <host>`, dry run by default; it needs `psql`. `validation/demo_reset.test.mjs` (29 checks, passes) covers every guard and a real reset and reseed in PGlite.

## Phase 8: Android compatibility (done as a read-only review)

See `docs/ANDROID_COMPATIBILITY.md`. The Android repository was not modified. Main findings: the document upload sequence matches (metadata, private upload, `inspect-document`); the panel now follows it and `attach_admission_document` refuses a file that has not passed inspection. Admission documents are not "linked" in the base's sense, which lets the uploader delete the stored object; the fix belongs in an Android-repo migration and has not been made. No device or hosted run was possible.

## Phase 9: Automated tests and CI (partly done)

- Vitest, Testing Library, jsdom added as dev dependencies. 5 files, 24 tests, all pass: CSV export, Field and Modal accessibility, Parent Links, Next Year Fees approve/publish gating, Admission Applications (filter, submit, server error, class-limited sections, reject needs a reason, enroll confirmation and fee in paise, closed applications have no actions).
- `validation/run-all.mjs` (`npm run test:db`) runs the 11 database and Edge Function suites with `--liftoff-only` and exits 0, 1 (failure) or 2 (blocked because the Android checkout is missing).
- `.github/workflows/ci.yml`: a frontend job (lint, build, component tests, Edge Function tests) and a database job that needs `ANDROID_REPO_TOKEN` and `ANDROID_REPO`; without them it reports a warning that the suites did not run. The workflow has **not been run** (nothing is pushed).
- **Not done:** Playwright end-to-end tests, load and performance tests, tests against hosted staging.

## Full regression, end of this session

| Command | Result |
| --- | --- |
| `node validation/run-all.mjs` | 11 passed, 0 failed, 0 blocked (reconcile, attendance, fee publication, seed, storage, admissions, parent links, school policy, multi-school negative, demo reset, admin-accounts function) |
| `npx vitest run` | 5 files, 24 tests passed |
| `npm run lint` | 0 errors, 18 warnings |
| `npm run build` | success |

If Node dies with `Fatal process out of memory: Zone` before a test starts, run it with `node --liftoff-only` (the runner does).

## Git

Nothing has been pushed. All work is in local commits on `wip/reconciliation`.

## Still open

- Google sign-in, TOTP MFA, forced password change, login rate limits: need Supabase project settings and a profile-flag migration.
- Academic-year rollover: needs the school's promotion rules.
- Playwright end-to-end tests, load tests, backup and restore drill, monitoring: need a hosted staging project.
- `validation/full_test.sql`: edited, never run (no PostgreSQL here).
- Hosted staging: **needs from you** the Supabase project URL, publishable key, and a database connection string for a *staging* project (never production), plus access to deploy the `admin-accounts` function. Without them nothing here has run against real Supabase.
