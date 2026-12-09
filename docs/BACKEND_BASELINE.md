# Backend Baseline — Revenex ERP Admin Panel

**Date:** 20 November 2026
**Repositories:** `D:\VS Code\erp-admin-panel` (panel) and `D:\VS Code\Revenex Android` (Android app)
**Purpose:** Record what exists today, what was actually verified, and what still blocks safe hosted use.

## How to read this document

Three levels of evidence are kept separate throughout:

- **Source inspection** — read from the panel, migrations, mock, or tests without changing them.
- **Local verification** — executed in this workspace against the mock server or a disposable/in-process PostgreSQL (PGlite). These results do not prove hosted Supabase behavior.
- **Authenticated hosted verification** — executed against a real Supabase project with real JWTs. **None was performed.** No `.env.local`, hosted project URL, or credentials are present, and no hosted migration, seed, deployment, or database write was made.

Labels used in the screen tables:

| Label | Meaning |
| --- | --- |
| **Verified locally** | Exercised in this workspace with an assertion or smoke test. |
| **Compatible (inspection)** | Table grants, RLS, and RPC signatures exist and match the panel call, but the exact screen was not exercised end-to-end. |
| **Read-only** | The screen only selects data. |
| **Broken** | The panel call is incompatible with the reconciled schema, or blocked by a database constraint. |
| **Gated** | The UI intentionally prevents the action. |
| **Missing** | No UI/backend path exists. |

---

## 1. Framework, dependencies, and setup

### 1.1 Stack

- React 19 + TypeScript, Vite 8, `react-router-dom` 7.
- `@supabase/supabase-js` v2 is the only backend client.
- No component library; all UI is hand-rolled in `src/components/` and `src/theme.css`.
- Mock backend is plain Node (`mock/supabase.mjs`), no dependencies, port `9999`.
- Lint is `oxlint`; there is no Jest/Vitest suite in the panel.
- The panel is a client-side SPA. It has no server process of its own, no API routes, and no local persistence.

### 1.2 Setup commands

```bash
npm ci
npm run mock     # terminal 1: mock Supabase on http://localhost:9999
npm run dev      # terminal 2: Vite dev server
npm run build    # tsc -b && vite build
npm run lint     # oxlint
npm run preview  # serve dist
```

Environment variables (`.env.example`):

```text
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_...
```

Mock mode uses `VITE_SUPABASE_URL=http://localhost:9999` and any publishable key string. There is no `.env.local` or `.env` in the workspace.

### 1.3 Local checks actually run

| Check | Result |
| --- | --- |
| `npm ci` | Passed; 45 packages, 0 vulnerabilities. |
| `npm run lint` | Passed with **17 warnings, 0 errors** (React purity/set-state-in-effect, fast-refresh export warnings, one unused test parameter). |
| `npm run build` | Passed; 107 modules. Main JS 640.11 kB (gzip 169.42 kB), chunk-size warning only. |
| `node --test supabase/functions/admin-accounts/core.test.mjs` | **15/15 passed.** |
| Android backend suite (`npm test` in `Revenex Android\supabase\tests`) | **142 PostgreSQL schema/RLS checks + 22 Edge checks + 74 Node security checks passed.** |
| `node validation/reconcile_test.mjs` | **9/9 assertions passed.** Applies 24 Android migrations + 9 panel migrations in PGlite. |
| Mock smoke test | Mock started on `:9999`; students=14, token user `p1`, fee_records=2; stub account creation and counter payment RPC worked. |
| Vite smoke test | Dev server returned HTTP 200, root element present, `/src/main.tsx` served. |
| Deactivated-admin RPC probe (temporary script, not committed) | **7 of 9 admin RPCs remained callable by a deactivated ADMIN**; see §5.2. |
| `validation/full_test.sql` | **Not run** — no `psql`, `pg_ctl`, `docker`, or `supabase` CLI on PATH. |
| `validation/attendance_rpc.test.mjs` | **Not run** — file is 0 bytes. |

### 1.4 Hosted verification

