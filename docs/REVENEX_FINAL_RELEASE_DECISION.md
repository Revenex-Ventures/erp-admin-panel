# Revenex — Final Release Decision

**Date:** 1 January 2027 IST (`22:15 IST`)  
**Branch (both repositories):** `codex/end-to-end-recovery`  
**Local HEADs:**
- **ERP (`D:\VS Code\erp-admin-panel`):** commit adding this report (preceded by `d581902`, `41ba6c5`, `5673c2e`, `04fa3bf`)
- **Android (`D:\VS Code\REVENEX-Android-App`):** `414d71f` (preceded by `010a44b`, `d3f4492`, `0df674c`)
**Safety:** Zero pushes, zero merges into `main`, zero production deploys, zero hosted DB writes performed in this cycle.

---

## 1. Confirmed Hosted Discrepancies & Deployment Package

Independent read-only inspection of **`nhaxnuaxyqkgnlkwpqkw` (`revenex-erp-demo`)** confirmed migrations **45, 46, 47, 48, 49, and 50** are all absent on hosted production:
- **Migration 45 (`school_onboarding`):** `school_onboarding_requests` table & 3 RPCs missing
- **Migration 46 (`linked_child_payment_order_reads`):** `payment_orders_read` lacks `own_student` clause
- **Migration 47 (`library_loans_and_inventory_assignments`):** 2 tables & 4 RPCs missing
- **Migration 48 (`expense_ist_date`):** `save_expense` still uses `d::date > current_date` (UTC)
- **Migration 49 (`result_publication_config`):** `configure_result_publication_scope` RPC missing
- **Migration 50 (`admin_timetable`):** 3 restrictive `ADMIN` timetable policies & `timetable_conflict` trigger missing

**Full deployment package created:** [HOSTED_MIGRATION_45_50_DEPLOYMENT_PACKAGE.md](HOSTED_MIGRATION_45_50_DEPLOYMENT_PACKAGE.md) — includes pre-flight backup commands, dependency order (`45`→`50`), captured prior-definition queries, data-preserving rollback SQL per migration, and post-migration verification SQL (`validation/revenex_sync_check.sql`).

---

## 2. Fresh Verification Performed This Cycle

| Check | Status | Evidence |
| --- | --- | --- |
| Migration 45–50 deployment & rollback package | **PASS (prepared)** | `docs/HOSTED_MIGRATION_45_50_DEPLOYMENT_PACKAGE.md` |
| Scholarship E2E (`₹5,000 − ₹1,000 = ₹4,000`) | **PASS (isolated DB)** | `.local/test-scholarship-e2e.mjs`: procedure enabled, Student denied (`42501`), over-fee award rejected (`Award cannot reduce billed fees below payments`), Admin request → Principal approve → Award → `totalFee=400000, discountScholarship=100000, paidAmount=0, transactions=0` (zero fake payment), retry verified **idempotent** (`202612140044_manual_scholarship_awards.sql:97`). Disposable rows cleaned up. |
| School onboarding validation | **PASS (isolated DB)** | `node validation/school_onboarding.test.mjs` exit 0 |
| Live Vercel production probe (`erp-admin-panel-tawny.vercel.app`) | **FAIL (stale `322f9a1`)** | `/` = `HTTP 200`; `/login`, `/reports`, `/exams` = **`HTTP 404`** (preview `aoonugzzo...` behind deployment protection) |
| Signed Android release artifacts check | **PASS (verified)** | `app-release.apk` (`20,821,926B`, SHA-256 `8C5441C9DBE52D5956BDBA7FC220B57FC24ED510B571BFFD98F8157719EED7D9`) & `app-release.aab` (`20,198,776B`, SHA-256 `032A31517F080C0C30EE9F1B001B0059A93E698FA8ED9B8A538AFCBBBB94B7D5`), signed with `revenex-upload-key.jks` (`78c45345...5f6b`), `check_apk_boundary.py` **PASS**, `check_secrets.py` **PASS**. *(Note: rebuild of `assembleRelease bundleRelease` on `414d71f` hit a Gradle cache lock from prior daemon PID `2708`, now cleanly stopped via `gradlew --stop`; existing signed `07:53` build predates `414d71f` `NetworkCallback`, while `app-review.apk` built `21:37` SHA-256 `80A1F23FF45E30E243B5EDB8F134AD786BCF7D1DED18E762AA3E3B2F69E6EDE4` includes `414d71f`.)* |

---

## 3. Prior Verified Baseline (Preserved, Not Re-Run)
- **ERP:** `oxlint` 0 errors / 16 warnings (207 files), `tsc -b` 0 errors, `vite build` 141 modules, `vercel_routes.test.mjs` 2/2, **Vitest 21/21 files / 101/101 tests**, all 3 Reports CSV downloads matching PostgreSQL, 2-browser Principal→Parent notice reload/edit (5/5), Migration 50 Admin-only timetable SQL + Chromium UI, `homework_sync`, `communication`, `payment_receipt_parent`, and local `admin@revenex.test` Auth Admin API reset verified.
- **Android:** Physical `f34bbd1222` (`0df674c`) **7/7 core checks PASS** (`0` crashes); `d3f4492` fixed `shortSchoolTimestamp` (`OffsetDateTime.parse`); `414d71f` added `ConnectivityManager.NetworkCallback` (`compileReviewKotlin` PASS).
- **Owner-managed / Excluded:** Razorpay Test Mode & Resend email (owner-managed); Firebase push, QR attendance, and Transport improvements (excluded).

---

## 4. Final Release Decisions

| Gate | Verdict | Exact Reason |
| --- | --- | --- |
| **GitHub Push Ready (`codex/end-to-end-recovery`)** | **YES** | Both repos clean, secret-scanned, intentionally public; awaiting owner push approval |
| **Database Migration Ready (`45`–`50`)** | **YES (with backup & approval)** | Full package + rollback SQL ready; must take hosted backup before applying to `nhaxnuaxyqkgnlkwpqkw` |
| **Production Deployment Ready** | **NO** | Hosted migrations `45`–`50` not yet applied; Vercel production still serves stale `322f9a1` (404 on `/login`, `/reports`, `/exams`); optional `414d71f` rebuild of `app-release.apk/.aab` pending clean Gradle run |
| **Client Delivery Ready** | **NO** | Pending hosted migration apply, Vercel production deploy, and final physical verification of `app-review.apk` (`414d71f`) + PDF viewer content inspection |

## 5. Exact Remaining Owner Approvals
1. **Approve GitHub push** of `codex/end-to-end-recovery` (ERP HEAD + Android `414d71f`).
2. **Approve hosted Supabase backup & migration apply** (`45`→`50`) on `nhaxnuaxyqkgnlkwpqkw` per `docs/HOSTED_MIGRATION_45_50_DEPLOYMENT_PACKAGE.md`.
3. **Approve Vercel production redeploy** of `https://erp-admin-panel-tawny.vercel.app/` from latest ERP HEAD (fixes `/login`, `/reports`, `/exams` 404s).
4. **Optional:** Re-run `assembleRelease bundleRelease` after daemon stop to include `414d71f` `NetworkCallback` inside the signed `app-release.apk` & `app-release.aab`.
