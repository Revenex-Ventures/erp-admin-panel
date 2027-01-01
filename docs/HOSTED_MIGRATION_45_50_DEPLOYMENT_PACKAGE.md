# Hosted Supabase Migration Deployment Package (Migrations 45–50)

**Target project:** `nhaxnuaxyqkgnlkwpqkw` (`revenex-erp-demo`)  
**Status:** **PREPARED — DO NOT APPLY TO PRODUCTION WITHOUT EXPLICIT OWNER APPROVAL & VERIFIED BACKUP.**

---

## 1. Confirmed Hosted Discrepancies (Read-Only Inspection)

| Migration | File | Confirmed Hosted State |
| --- | --- | --- |
| **45** | `supabase/migrations/202612150045_school_onboarding.sql` | `school_onboarding_requests` table and onboarding RPCs (`submit_school_onboarding`, `review_school_onboarding`, `activate_school_onboarding`) **MISSING** |
| **46** | `supabase/migrations/202612290046_linked_child_payment_order_reads.sql` | `payment_orders_read` still holds the older policy; linked-child `own_student` clause **ABSENT** |
| **47** | `supabase/migrations/202701010047_library_loans_and_inventory_assignments.sql` | `library_loans` & `inventory_assignments` tables and 4 RPCs (`issue_library_book`, `return_library_book`, `assign_inventory_asset`, `return_inventory_asset`) **MISSING** |
| **48** | `supabase/migrations/202701010048_expense_ist_date.sql` | `public.save_expense` still uses `d::date > current_date` (UTC instead of `Asia/Kolkata`) |
| **49** | `supabase/migrations/202701010049_result_publication_config.sql` | `public.configure_result_publication_scope` RPC **MISSING** |
| **50** | `supabase/migrations/202701010050_admin_timetable.sql` | 3 restrictive `ADMIN`-only timetable policies and `timetable_conflict` trigger **MISSING** |

---

## 2. Pre-Flight Backup (MANDATORY Before Any Write)

1. In Supabase Dashboard → **Database → Backups**, trigger/confirm a fresh snapshot before applying any SQL.
2. Capture a schema-only backup locally (outside Git) and verify readability:
   ```bash
   pg_dump --schema-only --format=custom --file="revenex-hosted-pre45-50.dump" "<HOSTED_DB_URL>"
   pg_restore --list "revenex-hosted-pre45-50.dump" | wc -l
   ```
3. Run the read-only baseline inventory and save output privately:
   ```bash
   psql "<HOSTED_DB_URL>" -f validation/revenex_sync_check.sql > pre-45-50-inventory.txt
   ```
4. Capture the current hosted definitions of the two **modified** objects before replacing them (for exact rollback):
   ```sql
   SELECT pg_get_expr(polqual, polrelid) AS payment_orders_read_expr
   FROM pg_policy
   WHERE polname = 'payment_orders_read' AND polrelid = 'public.razorpay_orders'::regclass;

   SELECT pg_get_functiondef('public.save_expense(text,jsonb,text)'::regprocedure) AS prior_save_expense_def;
   ```

---

## 3. Dependency Validation & Exact Apply Order

All 6 migrations are forward-only, preserve all existing school/student/fee/marks rows, and were rehearsed in order on a disposable PostgreSQL database built through migration 44:

1. `202612150045_school_onboarding.sql` — depends on `auth.users`, `public.schools`, `public.academic_sessions`, `public.profiles`, `public.provision_school(...)`, `public.audit_logs`.
2. `202612290046_linked_child_payment_order_reads.sql` — alters `payment_orders_read` on **`public.razorpay_orders`**; depends on `public.fee_records`, `erp_private.context_ok(...)`, `erp_private.staff()`, `erp_private.has_role(...)`, `erp_private.own_student(...)`.
3. `202701010047_library_loans_and_inventory_assignments.sql` — depends on **`public.library_books`**, **`public.inventory`**, `public.students`, `erp_private.staff()`, `erp_private.has_role(...)`, `erp_private.admissions_actor()`, `erp_private.revise(...)`.
4. `202701010048_expense_ist_date.sql` — replaces `public.save_expense(text,jsonb,text)` body only (adds `Asia/Kolkata` date check).
5. `202701010049_result_publication_config.sql` — depends on `public.sections`, `public.classes`, `public.subjects`, `public.exams`, `public.result_publication_scopes`, `erp_private.admissions_actor()`.
6. `202701010050_admin_timetable.sql` — depends on `public.timetables`, `erp_private.has_role(...)` (`ADMIN` role enum value).

> **Note:** Check for any existing conflicting rows in `public.timetables` before enabling the `timetable_conflict` trigger (it fires on `INSERT`/`UPDATE` only, so existing rows are untouched until edited, but cleaning overlaps prevents surprises).

---

## 4. Data-Preserving Rollback SQL (Per Migration)

- **Rollback 50:**
  ```sql
  DROP TRIGGER IF EXISTS timetable_conflict ON public.timetables;
  DROP FUNCTION IF EXISTS erp_private.check_slot_conflict();
  DROP POLICY IF EXISTS timetable_admin_insert ON public.timetables;
  DROP POLICY IF EXISTS timetable_admin_update ON public.timetables;
  DROP POLICY IF EXISTS timetable_admin_delete ON public.timetables;
  ```
- **Rollback 49:**
  ```sql
  DROP FUNCTION IF EXISTS public.configure_result_publication_scope(text, text, text, jsonb, text);
  -- Preserves all existing public.result_publication_scopes and public.exams rows.
  ```
- **Rollback 48:** Re-apply the captured `prior_save_expense_def` from Section 2.
- **Rollback 47:**
  ```sql
  DROP FUNCTION IF EXISTS public.return_inventory_asset(uuid, text);
  DROP FUNCTION IF EXISTS public.assign_inventory_asset(text, text, text, text, integer, text);
  DROP FUNCTION IF EXISTS public.return_library_book(uuid, text);
  DROP FUNCTION IF EXISTS public.issue_library_book(text, text, text, date, text);
  -- Only drop tables after exporting any real loan/assignment history:
  -- DROP TABLE IF EXISTS public.inventory_assignments;
  -- DROP TABLE IF EXISTS public.library_loans;
  ```
- **Rollback 46:** Restore the captured `payment_orders_read_expr` from Section 2 using `ALTER POLICY payment_orders_read ON public.razorpay_orders USING (<prior_expr>);`.
- **Rollback 45:**
  ```sql
  DROP FUNCTION IF EXISTS public.activate_school_onboarding(uuid, uuid, integer);
  DROP FUNCTION IF EXISTS public.review_school_onboarding(uuid, uuid, text, text, integer);
  DROP FUNCTION IF EXISTS public.submit_school_onboarding(text, text, text, text, text, text);
  -- Only drop table if no pending/approved requests need retention:
  -- DROP TABLE IF EXISTS public.school_onboarding_requests;
  ```

---

## 5. Post-Migration Verification SQL

Re-run `validation/revenex_sync_check.sql` on `nhaxnuaxyqkgnlkwpqkw` and compare against local verified fingerprints:
- `payment_orders_read` predicate contains `context_ok` and `own_student` (local fingerprint: `5b3adca83c99c41512006cc78687aa43`).
- `save_expense(text,jsonb,text)` contains `Asia/Kolkata` and no `current_date` (local fingerprint: `b774ad44411280d55707a81bbdc0aa35`).
- All 16 listed relations have `RLS = t`.
- Confirm all 3 new RPCs from 45, 4 RPCs from 47, 1 RPC from 49, and 3 policies + 1 trigger from 50 exist.