Not performed. The following are therefore unverified: real Supabase Auth/GoTrue, hosted RLS, hosted Edge Function deployment, Storage, Realtime, live Razorpay, and the Android app reading panel-written data.

---

## 2. Routes, sidebar modules, forms, and actionable controls

### 2.1 Navigation sources

- `src/App.tsx` owns the route map and the `PRINCIPAL`/`ADMIN` gate.
- `src/modules.ts` owns the directory, grouped menus, and pinned shortcuts.
- `src/components/Layout.tsx` renders the sidebar, top search, shortcuts, school/session label, and sign-out.

All `DIRECTORY`, `MENUS`, and `SHORTCUTS` entries currently have routes. The route-less display path exists in code but is not exercised by the current directory. The attendance sub-tabs **Machine Attendance**, **Holiday Record**, **Weekly Holiday**, **Machine Status**, and **RFID Punch Report** are inert spans; only **Leave Management** links to `/approvals`.

### 2.2 Screen and action matrix

| Route | Screen | Primary reads | Writes / actionable controls | Full-schema state |
| --- | --- | --- | --- | --- |
| `/login` | Login | Supabase Auth | Email, password, **Sign in** | Email/password only. Google and MFA missing. |
| `/` | Dashboard | `students`, `fee_records`, `leave_requests`, `notices`, `attendance` | **Approve** / **Reject** leave; navigation links | Read works. Leave review works but writes a duplicate audit row. |
| `/admissions` | Admissions | `students`, `sections`, `classes` | **Enroll** (RPC), **Edit**, **Remove** | Enroll/edit compatible. Remove fails when child rows exist (FK). |
| `/attendance` | Attendance | `classes`, `sections`, `students`, `attendance` | Class/section/date/sort, absent toggles, **Select all**, **Submit attendance** | **Broken**: direct `attendance` upsert is revoked. Also date/status contract mismatch. |
| `/faculty` | Faculty | `teachers`, `sections`, `classes`, `section_teachers` | Search, **Edit**, **Save changes** | Compatible (updates teacher payload only; does not change section assignments). |
| `/accounts` | Accounts & access | `profiles`; Edge Function | **New account**, role/name/email, **Create**, **Reset password**, **Deactivate**, **Copy** temp password | Edge Function unit-tested locally; not hosted. Parent creation cannot select a student. |
| `/structure` | Class setup | `classes`, `sections`, `subjects`, `timetables` | Tabs; **Add class/section/subject/slot**, **Remove** buttons | Class insert verified. Others compatible by grant/policy. Section/class deletion can be blocked by FKs. |
| `/fees` | Fees | `fee_records` | Search, status filter, **Adjust**, **Save changes** | Compatible; payment fields protected by trigger. |
| `/scholarship` | Scholarship | `fee_records` | Search, **Assign/Edit**, scholarship name, amount, **Save** | Compatible; same payment-field guard. |
| `/notices` | Notices | `notices` | **Publish notice**, **Edit**, title, content, category, audience, **Publish/Save** | **Broken**: direct `notices` upsert is revoked; audience values and version missing. |
| `/approvals` | Leave approvals | `leave_requests` | Tabs, **Review**, remark, **Approve**, **Reject** | Works via `review_leave`, but generates 2 audit rows (UPDATE trigger + `LEAVE_APPROVED`). |
| `/reports` | Oversight reports | `attendance`, `marks`, `fee_records`, `students`, `sections`, `classes`, `exams`, `assignments` | Tabs and filters only | Read-only. |
| `/activity` | Activity log | `audit_logs` | None | Read-only. On-screen hint about deletes/payments is stale. |
| `/modules` | All modules | Local `DIRECTORY` | Search | Local UI only. |
| `/exams` | Exams & marks | `exams`, `marks`, `students` | None | Read-only. |
| `/assignments` | Assignments | `assignments` | None | Read-only. |
| `/timetable` | Timetable | `timetables` | None | Read-only here; editing is in `/structure`. |
| `/materials` | Study materials | `study_materials` | None | Read-only; uploads stay in the Android app. |
| `/next-year-fees` | Next Year Fees | `academic_sessions`, `fee_records`, fee-draft RPCs | Target session, **Copy as draft**, **Adjust**, **Save changes**; **Publish unavailable** | Copy/adjust compatible. Publish is intentionally gated; the preview RPC is unused; the publish modal is unreachable. |
| `/expense` | Expense | `expenses` | **Record expense**, date/category/paid-to/amount/note, **Save**, **Delete** | Compatible. |
| `/counter-billing` | Voucher / Counter Billing | `fee_records`, `offline_fee_receipts` | Search, **Collect**, cash/cheque form, **Record payment**, **Mark cleared**, **Bounced**, **Done** | Cash path verified locally; cheque lifecycle compatible by inspection. |
| `/receipts` | Receipts | `fee_payment_receipts`, `razorpay_orders`, `fee_records` | None | Read-only; no print action exists. |
| `/calendar` | Calendar & events | `events` | **Add event**, **Edit**, title/description/date/time/location/category/organizer, **Save** | Compatible; no delete grant or button. |
| `/notifications` | Notification Center | `notifications`, `profiles` | None | Read-only; RLS limits to the caller's own inbox. |
| `/parent-links` | Parent Links | `parent_student_links`, `profiles`, `students` | None | Read-only; no link/unlink action. |
| `/documents` | Documents | `file_metadata`, `profiles` | None | Read-only; no upload/download action. |
| `/school` | School Info | `schools`, `students`, `teachers`, `classes`, `sections` | None | Read-only summary. |
| `/inventory` | Inventory | `inventory` | **Add asset**, **Edit**, item/category/location/quantity/condition/purchase date/value, **Save** | Compatible; no delete. |
| `/transport` | Transport | `transport_routes` | None | Read-only. |
| `/library` | Library | `library_books` | **Add book**, **Edit**, title/author/ISBN/category/copies/shelf, **Save** | Compatible; no delete or issue/return. |
| `/settings` | Settings | `schools`, `school_profile`, `academic_sessions` | **Edit** school profile (address/phone/email/website); **Edit dates** (start/end) | Compatible. |
| `/pta` | PTA | `pta_members`, `pta_meetings` | **Add/Edit/Remove** members and meetings; save forms | Compatible. |

