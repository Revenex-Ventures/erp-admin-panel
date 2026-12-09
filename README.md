# Revenex ERP — School Admin Panel

A **web-based School ERP Admin Panel** for school administrators (**`ADMIN`** and **`PRINCIPAL`** roles) that shares a single **Supabase (PostgreSQL)** backend with the **Revenex Android School App** (`D:\VS Code\Revenex Android`, used by teachers, students, and parents).

* **Admin Panel owns:** Admissions, faculty records, user account provisioning/deactivation, class/section/subject setup, fee structures, office counter billing (cash/cheque), receipts, school expenses, next-year fee drafts, notices/circulars, leave approvals, PTA records, school settings, daily attendance marking, library, inventory, transport routes, documents, calendar events, and oversight reports.
* **Android App owns:** Teacher-side homework assignment, exam marks entry, mobile roll-call attendance, student/parent views, and online fee payments.
* **Accountant exclusion:** `ACCOUNTANT` accounts are deliberately rejected at sign-in (`src/auth.tsx`) because backend RLS restricts them to fee/payment reads only.
* **Current stage:** Local prototype & staging-ready. Verified locally against an in-memory mock server (`mock/supabase.mjs`) and in-process PostgreSQL (`PGlite`). Nothing has been pushed or deployed to a hosted Supabase project yet.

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
| **Auth / Home** | `/login` | `Login.tsx` | Email/password sign-in |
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
npm run mock          # Terminal 1: mock server on http://localhost:9999
npm run dev           # Terminal 2: Vite app (sign in with any email + password)
```
`.env.local` for mock mode:
```text
VITE_SUPABASE_URL=http://localhost:9999
VITE_SUPABASE_PUBLISHABLE_KEY=any-string
```

### Real Supabase Mode
1. Copy `.env.example` to `.env.local` and fill in `VITE_SUPABASE_URL` and **publishable (anon)** `VITE_SUPABASE_PUBLISHABLE_KEY` (never the `service_role` key).
2. Apply migrations (`202610...` then `202611...`) in filename order, then run `supabase/seed.sql` if staging demo data is desired.
3. Deploy the Edge Function: `supabase functions deploy admin-accounts`.
4. Run `npm run dev` (or `npm run build` + `npm run preview`).

### Verification Suites
```bash
npm run lint
npm run build
npm test                # 39 component tests (Vitest, Testing Library)
npm run test:db         # 14 database and Edge Function suites; needs the Android checkout (read only)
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

### Remaining Tasks (Execute in Order)
- [ ] **Task 08 — Update Mock & Tests for `write_notice` and `decide_leave`:**
  * **Scope:** `mock/supabase.mjs`, `validation/reconcile_test.mjs` / dedicated tests.
  * **Goal:** Ensure `mock/supabase.mjs` handles `/rest/v1/rpc/write_notice` and `/rest/v1/rpc/decide_leave` identically to PostgreSQL so local mock mode exercises the exact RPC paths without errors.
  * **Acceptance Criteria:** Publishing/editing a notice and approving/rejecting a leave work cleanly in mock mode (`npm run mock` + `npm run dev`), and all validation suites + `npm run lint` + `npm run build` pass.

- [ ] **Task 09 — Admin Authentication Hardening (Google OAuth + TOTP MFA):**
  * **Scope:** `src/pages/Login.tsx`, `src/auth.tsx`, Supabase Auth config.
  * **Goal:** Upgrade from email/password + client role gate to **Google OAuth** sign-in with **Supabase TOTP MFA** challenge (`supabase.auth.mfa`) and server-enforced school membership verification.
  * **Acceptance Criteria:** Non-admin or unverified accounts are rejected server-side; MFA is required before accessing admin routes; approved UI layout/tokens remain intact.

- [ ] **Task 10 — Next-Year Fee Publishing Workflow:**
  * **Scope:** `src/pages/NextYearFees.tsx`, `src/api.ts`, `supabase/migrations/202611180011_next_year_fees.sql`.
  * **Goal:** Keep publishing gated until formal approval, then implement dry-run conflict checks (draft heads, grade promotions, explicit discount re-application) and an atomic publish RPC.
  * **Acceptance Criteria:** Dry-run reports conflicts accurately; publishing creates active session fee records without touching online payment fields or existing session ledgers.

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
