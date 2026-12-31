# Revenex ERP — School Admin Panel

**Final client handover report (1 January 2027):** See [REVENEX_FINAL_CLIENT_HANDOVER_REPORT.md](docs/REVENEX_FINAL_CLIENT_HANDOVER_REPORT.md) (adds Migration 47 Library issue/return & Inventory assignments **15/15 PASS**, Migration 48 `save_expense` IST date fix **PASS**, `AcceptanceTerm` root-cause findings, Vitest **98/98 PASS**, `oxlint` 0 errors, build PASS).

**31 December 2026 local acceptance:** The current [client delivery report](docs/REVENEX_CLIENT_DELIVERY_MASTER_REPORT.md), [complete results](docs/REVENEX_COMPLETE_TEST_RESULTS.md), and [final push decision](docs/REVENEX_FINAL_PUSH_DECISION.md) supersede older status summaries below. Selected physical Android ↔ ERP workflows passed; complete client, provider and production acceptance is still open. No push or deployment is authorized.

## Current isolated acceptance status

The active local demonstration identity is the fresh synthetic Principal `principal.fresh@revenex.test` in the isolated `revenex-acceptance-local` Supabase stack. Its password is stored only in the ignored local acceptance account file; never copy credentials into this README. The ERP browser and Android acceptance build use the same local database. The current evidence and scoped blockers are in [REVENEX_FINAL_OVERNIGHT_RELEASE_REPORT.md](docs/REVENEX_FINAL_OVERNIGHT_RELEASE_REPORT.md). Firebase push and QR attendance are excluded from the current demonstration scope. Production MFA policy and hosted data are not changed by the local demo overlay.

**Codex master handover & physical acceptance (30 December 2026):** Start at [CODEX_MASTER_HANDOVER_REPORT.md](docs/CODEX_MASTER_HANDOVER_REPORT.md). See also [PHYSICAL_DEVICE_END_TO_END_REPORT.md](docs/PHYSICAL_DEVICE_END_TO_END_REPORT.md), [MORNING_HANDOFF.md](docs/MORNING_HANDOFF.md), [BACKEND_IMPLEMENTATION_STATUS.md](docs/BACKEND_IMPLEMENTATION_STATUS.md), [ANDROID_ERP_INTEGRATION_MATRIX.md](docs/ANDROID_ERP_INTEGRATION_MATRIX.md), [SUPABASE_DEPLOYMENT_CHECKLIST.md](docs/SUPABASE_DEPLOYMENT_CHECKLIST.md), [PHYSICAL_DEVICE_TEST_CHECKLIST.md](docs/PHYSICAL_DEVICE_TEST_CHECKLIST.md), and [REVENEX_END_TO_END_VERIFICATION.md](REVENEX_END_TO_END_VERIFICATION.md). Physical phone `f34bbd1222` passed **17/18** executed checks (0 FAIL, 1 MIUI `androidTest` cancel, **0 crashes/ANRs**): Student, Teacher, Parent, and Principal MFA verified live; `PD-07` `REFUNDED` row rebuilt & physically retested PASS; Deno `assistant-entrypoint.test.mjs` PASS (1/1); live cross-app sync **37/37 PASS**.

The [account deletion investigation](docs/ACCOUNT_DELETION_REVIEW_2026-12-17.md) documents the read-only review, shared record blockers and proposed deletion workflow. No hosted accounts were deleted.

**Recovery acceptance, 15 December 2026.** The designated synthetic Gmail recovery link successfully set a password on the local account page, and the user signed in to the correct dashboard. Read-only hosted Auth metadata confirmed the later sign-in and consumed recovery token. The deployed Vercel app still serves an older bundle and returns 404 on direct account routes; production-domain acceptance awaits a separately approved deployment. Current status is recorded in [the execution checklist](docs/EXECUTION_CHECKLIST_2026-12-15.md).

Codex has resumed direct implementation. Current acceptance and pending actions are tracked in [the 15 December execution checklist](docs/EXECUTION_CHECKLIST_2026-12-15.md). Live Vercel direct routes currently return 404. The local callback navigation fix passes targeted tests and build, with fresh Gmail acceptance pending.

The two agent prompts require implementation, verification, and continued work on independent tasks when a dependency blocks progress. The newest recovery email reached the owner, but its link still displayed an invalid-link error after the local fix. [DeepSeek for Admin and backend](docs/DEEPSEEK_OVERNIGHT_PROMPT_2026-12-14.md) · [Hydrogen for Android and device](docs/HYDROGEN_OVERNIGHT_PROMPT_2026-12-14.md)

**DeepSeek continuation:** [Evidence and execution handover](<docs/DEEPSEEK_HANDOVER_2026-12-14.md>). Final isolated Android lintDebug and lintReview both passed with exit code 0; final-c log, receipt and HTML/XML reports are preserved.