### 2.3 Form and control inventory

- **Login:** email, password, sign in.
- **Dashboard:** no form; approve/reject leave; links to modules.
- **Admissions:** enroll modal (section, name, admission number, roll number, DOB, gender, blood group, parent name/phone/email, address, admission date, optional annual fee); edit modal (same minus fee); remove confirmation.
- **Attendance:** class, section, date (`dd-mm-yyyy`), sort by roll/name, per-student absent toggle, select-all, submit.
- **Faculty:** search; edit department, designation, qualification, phone, experience years, subjects, classes taught.
- **Accounts:** new account (full name, email, role Teacher/Accountant/Parent); reset-password confirmation; deactivate confirmation; copy temporary password.
- **Structure:** tabs for classes/sections, subjects, timetable; add class (grade); add section (class, division); add subject (name); add timetable slot (section, day, period, start/end, subject, teacher, room); remove buttons.
- **Fees:** search, status filter; adjust tuition, exam, transport, lab/library, discount, due date.
- **Scholarship:** search; scholarship name and amount.
- **Notices:** publish/edit notice (title, content, category, audience).
- **Leaves:** pending/approved/rejected tabs; review remark; approve/reject.
- **Reports:** attendance/academics/fee-collection tabs; section and student filters.
- **Next Year Fees:** target session, copy-as-draft; adjust draft heads, discount, due date; disabled publish control; unreachable publish confirmation code.
- **Expense:** date, category, paid to, amount, note; delete confirmation.
- **Counter Billing:** search; amount, cash/cheque, cheque number/bank/date, note; settle cleared/bounced.
- **Calendar:** title, description, date, time, location, category, organizer.
- **Inventory:** item, category, location, quantity, condition, purchase date, estimated value.
- **Library:** title, author, ISBN, category, total copies, available copies, shelf location.
- **Settings:** address, phone, email, website; session start/end.
- **PTA:** member name/role/phone/email/note; meeting title/date/status/agenda/minutes; remove confirmation.
- Read-only screens have no forms: Receipts, Notifications, Parent Links, Documents, School, Transport, Materials, Assignments, Exams, Timetable, Reports, Activity, Modules.

