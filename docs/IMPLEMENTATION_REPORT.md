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

---

# Round 2: remaining Phase 5, verification, Android document issue, concurrency, rollover preparation

Date: 2026-12-09. Branch `wip/reconciliation`. Nothing pushed, merged or deployed. This round stopped before Phase 6 (rollover) and before staging, as instructed.

## Verified where

| Level | What it covers | What it does not cover |
| --- | --- | --- |
| **Locally verified, real PostgreSQL** (throw-away server from `embedded-postgres`, version 19 beta) | 25-check concurrency test on up to 24 simultaneous connections; the 85-check `full_test.sql` RLS suite (first time it has been executed anywhere) | Supabase's own Postgres version, GoTrue, PostgREST, Storage API, real JWTs |
| **Locally verified, in-process PostgreSQL (PGlite)** | All migrations (Android 24 + panel 14), every RPC, RLS, tenant isolation, seed, demo reset | Concurrency (single connection) |
| **Locally verified, component tests** (Vitest, mocked `api`) | 39 tests: what each screen sends, confirmations, reason requirements, server-error display, pagination calls | Real network, real browser rendering, layout at tablet and phone widths (not checked) |
| **Mock server smoke tests** | Paging, search, expense edit/void, rename walked over HTTP | Not proof of security or tenancy |
| **Hosted-verified** | **Nothing.** No hosted Supabase project exists for this work | Everything in the table above remains local until staging |

## Completed tasks

### 1. Remaining Phase 5
| Item | Result |
| --- | --- |
| Faculty create, edit, archive, restore | Add faculty creates a teacher login with sections through the Edge Function. Edit uses `save_faculty_profile` (validated, name syncs to the login profile) and `set_teacher_sections` (real assignment rows; the old free-text "classes taught" field that could drift from the real assignments is gone). Archive requires a reason, removes teaching assignments, keeps the record, and switches the login off; restore brings the earlier sections back. If only the login step fails the screen says so. Active and Archived views, history, pagination. |
| Calendar edit and delete | Edit existed; delete added with a reason (`delete_catalog_record`), snapshot kept in history; search and category filter; history. |
| Library edit and delete | Server-side search and pages; the issued counter can no longer be set from the browser or reset by an edit; a book with copies out cannot be removed. |
| Inventory edit and delete | Server-side search and pages; removal is a write-off with a reason and a snapshot. |
| Expense edit with financial audit history | Edit needs a reason; stored before/after in `record_revisions`; void instead of delete (row stays, excluded from totals, cannot be edited again); future dates, zero or fractional amounts and unknown categories refused; direct table writes revoked. Totals come from the database, not the visible page. History dialog. |
| Transport editing | Add, edit and remove routes with validation (capacity, times, phone, stops), history, search, pages. A route with students assigned cannot be removed. |
| Pagination | Server-side (database range, count, order, search) on Fees, Expenses, Library, Inventory, Faculty, Receipts, Activity, Transport. Totals for Fees, Receipts and Expenses are database aggregates. Stale responses can no longer overwrite newer ones (`useAsync` fix). |
| Class and section rename | Investigated first: grade and division are stored as **text** in student, fee, timetable, assignment, exam and study-material payloads, and as `"grade-division"` labels in `teachers.assignedClasses`. Rename runs in one transaction and updates those rows **by section id** (never by text search), touches no money fields, leaves free text that merely mentions the old name alone, rejects duplicates and unsafe characters, and records a revision. Verified by tests that plant a student of another class and a note containing the old name. |
| Dead controls | Dashboard leave approve/reject now shows success or the server error instead of failing silently. All entries in the module directory have routes. Earlier rounds removed the inert Attendance tabs. |

### 2. Workflow verification
Create, read, update and delete or archive were checked for: expenses, events, books, assets, routes, faculty, classes and sections, admissions, parent links. Each RPC test covers teacher and parent denial, deactivated-admin denial, other-school denial, validation limits, audit or revision rows. The multi-school negative suite (46 tables, both directions) was re-run after the new migration.

### 3. Android document issue
Resolved on the panel side, no Android change. Details in `docs/ANDROID_COMPATIBILITY.md` (finding 1): how Android decides a file is linked (`file_grants`), the impact, the fix (a stricter `owns_unlinked_file` in panel migration 24), the test that proves it, and the **proposed Android migration** needed so a future Android migration does not undo it. That Android change has **not** been made.

