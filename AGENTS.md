# AGENTS.md — Technical guide to the Revenex ERP admin panel

This file explains the whole project to any developer or AI tool picking it up. Read it
before changing anything. It covers what the project is, how it is structured, how to run
it, the backend contract, the decisions that are deliberate (do not "fix" them), and what
is not done yet.

## What this is

A **web admin panel for school management** in the Revenex school ERP. It sits on the same
Supabase backend as the Revenex Android school app and covers the work a school's ERP
administrator (Admin or Principal) does: admissions, faculty records, login accounts, class
setup, fee structures, counter billing, expenses, next-year fee drafts, notices, leave
approvals, PTA records, school settings, daily attendance marking, library, inventory,
calendar events and oversight reports.

Homework and marks entry stay teacher-side in the Android app. This panel does not replace
the app; it is the admin's desk.

- **Status:** local prototype stage. Runs against an in-memory mock backend with sample
  data. Nothing is deployed; the Supabase migrations and Edge Function in this repo have
  not been applied to a live project; the Android app reading panel-written data is untested.
- **Audience of the UI:** the school's ERP admin. Accountant accounts are rejected at
  sign-in on purpose (they hold fee/payment reads only, so the panel would render empty).

## Stack

- React 19 + TypeScript, Vite 8, react-router-dom 7
- `@supabase/supabase-js` v2 — the only backend client
- No component library: all UI is hand-rolled in `src/components/` + `src/theme.css`
- Mock backend: plain Node (`mock/supabase.mjs`), no dependencies
- Validation: SQL suite (`validation/`) run against a disposable local PostgreSQL; Edge
  Function tests with `node --test`

## Repository layout

```
erp-admin-panel/
├── index.html                  App entry page
├── package.json                Scripts: dev, mock, build, lint, preview
├── vite.config.ts              Vite + React plugin
├── tsconfig*.json              TypeScript project references
├── .env.example                VITE_SUPABASE_URL + VITE_SUPABASE_PUBLISHABLE_KEY template
├── .gitignore                  node_modules, dist, *.local (keeps .env.local out of git)
├── public/                     favicon, icon sprite, Inter + Fraunces fonts
├── src/
│   ├── main.tsx                React root
│   ├── App.tsx                 All routes
│   ├── theme.css               Design tokens: black sidebar, white content, blue accent
│   ├── modules.ts              Left-nav directory: name → route. Entries WITHOUT a route
│   │                           are confirmed scope that is not built yet (listed, inert)
│   ├── types.ts                Shared data types
│   ├── supabase.ts             Supabase client (reads VITE_SUPABASE_* env)
│   ├── api.ts                  Data layer every screen calls; the only place that shapes
│   │                           queries and writes
│   ├── auth.tsx                Session + profile loading; gates to PRINCIPAL/ADMIN roles
│   ├── components/             Layout (sidebar + top bar), ui primitives, icons,
│   │                           AttendanceMap (colour-coded attendance calendar)
│   └── pages/                  One file per screen, ~30 screens (Dashboard, Admissions,
│                               Attendance, Fees, NextYearFees, CounterBilling, Receipts,
│                               Expense, Scholarship, Faculty, ParentLinks, Pta, Notices,
│                               Notifications, Library, Inventory, Transport, Documents,
│                               School, Accounts, Reports, Activity, Settings, Structure,
│                               Timetable, Assignments, Materials, Exams, Calendar, Leaves,
│                               Modules, Login)
├── mock/
│   ├── supabase.mjs            In-memory mock of the Supabase REST/RPC/auth surface (:9999)
│   └── fixtures.json           Synthetic demo school (students, staff, fees, attendance)
├── supabase/
│   ├── migrations/             202611180009 … 202611190017, apply in filename order AFTER
│   │                         the Android app's own migrations
│   └── functions/
│       └── admin-accounts/     Edge Function: index.ts (Deno host), core.mjs (whole
│                               handler, portable), core.test.mjs
└── validation/
    ├── full_test.sql           83-check suite over real RLS policies
    ├── shim.sql                Minimal Supabase-compatible shim for plain PostgreSQL
    └── README.md               How to run the suite
```

## Running it

### Mock mode (no backend needed)

```bash
npm install
npm run mock     # terminal 1: in-memory mock on http://localhost:9999
npm run dev      # terminal 2: the panel; sign in as principal@revenex.demo or admin@revenex.demo (any 6+ char password)
```

`.env.local` for mock mode:

```
VITE_SUPABASE_URL=http://localhost:9999
VITE_SUPABASE_PUBLISHABLE_KEY=any-string
```

The mock holds synthetic demo data and enforces no security rules. It exists so screens can
be exercised without a backend.

### Against a real Supabase project

1. Copy `.env.example` to `.env.local`, fill in the project URL and the **publishable
   (anon) key** — never the service-role key. The service-role key must never appear in
   this web app, in git, or in the browser.