---

## 3. Data sources per feature

### 3.1 Source selection

- Every screen calls `src/api.ts`; screens do not build queries.
- `src/api.ts` calls `src/supabase.ts`, which creates one `@supabase/supabase-js` client from `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY`.
- When the URL points at `http://localhost:9999`, the Node mock answers the same REST/RPC/auth shapes.
- There is **no runtime fallback**: a failed Supabase request throws and the screen shows `ErrorBox`; it never switches to sample data.
- There is **no `localStorage`, `sessionStorage`, `IndexedDB`, `fetch`, `axios`, or `XMLHttpRequest` usage under `src/`.**
- Sample data lives only in `mock/fixtures.json` and is served only by the mock server. It is not imported by the app.
- Reads are one-shot `useAsync` calls. No Realtime subscriptions, storage uploads, or browser file persistence exist in the panel.

### 3.2 Feature-to-backend map

| Feature | Source / operations |
| --- | --- |
| Login/session | Supabase Auth `signInWithPassword`, `signOut`, `getUser`, `onAuthStateChange`; `profiles`, `schools`, `academic_sessions` selects. |
| Dashboard | `students`, `fee_records`, `leave_requests`, `notices`, `attendance`; `review_leave` RPC. |
| Admissions | `enroll_student` RPC; direct `students` update/delete; `classes`/`sections` selects. |
| Attendance | Direct `attendance` selects; intended write is direct upsert (broken). |
| Faculty | `teachers`, `sections`, `classes`, `section_teachers`; direct `teachers` payload update. |
| Accounts | `profiles` select; `admin-accounts` Edge Function (`list`, `create`, `reset_password`, `set_active`). |
| Class setup | Direct `classes`, `sections`, `subjects`, `timetables` CRUD. |
| Fees / Scholarship | Direct `fee_records` update of structure fields. |
| Notices | Direct `notices` upsert (broken); intended RPC is `write_notice`. |
| Leave approvals | `review_leave` RPC; `leave_requests` select. |
| Reports / Activity | Selects over `attendance`, `marks`, `fee_records`, `students`, `sections`, `classes`, `exams`, `assignments`, `audit_logs`. |
| Next Year Fees | `list_fee_drafts`, `copy_fee_structure`, `adjust_fee_draft`, `fee_draft_preview` (unused), `publish_fee_structure` (UI-gated). |
| Expense | Direct `expenses` insert/delete; select. |
| Counter Billing | `record_offline_payment`, `clear_offline_payment`; `offline_fee_receipts` select; `fee_records` select. |
| Receipts | Selects over `fee_payment_receipts`, `razorpay_orders`, `fee_records`. |
| Calendar | Direct `events` upsert; select. |
| Notifications | `notifications`, `profiles` selects. |
| Parent Links | `parent_student_links`, `profiles`, `students` selects. |
| Documents | `file_metadata`, `profiles` selects. |
| School / Settings | `schools`; `school_profile` select/upsert; `academic_sessions` select/update dates. |
| Inventory / Library | Direct `inventory` / `library_books` upsert; select. |
| PTA | Direct `pta_members` / `pta_meetings` insert/update/delete; select. |

### 3.3 Mock coverage

`mock/supabase.mjs` implements the auth, REST, and RPC shapes used by the panel against synthetic data. It enforces no security rules and is only suitable for exercising screens. Local verification covered a subset (login token, student/fee reads, account stub, counter cash receipt), not every screen.

---

## 4. Auth, permissions, database operations, migrations, storage, notifications

### 4.1 Authentication and role gate