### 4. Stronger tests
- `validation/concurrency.test.mjs` (real PostgreSQL, separate connections): 10 simultaneous enrollments get 10 distinct, gap-free numbers and distinct roll numbers; 6 simultaneous finalizations of one application give exactly one winner (others `40001`); 3 of 6 enrollments forced to fail roll back without burning numbers or leaving students; a manual number is skipped under a race; 3 simultaneous enrollments with one admission number give exactly one success (`23505`); 5 simultaneous publishes use one approval once; 6 simultaneous counter payments with one client id create one receipt and move the balance once.
- `validation/run_full_test.mjs` executes `validation/full_test.sql`. First run: 71 pass, 14 fail. All 14 were stale checks written before later contracts (Android's `decide_leave` messages, direct attendance writes revoked in Android migration 17, and expenses now written through RPCs). They were rewritten to the current contracts (attendance via `save_roll_call`, expense void instead of delete) rather than removed. Now 85 pass, 0 fail, 0 statement errors.
- `validation/records_faculty.test.mjs`: 111 checks for expenses, events, books, assets, routes, faculty, rename and document protection.
- Component tests added for Expense, Faculty and Library; total 39.

### 5. Rollover preparation
`docs/ROLLOVER_POLICY_DECISIONS.md`: how the data is shaped today, nine decision areas (session creation, promotion rules, repeaters, leavers and transfers, capacity, fee carry-forward, outstanding balances, retention, parents), each as a school-configurable choice, plus a proposed plan, preview, approve, apply design. **Nothing implemented.**

## Files and migrations changed in this round

Migration: `supabase/migrations/202612010024_records_and_faculty.sql` (new). Earlier in the branch: 019 to 023 (see CHANGES_README).

Backend and tests: `validation/records_faculty.test.mjs`, `validation/concurrency.test.mjs`, `validation/run_full_test.mjs`, `validation/lib/pgharness.mjs`, `validation/full_test.sql` (rewritten stale checks), `validation/run-all.mjs` (14 suites).

Frontend: `src/api.ts`, `src/types.ts`, `src/components/ui.tsx` (stale-response guard, `Pager`), `src/components/RecordTools.tsx` (reason dialog, history dialog, temporary password notice), `src/lib/usePaged.ts`, `src/pages/{Expense,Faculty,Calendar,Library,Inventory,Transport,Fees,Receipts,Activity,Structure,Dashboard}.tsx`, tests `src/pages/{Expense,Faculty,Library}.test.tsx`.

Mock and docs: `mock/supabase.mjs` (filters, order, paging, content-range, new RPCs), `docs/ROLLOVER_POLICY_DECISIONS.md`, `docs/ANDROID_COMPATIBILITY.md`, `docs/MIGRATION_OWNERSHIP.md`, `README.md`, `CHANGES_README.md`, this report.

Dev dependencies added: `embedded-postgres`, `pg`.

## Test commands and actual results (end of round 2)

| Command | Result |
| --- | --- |
| `node validation/run-all.mjs` | **14 passed, 0 failed, 0 blocked** (reconcile, attendance, fee publication, seed, storage, admissions, parent links, school policy, multi-school negative, demo reset, records/faculty/rename/document protection, concurrency on real PostgreSQL, full RLS suite on real PostgreSQL, admin-accounts function) |
| `npx vitest run` | 8 files, **39 tests passed** |
| `npm run lint` | 0 errors, 19 warnings |
| `npm run build` | success |

## Security findings and fixes this round
- Expenses could be edited or deleted with no reason or history, and their amount, date and category were unvalidated: closed (RPC only, revisions, void, validation).
- A book's issued counter was settable from the browser: now server controlled.
- A deactivated or archived teacher kept teaching assignments: archive removes them and the login is switched off.
- Stored admission documents could be deleted by their uploader: fixed (see above).
- Attendance, leave and expense SQL checks had silently gone stale; the suite now runs and is current.

## Remaining known risks
- **PostgREST syntax is unverified.** The panel builds filters such as `or=(payload->>name.ilike.%x%,...)`, `order=payload->>title` and `payload->>status=eq.X`. They follow PostgREST's documented syntax and work against the mock, but they have not run against a real PostgREST. First thing to check on staging.
- **Storage and Edge Functions** (upload, signed URLs, `inspect-document`, `admin-accounts`) have not run against hosted Supabase.
- Real-PostgreSQL tests use PostgreSQL 19 beta from `embedded-postgres`, not Supabase's version.
- Replacing `owns_unlinked_file` in a panel migration can be undone by a later Android migration (see the proposal).
- The direct table grants Android relies on (events, library, inventory, transport) remain, so a staff user calling the table API directly can still bypass the new validation and revision history. Closing that needs the Android owner's agreement.
- Date formats for students (`dob`, `admissionDate`) differ between admission and older rows.
- Pages were not checked in a browser at desktop, tablet and phone widths; only component tests and the mock were run.
- No Playwright end-to-end tests, load tests, accessibility audit tool run, or hosted staging yet.
- Not started from the broader master plan: dashboard analytics review, news and announcements module, reviews and feedback, notification preferences and targeting, email/SMS/WhatsApp/push, Google sign-in, MFA, forced password change, login rate limits, backups and monitoring documents.

## Decisions needed from you
1. **Android owner:** approve the proposed migration that adds the admission-document check to `owns_unlinked_file` on the Android side, and confirm whether any cleanup job for old unlinked files exists or is planned.
2. **Direct table grants** for events, library, inventory and transport: may they be revoked now that validated RPCs exist (needs Android app check first)?
3. **Hard delete vs archive** for library books, inventory and events: I used removal with a stored snapshot. If a school wants archived-but-visible records instead, say so.
4. **Faculty archive** also switches off the login. Confirm that is wanted.
5. **Rollover:** the policy questions in `docs/ROLLOVER_POLICY_DECISIONS.md`, and a named school contact.
6. **Date format** for `dob` and `admissionDate`.
7. Whether to continue with the broader master plan items listed above (communication modules, MFA, dashboards, E2E, operations documents) and in what order.

## Credentials and accounts still needed (nothing provided or invented)
| Needed for | What | Where it goes |
| --- | --- | --- |
| Hosted staging | A **staging** Supabase project: URL, publishable (anon) key, database connection string for migrations | `.env.local` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`); the connection string only in your shell for `psql` or the Supabase CLI, never in Git |
| Edge Function deploy | Supabase CLI access to that project; the function secrets `ADMIN_ACCOUNTS_ENABLED=true` and the built-in service role key (Supabase injects it) | Supabase function secrets |
| Google sign-in | Google Cloud OAuth client id and secret; redirect URL | Supabase Auth settings |
| MFA | Enable TOTP in the project's Auth settings | Dashboard |
| Online payments testing | Razorpay **test** key id, key secret, webhook secret | Supabase function secrets, owned by the Android repo's function |
| Email / SMS / WhatsApp / push | Provider choice first (for example Resend, MSG91, WhatsApp Business, Firebase), then keys | Supabase secrets; not started |
| CI database job | A read-only token for the Android repository as `ANDROID_REPO_TOKEN`, and variable `ANDROID_REPO` | GitHub repository settings |

## Exact steps to run everything locally
```bash
npm install
# 1. screens against the mock server
npm run mock                       # terminal 1, port 9999
#    .env.local: VITE_SUPABASE_URL=http://localhost:9999  VITE_SUPABASE_PUBLISHABLE_KEY=any-string
npm run dev                        # terminal 2, sign in with any email and password
# 2. checks
npm run lint && npm run build
npm test                           # 39 component tests
npm run test:db                    # 14 suites; needs the Android checkout at D:/VS Code/Revenex Android (read only) or REVENEX_ANDROID_DIR
```
If Node reports `Fatal process out of memory: Zone` or `Array buffer allocation failed`, close other programs and use `node --liftoff-only` (the runner does).

## Exact steps for staging later (not done, needs your approval and a staging project)
1. Create a Supabase project named for staging. Apply Android migrations 0001 to 0024, then the panel migrations in filename order (`202611180009` to `202612010024`).
2. Deploy the Edge Functions from this repo (`admin-accounts`) and the Android repo (`inspect-document`, payments) with their secrets.
3. Run `supabase/seed.sql` (demo schools only, never on a database with a real school; `supabase/demo_reset.sql` refuses if one exists).
4. Point `.env.local` at the project, `npm run build`, serve `dist`.
5. First checks on staging: the PostgREST filter syntax listed above, document upload and signed URL, `inspect-document`, account creation, deactivated-login refusal, sign-in as the seeded demo users.
6. Run the multi-school negative suite against real JWTs, then the Android cross-checks in `docs/ANDROID_COMPATIBILITY.md`.

---

# Round 3 (2026-12-10): authentication, browser workflows, live sync

Details per file: `SESSION_CHANGES.md`. Summary of what changed and how it was verified.

## Implemented
- Google OAuth sign-in and TOTP MFA (enrol, challenge, route gate, `/auth/callback`), profile-less and non-admin accounts
  signed out, `admin-accounts` requires `aal2`.
- Live sync (Realtime + focus refetch) across all list screens.
- Mock backend brought to parity with the SQL for auth, notices, leave, notifications, admissions finalisation,
  account creation, storage and Realtime; persistent state.
- Defects fixed: Timetable mixed classes; Calendar edit lost the reason; Documents delete failed (mock storage);
  admission parent links dropped (mock); faculty created via mock had no teacher row; silent 200 for unknown RPCs;
  unlabelled controls on Login, Attendance and Scholarship; no `<main>` landmark.

## Page checklist (browser, mock backend, MFA on)

| Page | Works | Persists after reload | Create / edit / archive | Related modules checked | Roles |
| --- | --- | --- | --- | --- | --- |
| Login / MFA / Google | yes | session + aal2 | enrol, challenge | - | admin, principal in; accountant, teacher, parent, no-profile out |
| Dashboard | yes | yes | - | fee totals, pending leaves = backend | admin |
| Admissions | yes | yes | draft → submit → review → approve → allocate → enrol | Students tab, Fees, Parent Links | admin |
| Faculty | yes | yes | create, edit (reason), history, archive | login deactivated, section links removed | admin |
| Accounts | yes | yes | create parent (linked), reset, deactivate, reactivate | Parent Links | admin |
| Class Setup | yes | yes | class, section, rename, subject, timetable slot | Timetable | admin |
| Timetable | yes (fixed) | yes | read-only by design | Class Setup | admin |
| Attendance | yes | yes | mark + save register | Reports | admin |
| Leave Management | yes | yes | approve, reject with remark | applicant inbox | admin; teacher cannot decide (SQL) |
| Notices | yes | yes | publish, edit (version) | audience inboxes, Notifications | admin; teacher cannot publish (SQL) |
| Notifications | yes | yes | mark read, mark all read | own rows only | per recipient |
| Fees | yes | yes | adjust heads | Counter Billing balance; paid fields untouched | admin |
| Scholarship | yes | yes | assign; below-paid refused | Counter Billing | admin |
| Counter Billing | yes | yes | cash, cheque, clear | fee ledger balance | admin |
| Receipts | yes | yes | read-only (gateway receipts) | - | admin |
| Next Year Fees | yes | yes | copy, approve, withdraw, publish | fee records of 2027-28 | admin |
| Expense | yes | yes | add, edit (reason), history | - | admin |
| Library / Inventory / Transport / Calendar | yes | yes | add, edit (reason), history | - | admin |
| PTA | yes | yes | member + meeting add, remove | - | admin |
| Parent Links | yes | yes | via Admissions and Accounts | - | admin |
| Documents | yes (fixed) | yes | upload, delete | - | admin |
| Settings / School Info | yes | yes | profile, session dates, policy | School Info | admin |
| Reports | yes | yes | read-only | matches attendance and fee rows | admin |
| Activity Log | yes | yes | read-only | rows from notices, leave, accounts | admin |
| Assignments, Exams & Marks, Study Materials | open with data, no errors | - | read-only by design (teacher app) | - | admin |
| Modules | yes | - | - | - | - |

Every route was also opened with zero console errors, zero failed requests and no horizontal overflow at 390 px.

## Limits of this verification
- All browser checks ran against the mock, not hosted Supabase. RLS, triggers and RPCs were verified separately
  on PGlite and embedded PostgreSQL (15 suites). Hosted Auth (Google, MFA), Storage and Realtime are unverified until staging exists.
- Plain PostgREST reads still accept an aal1 admin token (RLS does not check `aal`). Draft for the Android owner to review:
  `create function erp_private.mfa_ok() returns boolean language sql stable as $$ select coalesce(auth.jwt()->>'aal','') = 'aal2'
  or not exists (select 1 from public.profiles p where p.id = auth.uid() and p.role in ('PRINCIPAL','ADMIN')) $$;`
  then add `and erp_private.mfa_ok()` to staff write policies. Not applied.

## Test results (end of round 3)
lint 0 errors; build ok; Vitest 43/43; `test:db` 15/15; admin-accounts 23/23; Playwright 31/31.
