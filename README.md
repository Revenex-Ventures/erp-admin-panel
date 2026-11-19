# Revenex ERP - School Admin Panel

A web admin panel for school management that sits on the same Supabase backend as the
Revenex Android school app. It covers management work: admissions, faculty records, login
accounts, class setup, fee structures, counter billing, expenses, next-year fee drafts,
notices, leave approvals, PTA records, school settings, daily attendance marking, library,
inventory, calendar events and oversight reports. Homework and marks entry stay teacher-side
in the Android app.

Attendance marked in the panel writes the same row shape the Android app writes (same id
convention, `session_slot` and payload), so a roll call saved in either place appears in both,
and re-saving the same class and date corrects the record instead of duplicating it.

Sign in with the school's ERP administrator account (Admin or Principal role). Accountant
accounts are not accepted: the backend gives them fee/payment reads only, so the panel would
render mostly empty for them.

## Run locally (mock backend, sample data)

    npm install
    npm run mock      # in one terminal: in-memory mock on http://localhost:9999
    npm run dev       # in another: the panel, sign in with any email + any password

The mock holds synthetic demo data only and enforces no security rules; it exists so the
screens can be exercised without a backend. `.env.local` should point at
`http://localhost:9999` with any publishable key string for this mode.

## Run against a real Supabase project

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in your Supabase URL and **publishable** key
   (Project Settings -> API). Never put the service-role key in this app.
3. `npm run dev`, or `npm run build` + `npm run preview` for the production bundle.

## Backend changes required

The panel needs additions on the Supabase project (review before applying - they change
permissions on the live backend):

1. **Migrations** `supabase/migrations/202611180009_*.sql` through `202611190017_*.sql`,
   applied in filename order after the app's own migrations. They add staff management
   policies on the existing tables, counter-payment recording, next-year fee drafts,
   expenses, fee-record integrity guards, school settings, PTA records, delete-aware audit,
   and account-management support. Highlights:
   - `erp_private.protect_fee_payments()`: fee edits from this panel can never change
     `paidAmount` or `transactions` - the payment server remains the only source of
     payment truth.
   - Counter payments: cash credits immediately; cheques stay pending until cleared.
   - Next Year Fees: copies a session's fee structure into editable drafts. Discounts
     never carry over automatically; each is re-applied deliberately. **Publishing is
     intentionally disabled in the UI until it is approved.**
   - 0017 hardens every tenant/role helper so a deactivated profile has no data access
     at all, even with an already-issued token.
2. **Edge function** `supabase/functions/admin-accounts/`
   - Server-side account creation (staff/parent logins with a temporary password),
     password reset and deactivation. Only Principal/Admin of the same school can call
     it; self-changes and deactivating the school's last active administrator are
     refused; every action is audited and rate-limited.
   - Deploy with: `supabase functions deploy admin-accounts`
   - The web app only needs the URL and publishable key; the function uses the project's
     built-in service role secret, which never reaches the browser.
   - `core.mjs` is the whole handler, portable for testing; `index.ts` is the thin Deno
     host. Run its tests with `node --test supabase/functions/admin-accounts/core.test.mjs`.

Apply migrations with your normal process (e.g. `supabase db push` or the SQL editor), as
the project operator.

## Validation (what "verified" means here)

- `validation/` runs every migration on a disposable local PostgreSQL and executes a
  83-check suite over real RLS policies: tenant isolation, counter-payment lifecycle,
  integrity guards, settings, PTA, delete audit, deactivation cut-off, the attendance
  roll-call path (staff mark/correct allowed; parent, unassigned teacher, spoofed marker
  and cross-tenant reads denied), and the library/inventory/events add-edit path (staff
  allowed; parents denied; delete not granted, so the panel never offers it). See
  `validation/README.md`.
- The admin-accounts handler was additionally executed against a self-hosted local
  GoTrue + PostgREST stack (real JWTs, synthetic data): create/reset/deactivate,
  cross-tenant and role denials, and issued-token access cut on deactivate.
- Not yet exercised: managed Supabase hosting, storage, realtime, and the Android app
  reading panel-written data. Nothing here has been pushed or deployed.