- Sign-in is email + password through Supabase Auth. No `signInWithOAuth`, OTP, TOTP/MFA, or Google provider code exists.
- `src/auth.tsx` loads the user's `profiles` row, then school and academic-session names.
- `STAFF_ROLES = ['PRINCIPAL', 'ADMIN']`. Other roles are signed out on explicit sign-in. An already-existing non-staff session is redirected to `/login` rather than shown a distinct refusal screen.
- The gate is client-side presentation. Real data authorization is RLS and security-definer RPCs.
- No server-side “approved administrator membership” workflow exists. Profiles are pre-provisioned.
- No admin MFA enrollment or challenge exists in the panel or a backend policy.

### 4.2 Database operations

- All reads/writes go through `src/api.ts`.
- RLS scopes every query by `school_id`/`session_id` and relies on `erp_private.context_ok`, `staff`, `has_role`, `teaches`, and related helpers.
- Security-definer RPCs are the write path for enrollment, leave review, counter payment, fee drafts, attendance, and notices.
- Edge Function `admin-accounts` uses the service-role key server-side only; the browser never receives it.

### 4.3 Migrations and ordering

- Android app: 24 migrations, `202610200001_schema_rls.sql` through `202610300024_document_inspection.sql`.
- Panel: 9 migrations, `202611180009_admin_panel.sql` through `202611190017_admin_accounts.sql`.
- Filename ordering puts all Android migrations first and the panel migrations after them. All 33 applied cleanly in PGlite.
- The panel README/AGENTS statement “apply after the app's own migrations” is correct, but the older validation assumption of applying only through Android migration 8 is not. The reconciled order is required.
- **Important:** Android migrations 17 and 18 revoke direct `INSERT`/`UPDATE` on `attendance` and `notices` and replace them with `save_roll_call` and `write_notice`. The panel still uses direct upserts for both.

### 4.4 Deactivation behavior

- Panel migration 0017 adds `profiles.deactivated_at` and hardens `erp_private.context_ok`, `has_role`, `school_member`, `own_student`, and `teaches`.
- Direct RLS data access is cut immediately for deactivated profiles.
- Android RPCs that use `erp_private.staff()` or the actor helpers are also cut.
- **Gap:** admin-added security-definer RPCs from migrations 0010 and 0011 read `profiles` directly and never check `deactivated_at`. Locally reproduced with a deactivated ADMIN:
  - `record_offline_payment` — **allowed**
  - `clear_offline_payment` — **allowed**
  - `copy_fee_structure` — **allowed**
  - `list_fee_drafts` — **allowed**
  - `fee_draft_preview` — **allowed**
  - `adjust_fee_draft` — **allowed**
  - `publish_fee_structure` — **allowed** (can create fee obligations)
  - `write_notice` — denied correctly (uses `erp_private.staff()`)
  - `review_leave` — denied by the `leave_identity` trigger (its own role check does not include deactivation, but the trigger calls `staff()`)

This contradicts the stated guarantee that deactivation cuts access even for already-issued tokens.

### 4.5 Storage

- The panel has no upload/download behavior.
- `/documents` reads `file_metadata` only; the bucket is private and uploads are owner-created in the Android app.
- No panel code calls Storage APIs, signs URLs, or manages grants.

### 4.6 Notifications and audit

- `/notifications` reads the caller's own `notifications` rows. It does not send notifications.
- Notice publication and leave decisions create notifications through backend RPCs/triggers.
- `/activity` reads `audit_logs`. Backend triggers/RPCs write audit rows, including deletes (0016) and counter-payment events (0010).
- The Activity screen hint saying deletes and payment events are not logged is out of date.

---

## 5. Working, unverified, missing, and blocking

### 5.1 Working or compatible