**Next agent:** [Ordered remaining work, acceptance gates and resumption instructions](<docs/MANAGEMENT_HANDOVER_2026-12-14.md#agent-continuation-instructions-and-ordered-remaining-work>).

**14 December execution result:** [Consolidated management handover](docs/MANAGEMENT_HANDOVER_2026-12-14.md). Eight Edge Functions are ACTIVE. Real Auth/MFA, two-person recovery, Admin browser persistence, Storage, Realtime, results publication and both Android adapter variants passed using synthetic schools. Payment permission cutover is complete. Migration 41 fixes non-retrying stale conflicts; migration 42 adds the local transport fleet registry. Current source: 58 migrations and 22 Edge/support files. External providers, physical devices, Vercel rollout and the report's unfinished product workflows remain pending. Older dated sections are historical.

**Agent handover:** [One-file change history and verification for Admin and Android](docs/REVENEX_AGENT_HANDOVER.md).

The production build now rejects server credentials in public Supabase configuration before bundling. Its six configuration tests passed; the full Admin component suite is 59 tests. The original 12-asset candidate is preserved byte-for-byte locally, and Vercel production remains unchanged by explicit owner instruction.

The current [showcase directive and execution steps](docs/SHOWCASE_SETUP.md) use the existing `revenex-erp-demo` database. Backup preparation and a separate hosted staging project are outside this workflow. Preserve existing records and apply reviewed compatible changes with controlled hosted verification.

All 14 previously missing feature tables exist with RLS. Follow the [reconciliation history](docs/SHOWCASE_CONSOLIDATED_PLAN.md) and [source comparison](docs/SHOWCASE_MIGRATION_INVENTORY.md). Do not replay creation batches 04/05, document batch 07, payment batch 08 or migration 41.

Authenticated settings, admissions, attendance, expenses/PTA, catalog, concessions, reports and publication checks now have independent hosted read-back. Hosted-only card/report contracts were preserved. See the handover for precisely verified paths.

The older [expenses/PTA creation batch](docs/SHOWCASE_CHANGE_03.md) is historical and must not be replayed against existing tables. Actual hosted expense/PTA saves passed.

Local SPA routing and operator school provisioning are implemented. Current local built UI was tested against hosted Supabase; the older Vercel production commit has not been replaced. See the [deployment reconciliation](docs/PRODUCTION_RECONCILIATION_2026-12-13.md) for that distinct rollout boundary.

A **web-based School ERP Admin Panel** for school administrators (**`ADMIN`** and **`PRINCIPAL`** roles) that shares a single **Supabase (PostgreSQL)** backend with the **Revenex Android School App** (`D:\VS Code\Revenex Android`, used by teachers, students, and parents).

* **Admin Panel owns:** Admissions, faculty records, user account provisioning/deactivation, class/section/subject setup, fee structures, office counter billing (cash/cheque), receipts, school expenses, next-year fee drafts, notices/circulars, leave approvals, PTA records, school settings, daily attendance marking, library, inventory, transport routes, documents, calendar events, and oversight reports.
* **Android App owns:** Teacher-side homework assignment, exam marks entry, mobile roll-call attendance, student/parent views, and online fee payments.
* **Accountant access:** The separate web portal provides read-only school finance and online receipt views. Parent accounts enter the linked-child portal.
* **Current stage:** Local implementation plus selected hosted showcase acceptance using synthetic tenants. The complete shared release and external services remain unaccepted. [Execution log](docs/EXECUTION_LOG.md)

---

## 1. Tech Stack & Repository Layout

### Stack (`package.json`)
* **Frontend:** React `^19.3.1`, TypeScript `~7.0.2`, Vite `^8.3.6`, `react-router-dom` `^7.18.5`
* **Backend Client:** `@supabase/supabase-js` `^2.119.0` (only backend client)
* **UI / Styling:** 100% custom hand-rolled CSS and components (`src/theme.css` + `src/components/`). **No third-party UI library** (no Tailwind, MUI, Chakra, etc.).
* **Linting:** `oxlint` `^1.90.0`
* **Mock Server:** Plain Node HTTP server (`mock/supabase.mjs`, zero dependencies, port `9999`)
* **Edge Function:** Deno TypeScript (`supabase/functions/admin-accounts/index.ts`) + portable handler (`core.mjs`)

### Repository Layout
```text
erp-admin-panel/
├── index.html                        # App entry HTML
├── package.json                      # Scripts: dev, mock, build, lint, preview
├── vite.config.ts                    # Vite + React config
├── .env.example                      # Template for VITE_SUPABASE_URL & VITE_SUPABASE_PUBLISHABLE_KEY
├── public/                           # Favicon, icon sprite, Inter + Fraunces fonts
├── docs/
│   ├── ADMIN_PANEL_BACKEND_REPORT.md # Dashboard & module-to-backend readiness report
│   ├── BACKEND_BASELINE.md           # Screen-by-screen backend baseline matrix
│   ├── BACKEND_RECONCILIATION.md     # Android vs Admin migration & RPC reconciliation audit
│   └── HANDOFF.md                    # Developer & agent handoff guide
├── mock/
│   ├── supabase.mjs                  # In-memory mock of Supabase REST, RPC & Auth (:9999)
│   └── fixtures.json                 # Synthetic demo school data
├── src/
│   ├── main.tsx                      # React root
│   ├── App.tsx                       # All 32 routes + auth Gate
│   ├── auth.tsx                      # Session, profile, school/session resolution, role gate
│   ├── modules.ts                    # Navigation directory, shortcuts & grouped menus
│   ├── supabase.ts                   # Supabase client singleton
│   ├── api.ts                        # Single data layer — all DB queries & RPC calls live here
│   ├── types.ts                      # Shared TypeScript domain types
│   ├── theme.css                     # Design tokens & layout styles
│   ├── components/                   # Layout, ui primitives, icons, AttendanceMap
│   └── pages/                        # 32 screen components
├── supabase/
│   ├── seed.sql                      # Comprehensive synthetic seed (7 demo users + school data)
│   ├── functions/admin-accounts/     # Edge Function (index.ts, core.mjs, core.test.mjs)
│   └── migrations/                   # 10 Admin migrations (202611180009 – 202611200018)
└── validation/
    ├── full_test.sql                 # 83-check RLS SQL suite
    ├── shim.sql                      # Supabase auth/storage shim for plain PostgreSQL
    ├── reconcile_test.mjs            # PGlite test running all 24 Android + 10 Admin migrations
    ├── attendance_rpc.test.mjs       # Focused tests for save_roll_call RPC
    ├── test_seed.mjs                 # Verifies supabase/seed.sql against reconciled schema
    └── README.md                     # Validation instructions
```

---

## 2. All 32 Screens & Modules (`src/pages/`, `src/App.tsx`, `src/modules.ts`)

Top-bar pinned shortcuts: **Profile** (`/accounts`), **Admission** (`/admissions`), **Fees** (`/fees`), **Next Year Fees** (`/next-year-fees`).

| Category | Route | Page Component | Purpose & Backend Contract |
| :--- | :--- | :--- | :--- |
| **Auth / Home** | `/login` | `Login.tsx` | Email/password or Google sign-in, then TOTP two-step verification (`/auth/callback` receives the Google return) |
| **Auth / Home** | `/` | `Dashboard.tsx` | Fees summary, Attendance + MiniCalendar, Leave Approvals, Admissions, Notices |
| **Auth / Home** | `/modules` | `Modules.tsx` | Full module directory view |
| **Academics** | `/attendance` | `Attendance.tsx` | Daily roll-call register via `save_roll_call` RPC (optimistic locking, full roster, historical read-only) |
| **Academics** | `/approvals` | `Leaves.tsx` | Leave approvals via `decide_leave` RPC |
| **Academics** | `/structure` | `Structure.tsx` | Classes, Sections, and Subjects setup |
| **Academics** | `/timetable` | `Timetable.tsx` | Class timetables |
| **Academics** | `/assignments` | `Assignments.tsx` | Read-only view of teacher-assigned homework |
| **Academics** | `/exams` | `Exams.tsx` | Read-only view of exams & marks |
| **Academics** | `/materials` | `Materials.tsx` | Study materials |
| **Academics** | `/calendar` | `Calendar.tsx` | School calendar & events (`public.events`) |
| **Finance** | `/fees` | `Fees.tsx` | Fee structures (tuition, exam, transport, lab, discounts, due dates) |
| **Finance** | `/counter-billing` | `CounterBilling.tsx` | Office cash/cheque collection via `record_offline_payment` RPC (no Razorpay needed) |
| **Finance** | `/receipts` | `Receipts.tsx` | Offline fee receipt ledger (`RCP-<session>-NNNN`, clearance status) |
| **Finance** | `/next-year-fees` | `NextYearFees.tsx` | Copy fee structures into next-year drafts (**publishing gated in UI**) |
| **Finance** | `/expense` | `Expense.tsx` | School expense bookkeeping (`public.expenses`) |
| **Finance** | `/scholarship` | `Scholarship.tsx` | Scholarship & discount tracking |
| **People** | `/admissions` | `Admissions.tsx` | Student enrollment (`enroll_student` RPC), edit, and roster management |
| **People** | `/faculty` | `Faculty.tsx` | Teacher records & section assignments |
| **People** | `/parent-links` | `ParentLinks.tsx` | Parent-to-student account linking |
| **People** | `/pta` | `Pta.tsx` | PTA member directory & meeting records |
| **School** | `/notices` | `Notices.tsx` | Circulars & announcements via `write_notice` RPC (`All School`, `Students`, `Guardians`, `Teachers`, `Class`) |
| **School** | `/notifications` | `Notifications.tsx` | Notification center |
| **School** | `/library` | `Library.tsx` | Library book catalog |
| **School** | `/inventory` | `Inventory.tsx` | Campus asset & equipment inventory |
| **School** | `/transport` | `Transport.tsx` | Bus routes & driver records |
| **School** | `/documents` | `Documents.tsx` | File metadata & document registry (`erp-documents` bucket) |
| **School** | `/school` | `School.tsx` | School profile & billing configuration |
| **System** | `/reports` | `Reports.tsx` | Aggregate administrative reports |
| **System** | `/accounts` | `Accounts.tsx` | Staff/parent account creation, password reset & deactivation (`admin-accounts` Edge Function) |
| **System** | `/activity` | `Activity.tsx` | Audit logs (`public.audit_logs`) |
| **System** | `/settings` | `Settings.tsx` | Academic session dates & school settings |

---

## 3. Shared Database, Migrations & Seed Data

The backend runs **34 migrations in natural filename order** (no renaming required):
1. **Android Core Migrations (24 files in `Revenex Android/supabase/migrations/`):** Timestamped `202610...` (`0001`–`0024`).
2. **Admin Panel Migrations (10 files in `erp-admin-panel/supabase/migrations/`):** Timestamped `202611...`:
   * `202611180009_admin_panel.sql` — Staff policies + `erp_private.protect_fee_payments()`
   * `202611180010_counter_payments.sql` — `offline_fee_receipts`, `offline_receipt_counters`, `record_offline_payment()`
   * `202611180011_next_year_fees.sql` — Next-year fee drafts
   * `202611180012_expenses.sql` — `public.expenses`
   * `202611180013_fee_record_integrity.sql` — Fee integrity guards
   * `202611180014_school_settings.sql` — `public.school_profile` & session dates
   * `202611180015_pta.sql` — `public.pta_members` & `public.pta_meetings`
   * `202611180016_delete_audit.sql` — Delete-aware audit trail
   * `202611190017_admin_accounts.sql` — Account management support & deactivation cut-off
   * `202611200018_admin_hardening.sql` — Hardens admin-only RPCs against deactivated admins

### Synthetic Seed & Test Accounts (`supabase/seed.sql`)
Seeds **Greenwood International School** (`school_demo_01`, session `session_2026_27`) with 7 synthetic accounts (password: `DemoPass123!`):
* `admin@revenex.demo` (`ADMIN`) & `principal@revenex.demo` (`PRINCIPAL`) — Full panel access
* `accountant@revenex.demo` (`ACCOUNTANT`) — Rejected at panel sign-in
* `teacher@revenex.demo`, `teacher2@revenex.demo` (`TEACHER`), `student@revenex.demo` (`STUDENT`), `parent@revenex.demo` (`PARENT`) — Android app roles

---

## 4. Running Locally & Verification Commands

### Mock Mode (no Supabase backend needed)
```bash
npm install
npm run mock          # Terminal 1: mock server on http://localhost:9999 (data persists in mock/.state.json)
npm run dev           # Terminal 2: Vite app on http://localhost:5173
```
Sign in with a seeded demo email (`principal@revenex.demo` or `admin@revenex.demo`) and any password of 6+ characters. Teacher, parent and accountant emails are refused, as in production. `npm run mock:fresh` resets the demo data. "Continue with Google" opens a local stand-in account picker.

`.env.local` for mock mode:
```text
VITE_SUPABASE_URL=http://localhost:9999
VITE_SUPABASE_PUBLISHABLE_KEY=any-string
VITE_REQUIRE_MFA=false   # true to try the TOTP step; a demo user's current code: http://localhost:9999/__mock/totp?email=<email>
```

### Real Supabase Mode
Full staging steps, credentials needed and checks: `docs/STAGING_RUNBOOK.md`.
1. Copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_URL` and **publishable (anon)** `VITE_SUPABASE_PUBLISHABLE_KEY` (never the `service_role` key).
2. Apply migrations (`202610...` then `202611...`) in filename order, then run `supabase/seed.sql` if staging demo data is desired.
3. Deploy the Edge Function: `supabase functions deploy admin-accounts`.
4. Run `npm run dev` (or `npm run build` + `npm run preview`).

### Verification Suites
```bash
npm run lint
npm run build
npm test                # 43 component tests (Vitest, Testing Library)
npm run test:db         # 15 database and Edge Function suites; needs the Android checkout (read only)
npm run test:e2e        # 31 browser tests (Playwright) on a separate mock (:9998) and app (:5174), MFA on
```
The database suites run on in-process PostgreSQL (PGlite), and two of them (`concurrency` and the 85-check `full_test.sql` RLS suite) run on a throw-away real PostgreSQL started from the `embedded-postgres` dev dependency. Use `node --liftoff-only` if Node runs out of memory while loading PGlite. See `CHANGES_README.md` and `docs/IMPLEMENTATION_REPORT.md` for results and limits.

---

## 5. Deliberate Guardrails (Do Not Break)
1. **Never edit online payment fields from the panel:** `erp_private.protect_fee_payments()` blocks changes to `paidAmount` or `transactions` from `anon`/`authenticated`.
2. **Keep Next-Year Fee publishing gated** until school rollover/discount rules are approved.
3. **Keep all backend calls in `src/api.ts`:** Page components must remain presentational.
4. **Preserve the approved UI:** Keep `src/theme.css` and `src/components/ui.tsx` intact; do not add component libraries.
5. **Never expose `service_role` keys in the web app:** Only the `admin-accounts` Edge Function uses it server-side.

---

## 6. Project Task Board (Completed & Remaining Work)

### Completed Tasks
- [x] **Task 01 — UI Shell & 32 Admin Screens:** Built all 32 pages, custom theme (`theme.css`), navigation (`modules.ts`), and routing (`App.tsx`).
- [x] **Task 02 — Local Mock Backend:** Built `mock/supabase.mjs` + `mock/fixtures.json` on `:9999`.
- [x] **Task 03 — Admin Migrations & Edge Function:** Authored migrations `0009`–`0018`, `admin-accounts` Edge Function (`15/15` unit tests), and `validation/full_test.sql`.
- [x] **Task 04 — Android/Admin Schema Reconciliation:** Reconciled all 24 Android + 10 Admin migrations in `docs/BACKEND_RECONCILIATION.md` and `validation/reconcile_test.mjs`.
- [x] **Task 05 — Attendance RPC Compatibility (`save_roll_call`):** Replaced direct `attendance` upserts with `save_roll_call` RPC in `src/api.ts` and `src/pages/Attendance.tsx` (optimistic locking, full roster, historical read-only) + `validation/attendance_rpc.test.mjs`.
- [x] **Task 06 — Notices & Leave RPC Wiring:** Updated `saveNotice` (`src/api.ts` + `src/pages/Notices.tsx`) to call `write_notice` RPC and `reviewLeave` (`src/api.ts`) to call `decide_leave` RPC.
- [x] **Task 07 — Synthetic Seed Schema (`supabase/seed.sql`):** Created and verified `supabase/seed.sql` + `validation/test_seed.mjs` (7 demo users, classes, fees, receipts, expenses, notices, leaves, library, inventory, transport, PTA).
- [x] **Task 08 — Mock `write_notice` / `decide_leave`:** Mock mirrors the SQL: role check, audience validation, version check, targeted inbox notifications, audit rows; leave decisions notify the applicant. Verified in the browser (`e2e/workflows.spec.ts`, `e2e/modules.spec.ts` communication test) and in SQL (`validation/communication.test.mjs`).
- [x] **Task 09 — Google OAuth + TOTP MFA (code complete; hosted config pending):** `src/auth.tsx`, `src/pages/Login.tsx`, `/auth/callback`; MFA gate on all admin routes (`VITE_REQUIRE_MFA`, default on); profile-less Google accounts are signed out; `admin-accounts` refuses non-`aal2` tokens. Verified by `e2e/auth.spec.ts` (7) and `Login.test.tsx` (4). Needs the Google client and Supabase Auth settings in `docs/STAGING_RUNBOOK.md`.
- [x] **Task 10 — Next-Year Fee Publishing:** Approval (with preview and note), withdrawal, atomic publish RPC, promoted-student mapping. Verified in the browser including refresh persistence (`e2e/workflows.spec.ts`) and in SQL (`validation/fee_publication.test.mjs`).

### Remaining Tasks
- [ ] **Task 11 — Live Supabase Staging Deployment & Android Cross-Verification:**
  * **Scope:** Hosted/staging Supabase project, `.env.local`, `admin-accounts` Edge Function, `Revenex Android` app.
  * **Goal:** Configure `.env.local` (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`), apply all 34 migrations + `seed.sql`, deploy `admin-accounts`, and verify real JWTs, RLS, Storage, and bidirectional sync with the Android app.
  * **Acceptance Criteria:** Admin-written attendance, notices, fee structures, and leave decisions appear accurately in the Android app, and `ACCOUNTANT` / deactivated accounts remain blocked.

