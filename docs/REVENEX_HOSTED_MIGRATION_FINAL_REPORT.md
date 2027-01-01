# Revenex — Hosted Migration Final Report (Migrations 45–50)

**Date:** 2 January 2027 IST  
**Target Supabase project:** `nhaxnuaxyqkgnlkwpqkw` (`revenex-erp-demo`, Free Plan — no scheduled backups)  
**Status:** **STOPPED BEFORE PRODUCTION WRITES (safety gate triggered)**

---

## 1. Why Production Writes Were Stopped

Per the safety rule (*"Stop before production writes if the backup cannot be verified"*):
- Checked `%LOCALAPPDATA%\Revenex\secrets\` (`admin-reset.env`, `provider-integrations.env`, `provider-integrations.env.template`, `razorpay-test.env`) and process environment variables.
- **No hosted database credentials are configured on this machine:**
  - `SUPABASE_DB_URL` / `DATABASE_URL` / `POSTGRES_URL`: **NOT SET**
  - `SUPABASE_ACCESS_TOKEN`: **NOT SET**
  - Hosted `SUPABASE_SERVICE_ROLE_KEY`: **NOT SET**
- Host-level `pg_dump`, `pg_restore`, `psql`, and `supabase` CLIs are **not installed** directly on Windows or WSL Ubuntu (PostgreSQL client tools are available inside Docker container `supabase_db_revenex-acceptance-local`).
- Therefore **no hosted backup could be taken, and zero SQL writes were executed against `nhaxnuaxyqkgnlkwpqkw`**.

---

## 2. Discrepancies Found & Corrected in Deployment Package

Audited [HOSTED_MIGRATION_45_50_DEPLOYMENT_PACKAGE.md](HOSTED_MIGRATION_45_50_DEPLOYMENT_PACKAGE.md) directly against the 6 actual SQL files:

1. **Migration 46 table name corrected:**
   - Was: `public.payment_orders`
   - Actual SQL (`202612290046_linked_child_payment_order_reads.sql:6-7`): **`public.razorpay_orders`**
   - Corrected both the prior-definition capture query and the `ALTER POLICY` rollback command.
2. **Migration 47 dependency table name corrected:**
   - Was: `public.inventory_items`
   - Actual SQL (`202701010047_library_loans_and_inventory_assignments.sql`): **`public.inventory`** (plus `public.library_books` and `public.students`).
3. **All other function signatures, triggers, and policy names matched 100%:**
   - `45`: `public.school_onboarding_requests`, `submit_school_onboarding`, `review_school_onboarding`, `activate_school_onboarding`
   - `47`: `public.library_loans`, `public.inventory_assignments`, `issue_library_book`, `return_library_book`, `assign_inventory_asset`, `return_inventory_asset`
   - `48`: `public.save_expense(text, jsonb, text)`
   - `49`: `public.configure_result_publication_scope(...)`
   - `50`: `timetable_admin_insert`, `timetable_admin_update`, `timetable_admin_delete`, `erp_private.check_slot_conflict()`, trigger `timetable_conflict` on `public.timetables`

---

## 3. Preserved Baseline & Unchanged Systems
- Password recovery template (`{{ .SiteURL }}/auth/account#token_hash={{ .TokenHash }}&amp;type=recovery`), MFA settings, Razorpay, and Resend integrations: **untouched**.
- Production database `nhaxnuaxyqkgnlkwpqkw`: **0 writes executed**.
- Existing GitHub branches (`99b7f32` ERP, `2d47dd7` Android): **intact**.

---

## 4. Exact Action Needed to Proceed Safely

1. Put the hosted project's direct PostgreSQL connection string in a new ignored file outside Git:
   - `%LOCALAPPDATA%\Revenex\secrets\hosted-db.env` with `SUPABASE_DB_URL=postgresql://...`
2. Once provided, I will:
   - Take a verified manual backup of **roles, schema, and data** using `pg_dump` inside Docker (`revenex-hosted-pre45-50-<timestamp>.dump` stored outside both repos).
   - Verify readability via `pg_restore --list` and rehearse restore + migrations `45`–`50` against a disposable database.
   - Capture the existing hosted `payment_orders_read` (`public.razorpay_orders`) and `save_expense` definitions for exact rollback.
   - Apply only the missing migrations (`45` → `50`) in order and re-verify with `validation/revenex_sync_check.sql`.