- Email/password sign-in and the PRINCIPAL/ADMIN gate (mock-tested; hosted unverified).
- All read-only screens are wired to real tables with RLS-compatible selects.
- Admissions enrollment and edit.
- Fee structure and scholarship edits with payment-field protection.
- Counter Billing cash collection (verified) and cheque lifecycle (compatible).
- Expense, PTA, School Settings, Library, Inventory, Calendar, and Class Setup writes.
- Leave approval works, but with duplicate audit rows.
- Account creation/reset/deactivation Edge Function logic (unit-tested; hosted unverified).

### 5.2 Broken or blocking

1. **Attendance cannot save on the reconciled schema.**
   - `src/api.ts` upserts `attendance` directly with an id and `onConflict` on the old natural key.
   - Android migration 17 revokes direct writes. Local test returns `42501 permission denied for table attendance`.
   - The RPC contract also requires: `p_date` = today in Asia/Kolkata, a complete roster, `expected_version` per student, and statuses beyond PRESENT/ABSENT. The panel date picker allows arbitrary dates; historical dates are rejected.
2. **Notices cannot save on the reconciled schema.**
   - `src/api.ts` upserts `notices` directly. Android migration 18 revokes direct writes and returns `42501`.
   - The RPC requires `audience` in `All School|Teachers|Students|Guardians|Class`, `section_id` for Class, and `expected_version`.
   - The panel’s audience values are `All|Students|Parents|Teachers`, and its notice type has no version/section fields.
3. **Deactivated administrators can still call admin RPCs** (7 reproduced; see §4.4). This is the highest-severity backend gap because two of the callable RPCs move money.
4. **Student removal is blocked when linked rows exist.** `students` is referenced by attendance, marks, fee records, links, etc. without cascade; direct delete will fail. The UI claims history “may remain”, but the DB prevents the delete. Source/schema inspection, not exercised through the UI.
5. **Section deletion can be blocked** by students, timetables, assignments, exams, materials, and other child rows. The UI only guards class deletion by section count.
6. **Next Year Fees preview/publish are not actually wired.** `feeDraftPreview` is defined but unused; `setConfirmPublish` is never called from a live control, so the publish modal is unreachable. Publishing remains intentionally gated.
7. **New parent accounts cannot be linked to a student in the panel.** The Edge Function accepts `student_ids`, but the Accounts form does not send one, and Parent Links is read-only. A newly created parent sees no child.
8. **Teacher section assignments cannot be changed in the panel.** The Accounts form does not send `section_ids`; Faculty only edits the teacher payload.

### 5.3 Unverified

- Hosted Supabase Auth, RLS, RPCs, Edge Function deployment, Storage, Realtime, and rate limits.
- Google OAuth and MFA (not implemented at all).
- Android app reading panel-written data.
- Live Razorpay and webhooks.
- Every panel screen end-to-end; only the subset in §1.3 was exercised.
- `validation/full_test.sql` (no local PostgreSQL tooling).

### 5.4 Missing / not built

- Google sign-in, admin MFA enrollment/challenge, and a server-enforced approved-admin membership workflow.
- Student account creation in the panel; parent-student link/unlink UI.
- File upload/download, receipt printing, calendar/inventory/library deletion, and report export.
- A permanent, portable test for the panel’s attendance RPC adapter (`validation/attendance_rpc.test.mjs` is empty).
- Hosted CI/deployment configuration.

### 5.5 Carried-over artifact review

`validation/reconcile_test.mjs`

- Passes 9/9 locally and correctly reproduces the attendance/notices write denials.
- Uses an absolute import from `D:/VS Code/Revenex Android/...`, so it is not portable to another machine or CI.
- Does not cover the deactivated-admin RPC gap (§4.4), despite claiming deactivation coverage for a teacher read.
- Inserts some test data as the database owner rather than as an authenticated actor, so those setup steps bypass RLS.

`validation/attendance_rpc.test.mjs`

- Zero bytes. It is not a test and should not be treated as coverage.

`docs/BACKEND_RECONCILIATION.md`