---

## Documentation References
* [HANDOFF.md](file:///d:/VS%20Code/erp-admin-panel/docs/HANDOFF.md) — Developer & agent handoff guide
* [ADMIN_PANEL_BACKEND_REPORT.md](file:///d:/VS%20Code/erp-admin-panel/docs/ADMIN_PANEL_BACKEND_REPORT.md) — Dashboard & module-to-backend readiness report
* [BACKEND_RECONCILIATION.md](file:///d:/VS%20Code/erp-admin-panel/docs/BACKEND_RECONCILIATION.md) — Full migration & RPC compatibility audit
* [BACKEND_BASELINE.md](file:///d:/VS%20Code/erp-admin-panel/docs/BACKEND_BASELINE.md) — Screen-by-screen backend verification matrix


---

## 7. Changes: connecting to the shared Android Supabase project (2026-12-10)

Branch `wip/reconciliation`. Nothing was pushed, merged, deployed or applied to the hosted database.

**Files changed**
* `.env.local` (gitignored): now holds the same `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` as Android's `supabase.local.properties` (project `nhaxnuaxyqkgnlkwpqkw`). `VITE_REQUIRE_MFA=true`. The values were copied by script and never printed.
* `.env.mock.local` (gitignored): backup of the previous mock-mode config (`localhost:9999`). Copy it back to `.env.local` to return to mock mode.
* `docs/SHARED_SUPABASE_CONNECTION.md` (new): project match, hosted-state findings, migration order, blockers.
* `docs/SHARED_ERP_ARCHITECTURE.md` (new): integrations, workflow ownership, shared tables, conflicts, credentials, next steps.
* `README.md`: this section only.

No source code, migrations, Android files or hosted data were modified. No new SQL was written.

**Verified**
* Admin and Android use the same project URL and publishable key (string comparison).
* `npm run lint`: 0 errors. `npm run build`: passes.
* Anonymous read probes: existing tables return 401 (RLS), missing tables 404. No data was read.
* The built bundle contains only the public publishable key. `.env.local` is not tracked and the key is not in `git diff`.

**Findings on the hosted project**
* It has Android's base tables (migrations 1 to 19). Android migrations 20 to 24 are not applied.
* None of the 13 Admin tables exist yet, so most Admin screens will not work until migrations are applied.
* `razorpay-payments`, `revenex-ai` and `inspect-document` respond. `admin-accounts` is not deployed.
* Google sign-in is disabled in hosted Supabase Auth.
* Do not run `supabase/seed.sql` on hosted. It uses tenant `school_demo_01`, hosted uses `revenex_demo`.

**Needs your approval**
1. Apply Android migrations 20 to 24, then Admin `202611180009` to `202612010024`, after a backup check.
2. Create a hosted ADMIN or PRINCIPAL account (Supabase dashboard) and enrol TOTP.
3. Deploy `admin-accounts`.
4. Optional: enable the Google provider and add `/auth/callback` as a redirect URL.

---

## 8. Changes: payment authorization, AAL2 enforcement, Login IDs, push foundation (2026-12-12)

Branch `wip/reconciliation`. Nothing was pushed, merged, deployed or applied to a hosted
database. Production remains behind the approval gate.

**Migrations**
* `202612120026_payment_authorization.sql` (new): ACCOUNTANT can no longer reserve a
  Razorpay order; test payments are enabled per school through
  `public.school_payment_settings` instead of the hardcoded demo tenant; settlement and
  failure recording still work after a school is opted out. Function signatures and
  grants are unchanged; `revenex_demo` is opted in.
* `202612120027_mfa_aal2_and_parent_login_ids.sql` (new): `erp_private.aal2()` reads the
  assurance level from the request JWT; a BEFORE INSERT/UPDATE/DELETE trigger on
  staff-managed tables rejects an ADMIN/PRINCIPAL write when the session is not `aal2`.
  Reads, teachers, students, parents, accountants and service-role calls are unchanged.
  Parent accounts can now receive a Login ID; ADMIN/PRINCIPAL still cannot.
* `202612120028_push_devices_and_delivery.sql` (new): opt-in FCM groundwork. `push_devices`
  stores one active token per user and device with own-row reads and RPC-only writes;
  `push_delivery` is a service-only outbox filled by an AFTER INSERT trigger on
  `notifications`; `claim_push_deliveries` / `complete_push_delivery` /
  `revoke_push_device` are service-role only and use `SKIP LOCKED`. Delivery rows never
  store the FCM token. The database inbox remains the source of truth.
* `supabase/functions/push-dispatch/` (new): portable `core.mjs`, Deno `index.ts` and
  `core.test.mjs`. The function sends claimed rows through FCM HTTP v1 using a cached
  service-account JWT, revokes unregistered tokens, retries 429/5xx with backoff and
  authenticates the scheduler with `PUSH_DISPATCH_TOKEN`.
* `src/lib/push.ts`, `public/firebase-messaging-sw.js`, Settings toggle (new): optional
  browser push for the Admin panel. With every `VITE_FIREBASE_*` value present, the admin
  can allow notifications; the client gets an FCM web token and calls
  `register_push_device` (`admin-web`). Without config the toggle is hidden and the inbox
  is unaffected. `firebase` is a new runtime dependency, imported lazily.

**UI fix**
* `src/pages/Timetable.tsx`: restored the class/section picker, the
  `Class {grade}-{division}` heading and the link to Class Setup, fixing the failing
  timetable Playwright check.

**Validation**
* `validation/payment_authorization.test.mjs` (new): accountant denial, payer and staff
  reservation, opt-in gate, test-key gate, settlement and failure recording for a second
  school, opt-out capture, settings RLS.
* `validation/mfa_aal2.test.mjs` (new): aal1 denial for direct and RPC staff writes,
  reads still allowed, teacher leave at aal1 allowed, service role allowed, parent Login
  ID assignment at aal2.
* `validation/login_ids.test.mjs`: parent assignment and resolution coverage.
* `validation/push_delivery.test.mjs` (new): registration, token rotation and transfer,
  enqueue per active device, claim/complete, retry vs terminal failure, missing-device
  skip, unregister, service revoke and RPC-only access.
* `supabase/functions/push-dispatch/core.test.mjs` (new): auth, batch clamping, sent,
  revoked, retry, permanent failure, transport error and no-secret-leak checks.
* `src/lib/push.test.ts` (new): config completeness and the service-worker query carrying
  only public identifiers.
* `validation/run-all.mjs`: the new database and function suites are registered.
* Harnesses (`validation/lib/harness.mjs`, `validation/lib/pgharness.mjs`,
  `validation/attendance_rpc.test.mjs`, `validation/reconcile_test.mjs`) accept an `aal`
  option and default tests to `aal2`; `validation/run_full_test.mjs` sets a session-level
  `aal2` before the raw SQL suite.
* Local run on 2026-12-12: `node validation/run-all.mjs` -> 21 passed, 0 failed,
  0 blocked. `npm test` -> 45 passed. `npm run lint` -> 0 errors, warnings unchanged.
  `npm run build` -> passes. `npx playwright test e2e/modules.spec.ts -g "class setup"`
  -> 1 passed. The FCM host type check was not run because Deno is not installed; real
  browser push was not exercised because no VAPID key or Firebase web config is present.

**Docs**
* `docs/MIGRATION_OWNERSHIP.md`: migration table updated (including `202612120028`) and the
  approved exception for the three Razorpay RPC bodies recorded.
* `docs/INTEGRATION_READINESS.md`: `push-dispatch` and the push backend status recorded;
  the earlier "deliberately absent" note is replaced with what exists now.
* `docs/decisions/ADR-002-login-ids.md`: parent scope and the 2026-12-12 test note.

**Still blocked / needs approval**
* Rotate the six exposed server credentials before any deploy.
* Read-only production DB verification, a staging project and a real FCM device test are
  unavailable locally.
* No production migration, deploy, auth change or live payment is approved by this record.
* Public signup remains open until invitation/manual provisioning is proven.
# Backend execution update — 13 December 2026

Android Principal school sign-in now supports Supabase TOTP enrollment and challenge. It verifies the same account at AAL2 before loading the school snapshot. The Admin validation suite checks that password-only Principal access cannot publish a notice and that AAL2 can. See the [shared execution log](docs/EXECUTION_LOG.md) for current verification and the remaining hosted acceptance.

Backend work, current tests, release requirements and unresolved hosted dependencies are recorded in [the execution log](docs/EXECUTION_LOG.md) and [backend operations guide](docs/BACKEND_OPERATIONS.md). New migrations 29–33 address push authorization/retries, missing-claim MFA, original payment caller assurance, atomic account access, event history/reconciliation and approved TEST refunds. A signed Resend Auth email hook and invitation endpoint are prepared. This session preserves both frontends and existing WIP; it does not establish hosted production readiness. Use the current operations guide over historical staging instructions below.
# Refund and reconciliation continuation

Admin **Receipts** now contains the TEST refund request, review and submission workflow, plus a read-only payment reconciliation report and CSV export. Migration 34 supports the updated status check. Migration 35 protects session-date changes with administrator MFA. See the [operations guide](docs/BACKEND_OPERATIONS.md) and [acceptance inventory](docs/BACKEND_PARITY.md) for setup and verification.

### Account invitations and Principal MFA recovery — 13 December 2026

Accounts supports email invitations, resending pending invitations and the proposed two-person Principal MFA recovery procedure. Browser links use a dedicated password setup screen. Android supports verified authenticator management and a separate password recovery Auth client. The coordinated release contains 52 migrations (24 Android base and 28 Admin). See the [operator guide](docs/BACKEND_OPERATIONS.md), [execution evidence](docs/EXECUTION_LOG.md) and [shareable handover](docs/REVENEX_AGENT_HANDOVER.md).

### Parent and Accountant portals, transport allocations and device testing

Parents can switch between linked children and view recent academic records, fee balances, eligible receipts, managed attachments and their assigned route. Accountants have separate read-only fee and receipt pages with export and reconciliation. Authorized school staff assign, move or release transport seats in Admin. These workflows use migrations 37–39 and the shared school authorization boundary. Keep the [backend and client matrix](docs/BACKEND_PARITY.md) and [agent handover](docs/REVENEX_AGENT_HANDOVER.md) with the release.

The paired Android project has an offline Review option with network permission removed for physical Local Demo testing. Device evidence and hosted acceptance status are in the execution log and the Android device test record.

Admin report reads now paginate completely with explicit tenant/session filters and fail on incomplete/oversized datasets. Nine hosted read-only checks matched independent SQL; 64 Admin unit tests passed. See the management handover continuation for limitations and current candidate evidence.

Reports browser CSV/read-back and isolation acceptance now passed five checks. Operator onboarding has a default-read-only CLI (scripts/provision-school.mjs in Admin), with confirmed identity checks and explicit idempotent apply/read-back; public self-registration remains pending. See current handover receipts.

**Active ownership transfer:** DeepSeek in Antigravity continues remaining implementation. Update both READMEs and execution evidence after each batch; maintain Admin docs/DEEPSEEK_RETURN_TO_CODEX.md for Codex resumption. [Current ownership and execution instructions](<docs/DEEPSEEK_HANDOVER_2026-12-14.md>).

Hosted fleet registry and consistency migrations 42/43 are applied. Full backend regression 33/33, hosted fleet API 6 checks and actual Admin fleet browser 4 checks passed. USB cloud Principal login/MFA reached the dashboard and exposed a legacy teacher-decoder issue; a model compatibility fix and two focused tests are in verification. See latest management handover for exact receipts and remaining gates.

Proposed opt-in scholarship applications, independent review and fee-concession awards are implemented and hosted-verified (six API checks, four browser checks). Backend regression is 34/34 and the manifest is 60 migrations/22 Edge files. Android device testing exposed minimal teacher/exam payload compatibility gaps; fixes and targeted regression are in progress. See the latest management handover for exact receipts, limitations and current-source acceptance status.

Latest checkpoint: fleet and proposed manual scholarship workflows are hosted-applied and tested; backend 34/34, targeted Android compatibility 3/3, physical Principal 4 checks passed. Current full Android/Review/lint acceptance and remaining modules are pending. Historical test receipts were lost through Playwright default output cleanup; see Admin docs/EVIDENCE_RECOVERY_2026-12-14.md and the newest management checkpoint. Future browser output is isolated.


## Integration acceptance — 14 December 2026

Latest evidence and manual acceptance steps: [integration acceptance report](docs/INTEGRATION_ACCEPTANCE_2026-12-14.md). Local Auth-email/refund/push handler tests and mocked Razorpay security tests pass, but email and Razorpay provider E2E remain blocked. Registration was confirmed historically by a synthetic Principal Android outbox row; the current zero active-row read-back followed logout, whose code intentionally unregisters the device. FCM delivery and scheduler remain untested. No external messages or transactions were sent.


## Gmail acceptance status — 14 December 2026

Synthetic invitation delivery reached the owner's Inbox and Auth confirmation completed, but the link redirected to localhost:3000/ and failed because no local server was listening. The callback format also differs from the current /auth/account token-hash handler. No recovery email was sent. The screenshot exposed a bearer token and was not saved; owner must revoke the synthetic session. Details: [integration acceptance report](docs/INTEGRATION_ACCEPTANCE_2026-12-14.md).

## Account-link hardening, guardian onboarding and school onboarding — 15 December 2026

The account-link callback now merges query and fragment parameters, rejects conflicting duplicates and classifies GoTrue error/PKCE callbacks; parser/page tests and 3 real-browser E2E checks passed locally, while the hosted recovery flow remains unverified until deploy and a fresh password save. Admitted applications now show a guardian panel to link an existing parent or invite a new guardian (duplicate-email refusal, failure and unconfirmed-delivery states). Operator-reviewed school onboarding is available locally: migration 45 adds authenticated intake, independent confirmed-operator review and approved-only activation through canonical `provision_school`; `scripts/provision-school.mjs` gained read-only-by-default `--review`/`--activate` modes; the `/onboarding` client is behind `VITE_SCHOOL_ONBOARDING=false` pending frontend-owner approval. Full backend regression is 35/35, Admin Vitest 89/89, build and lint pass, and the manifest verifies 61 migrations / 22 Edge files. No hosted migration, deployment, provider call or commit occurred. See the latest execution log and management handover for receipts and limits.

### School ID sign-in
Local Android supports school code and Student/Teacher login ID alongside email. New accounts provisioned through the local admin-accounts handler receive a login ID. Email invitation is the default in Accounts. Hosted deployment, ID assignment for existing accounts and live acceptance remain pending. See docs/EXECUTION_LOG.md.

### Web MFA roles — 17 December 2026
The current local web client requires a TOTP authenticator for Admin, Principal and Accountant when `VITE_REQUIRE_MFA` is enabled. The Parent portal uses email/password without a web MFA enrollment step. Student and Teacher roles are not admitted to the web portal. Backend AAL2 checks for privileged staff operations remain in force; changing a frontend flag does not remove them. The Vercel production build has not been updated with this local change.

On 17 December, the owner authorized converting the designated synthetic showcase Accountant profile to Admin. The single profile change and audit entry were independently read back. Its existing password and verified authenticator remain in place; the private password cannot be retrieved from the database. The owner must sign out and complete a fresh Admin browser MFA test before calling that workflow accepted.

The recovery page now reports sanitized password-policy/session failures and retains the verified session for an on-page retry after a policy rejection. The focused AccountLink suite passed 10/10 and the Admin build passed. The owner's latest live password-save attempt failed with the old generic message; a successful retry and lost-authenticator recovery are still pending.

Recovery and invitation password forms now have an eye control for each field, including a visibility interaction test. The local form minimum is eight characters, while hosted Supabase can still reject weak or reused passwords. The current AccountLink suite is 11/11; build and lint pass. No hosted Auth configuration was changed.

For accounts with a verified authenticator, Supabase Auth can require AAL2 before updating a password even from a recovery link. The local account-link page now distinguishes this from an expired session and supports a TOTP challenge before saving. A lost authenticator still needs the audited school-admin reset path; repeated password emails cannot bypass it. Focused tests are 12/12 and the build passes. Hosted acceptance remains pending.

The owner requested a new QR for the designated synthetic Admin after losing every authenticator. A project-owner Auth Admin API recovery removed that account's sole verified factor, wrote started/completed audit entries, and independently verified zero remaining factors. This action did not change the account password or any other Auth user. The owner must now complete a fresh password reset if needed, sign in, scan the newly offered QR and verify a code. Browser acceptance is pending; Vercel production remains unchanged.

## Isolated Demo Acceptance

The `revenex-acceptance-local` Docker/Supabase stack is reserved for synthetic demo accounts and uses the same local database for the Android acceptance app and ERP panel. The demo SQL overlay lives in `supabase/demo/isolated_demo_mode.sql`; apply it only to the isolated local stack after the reviewed base migrations. It is not in `supabase/migrations` and must not be applied to a hosted or production project.

The clients require both a local acceptance configuration and the server-side `revenex_demo_mode()` marker to bypass demo MFA. Production MFA/AAL2 policy remains on the normal production configuration. See [the current final acceptance report](docs/REVENEX_FINAL_MASTER_RELEASE_REPORT.md) for verified results and blockers. Current ERP role gates remain: Principal/Admin, Parent and Accountant can use their ERP portals; Teacher/Student are Android roles.