2. Apply `supabase/migrations/202611180009_*.sql` … `202611190017_*.sql` in filename order
   (after the app's own migrations), with the project operator's normal process.
3. Deploy the Edge Function: `supabase functions deploy admin-accounts`.
4. `npm run dev`, or `npm run build` + `npm run preview`.

## Architecture

```
pages/*.tsx  →  src/api.ts  →  src/supabase.ts  →  Supabase (PostgREST / RPC / Auth / Edge Function)
```

- Every screen talks to `api.ts`; screens never build queries themselves.
- `auth.tsx` loads the signed-in user's `profiles` row and resolves school + academic
  session names. Roles other than PRINCIPAL/ADMIN are shown a refusal, not an empty UI.
- `modules.ts` is the single source of the left navigation. Adding a screen means: a page
  component, a route in `App.tsx`, and a directory entry in `modules.ts`.
- The mock implements the same REST/RPC/auth surface the app calls, so screen code is
  identical in mock and live modes.

## Backend changes in this repo (review before applying — they change live permissions)

Migrations `0009`–`0017`, in order:

| Migration | Adds |
| --- | --- |
| 0009 admin_panel | Staff management policies on the app's existing tables; `erp_private.protect_fee_payments()` |
| 0010 counter_payments | Office counter collection: cash credits immediately, cheques pending until cleared |
| 0011 next_year_fees | Next-year fee drafts: copy a session's fee structure into editable drafts |
| 0012 expenses | School expense records (bookkeeping only) |
| 0013 fee_record_integrity | Fee-record integrity guards |
| 0014 school_settings | School settings storage |
| 0015 pta | PTA members and meetings |
| 0016 delete_audit | Delete-aware audit trail |
| 0017 admin_accounts | Account-management support; hardens every tenant/role helper so a deactivated profile has no data access, even with an already-issued token |

Edge Function `admin-accounts`: server-side account creation (staff/parent logins with a
temporary password), password reset and deactivation. Only Principal/Admin of the same
school can call it; self-changes and deactivating the school's last active administrator
are refused; every action is audited and rate-limited. It uses the project's built-in
service-role secret, which never reaches the browser.

## Deliberate decisions — do not "fix" these

1. **The panel never records or edits online payments.** `protect_fee_payments()` makes
   fee edits from this panel unable to change `paidAmount` or `transactions`; the payment
   server is the only source of payment truth. The Fees page edits fee *structure* (heads,
   discounts, due dates) only.
2. **Counter Billing** is for office collections: cash credits the ledger immediately; a
   cheque stays pending and reduces the balance only after it clears.
3. **Next Year Fees publishing is intentionally disabled in the UI** until it is approved.
   Drafts are not bills; discounts never carry over automatically — each is re-applied
   deliberately.
4. **Attendance writes the same row shape the Android app writes** (same id convention,
   `session_slot` and payload), so a roll call saved in either place appears in both, and
   re-saving the same class and date corrects the record instead of duplicating it.
5. **Accountant accounts cannot sign in** — they hold fee/payment reads only.
6. **Read-only views exist on purpose** for data teachers or operators manage (homework,
   marks, machine/RFID attendance sub-tabs).
7. **Deactivation cuts access immediately** (0017), even for already-issued tokens.
8. Some `modules.ts` entries are confirmed scope but not built yet — they are listed in
   the nav as readable but inert, so the admin can see the full module map.

## Validation

- `validation/` runs every migration on a disposable local PostgreSQL and executes an
  83-check suite over real RLS policies: tenant isolation, counter-payment lifecycle,
  integrity guards, settings, PTA, delete audit, deactivation cut-off, the attendance
  roll-call path (staff mark/correct allowed; parent, unassigned teacher, spoofed marker
  and cross-tenant reads denied), and the library/inventory/events add-edit path. See
  `validation/README.md` for how to run it.
- The admin-accounts handler was executed against a self-hosted local GoTrue + PostgREST
  stack (real JWTs, synthetic data): create/reset/deactivate, cross-tenant and role
  denials, and issued-token access cut on deactivate. Run its tests with
  `node --test supabase/functions/admin-accounts/core.test.mjs`.
- **Not yet exercised:** managed Supabase hosting, storage, realtime, and the Android app
  reading panel-written data.

## Working on this project

- Add a screen: page in `src/pages/`, route in `src/App.tsx`, nav entry in `src/modules.ts`.
  Keep the theme in `theme.css`; don't introduce a component library.
- Keep all backend access in `api.ts`; keep screens presentational.
- Commit logically: UI shell, screens, backend migrations, validation and docs as separate
  changes, not one dump.
- Never commit `.env.local`, real Supabase keys, service-role keys, or real school/student
  data. `mock/fixtures.json` is synthetic — keep it that way.
- Run `npm run lint` (oxlint) and the validation suites before considering backend work
  done.