- Useful and largely accurate on migration order and the attendance/notices incompatibilities.
- Contains claims that do not match the code:
  - “Working tree clean” — the panel tree has untracked `docs/` and validation scripts.
  - `school_profiles` / `save_school_profile` — actual table is `public.school_profile`; writes are direct, not an RPC.
  - `inventory_assets` — actual table is `public.inventory`.
  - `preview_fee_structure_publish` — actual RPC is `fee_draft_preview` and it is unused.
  - “Receipts: View & print” — no print action exists.
  - “Parent Links: Link/unlink” — screen is read-only.
  - “Calendar: CRUD” — there is no delete.
  - “Accounts list via Edge Function” — the list is a direct `profiles` select; only create/reset/deactivate use the Edge Function.
  - Activity delete/payment logging is described as absent, but 0010 and 0016 added both.
  - The report does not identify the deactivated-admin RPC gap.

`README.md` / `modules.ts`

- README still says attendance writes the same row shape as the Android app and re-saving corrects rather than duplicates. That was true before Android migration 17; it is false on the reconciled schema.
- `modules.ts` still comments that Attendance is a “local visual concept only - no backend”; that is stale.
- `Activity.tsx` still says deletes and payment events are not logged; both are now logged.

---

## 6. Recommended first implementation milestone

### Milestone 1 — Make the panel’s write path safe on the reconciled shared schema

**Goal:** A Principal/Admin can sign in and complete the two broken core workflows — daily attendance and notices — against the Android-compatible backend, without weakening deactivation or payment protections.

**Scope**

1. Replace `saveAttendance` with `save_roll_call`:
   - send `p_section`, `p_date` (Asia/Kolkata date), `p_slot`, and a complete `p_entries` array with each student’s current `expected_version`;
   - map the panel’s present/absent UI to the RPC statuses;
   - disable or explicitly reject non-today dates until a reviewed correction workflow exists;
   - surface stale-version and roster-mismatch errors in the UI.
2. Replace `saveNotice` with `write_notice`:
   - add `audience`, `sectionId`, and `version` to the notice model;
   - map `All|Parents` to `All School|Guardians`;
   - support `Class` targeting or hide it until the UI can choose a section;
   - send `0` for new notices and the loaded version for edits.
3. Harden deactivation for migration 0010/0011 RPCs:
   - add `deactivated_at is null` checks to counter-payment and fee-draft functions, or centralize an actor helper;
   - add a migration that is safe for already-deployed databases.
4. Consolidate leave review on `decide_leave` (or make `review_leave` stop writing its own audit row) so one approval produces one audit event.
5. Add/complete tests:
   - fill `validation/attendance_rpc.test.mjs` with the attendance adapter contract;
   - add explicit deactivated-admin assertions to the reconciliation suite;
   - keep the existing Android, Edge Function, build, and lint gates green.

**Acceptance criteria**

- On a disposable PostgreSQL with all 24 Android + 9 panel migrations (plus the new hardening migration), a PRINCIPAL/ADMIN can save today’s attendance and publish/edit a notice; a deactivated ADMIN cannot call any admin RPC.
- The panel shows the RPC’s validation errors rather than hiding them.
- No online payment fields are writable by the panel.
- `npm run build`, `npm run lint`, the Android suite, the Edge Function tests, and the reconciliation/attendance tests pass.
- Hosted verification remains explicitly deferred until credentials, Google sign-in, and MFA are in place.

**Deliberately out of scope for this milestone**

- Google OAuth, admin MFA, and the approved-membership onboarding flow (recommended Milestone 2).
- Refactoring every read screen.
- Un-gating Next Year Fees publishing.
- Receipt printing, uploads, parent-link editing, and delete workflows.

### Suggested follow-on order

1. **Milestone 2 — Admin identity:** Google OAuth, MFA challenge/enrollment, approved-admin membership, and server-side enforcement. This should precede any hosted rollout.
2. **Milestone 3 — Broken/unsafe CRUD:** student/section delete semantics, parent linking, teacher section assignment, and Next Year Fees preview wiring.
3. **Milestone 4 — Hosted verification and rollout:** apply migrations to a staging project, deploy `admin-accounts`, and verify Storage, Realtime, notifications, and Android interoperability.
