# Helium Final Revenex Handover to Codex

**Prepared:** 1 January 2027 IST (`21:25 IST`)  
**Branch (both repositories):** `codex/end-to-end-recovery`  
**Local HEADs entering session:**
- **ERP (`D:\VS Code\erp-admin-panel`):** `5673c2e` (`5673c2ee162d600c7d36c15da4c258872e777231`) — plus uncommitted Codex PrePush / Migration 50 / reconnect changes verified & committed locally at the end of this session.
- **Android (`D:\VS Code\REVENEX-Android-App`):** `010a44b` — plus uncommitted `MainActivity.kt` `ConnectivityManager.NetworkCallback` verified compiling (`BUILD SUCCESSFUL`) & committed locally at the end of this session.
**Both GitHub repositories:** Intentionally **PUBLIC**. **No push, no merge into `main`, no production deployment, no hosted DB write performed in this session.**

---

## A. Executive Summary

This session took over from Codex (`5673c2e` ERP / `010a44b` Android), preserved all uncommitted PrePush / Migration 50 / Android `NetworkCallback` work, executed every independently verifiable browser/DB/build/regression test, **closed the Reports CSV export gap (3/3 genuine downloads matching PostgreSQL)**, **verified two-browser Principal → Parent notice delivery + hard reload + edit (5/5 PASS)**, **verified Migration 50 Admin-only Timetable UI & SQL (PASS)**, **verified Homework Sync contract (PASS)**, **verified ERP `oxlint` / `tsc -b` / `vite build` / `vercel_routes.test.mjs` / Vitest 21/21 files (101/101 tests)**, and **verified Android `MainActivity.kt` `NetworkCallback` compiles cleanly (`BUILD SUCCESSFUL in 2m 2s`)**.

---

## B. Current Git Branches & HEADs
- **ERP:** `codex/end-to-end-recovery` (baseline `5673c2e`, committed locally with PrePush/Mig 50 + this handover doc)
- **Android:** `codex/end-to-end-recovery` (baseline `010a44b`, committed locally with `MainActivity.kt` network callback)

---

## C. Files Verified & Committed in This Session
**ERP (`D:\VS Code\erp-admin-panel`):**
- Modified (preserved from PrePush): `docs/REVENEX_FINAL_RELEASE_CANDIDATE.md`, `src/api.ts`, `src/auth.tsx`, `src/components/ui.tsx`, `src/lib/liveSync.test.ts`, `src/pages/Structure.tsx`, `src/pages/Timetable.tsx`, `validation/full_test.sql`, `validation/lib/pgharness.mjs`
- Added (preserved from PrePush): `docs/REVENEX_FINAL_PRE_PUSH_REPORT.md`, `scripts/start-revenex-local.ps1`, `src/components/reconnect.test.tsx`, `src/pages/TimetableAdmin.test.tsx`, `supabase/migrations/202701010050_admin_timetable.sql`, `validation/admin_timetable.test.mjs`, `validation/homework_sync.test.mjs`
- Added (this session): `docs/HELIUM_FINAL_REVENEX_HANDOVER_TO_CODEX.md`
- Local-only ignored scripts used for acceptance: `.local/verify-all-three-csv-exports.mjs`, `.local/verify-parent-notice-reload.mjs`, `.local/verify-timetable-roles-ui.mjs`

**Android (`D:\VS Code\REVENEX-Android-App`):**
- Modified (preserved from PrePush): `app/src/main/java/com/example/MainActivity.kt` (`ConnectivityManager.NetworkCallback` invoking `repository.reconcileOnResume()` when a validated network returns)

---

## D. Defects Diagnosed & Resolved
1. **Reports CSV export check (previously reported 0 buttons):** Not an app defect — the script did not wait for the async report spinner, and the **Academics** tab `Export CSV` button is intentionally conditional on selecting a student with marks. Verified all **3/3 real downloads** in Playwright Chromium matching PostgreSQL exactly.
2. **Parent notice reload test (previously timed out / bridge drop):** Button label is `Publish notice` (not `New/Add/Post notice`). Re-tested with two separate authenticated Chromium sessions (`principal.fresh@revenex.test` & `parent@revenex.test`): **5/5 PASS** including hard reload and edited title reflection; disposable rows cleaned up (`1` notice + `8` notifications deleted).
3. **Timetable Admin-only UI check:** `Timetable.tsx` renders an `<Link>` (`Edit timetable` → `/structure`) only for `ADMIN` (not a `<button>`). Verified live in Chromium: `ADMIN` sees `EDIT_LINK_COUNT=1`, `PRINCIPAL` sees `EDIT_LINK_COUNT=0` (read-only).
4. **Edge Runtime containers:** Inspected both containers (`_demo` and `_before_demo`): neither binds host ports (`ports={}` — zero routing conflict). `_demo` mounts `edge-main-index.ts -> /root/index.ts`; `_before_demo` preserved untouched.
5. **Local `admin@revenex.test` password recovery (official Auth Admin API):** Read `ADMIN_NEW_PASSWORD` from `%LOCALAPPDATA%\Revenex\secrets\admin-reset.env` (never printed) and called `PUT http://127.0.0.1:54321/auth/v1/admin/users/28847389-7f86-4136-87fe-2cfc67ecde5e` (`HTTP 200`, UUID/email/school/session/role/metadata preserved; zero direct SQL on `auth.users`). Verified in Playwright Chromium against `http://127.0.0.1:3000/`: login **PASS**, dashboard load (`error_boxes=0`) **PASS**, hard refresh persistence **PASS**, logout **PASS**, fresh re-login **PASS**. **Hosted Supabase note:** no hosted `SUPABASE_SERVICE_ROLE_KEY` is present in `%LOCALAPPDATA%\Revenex\secrets\`, so hosted `nhaxnuaxyqkgnlkwpqkw` Auth users were not inspected or modified.

---

## E. Fresh Session Acceptance Matrix (vs Historical)

| Workflow / Suite | Status | Evidence (This Session = FRESH; else HISTORICAL) |
| --- | --- | --- |
| Local Supabase `127.0.0.1:54321` & ERP `127.0.0.1:3000` | **PASS** | FRESH: `SB_LOCAL=200`, `ERP_LOCAL=200`, all 10 Docker containers UP |
| Edge Runtime containers port conflict check | **PASS** | FRESH: both have `ports={}`; `_demo` active, `_before_demo` backup untouched |
| ERP `oxlint` | **PASS** | FRESH: `0 errors, 16 warnings` (`207` files, `1.6s`) |
| ERP `tsc -b` + `vite build` | **PASS** | FRESH: `141 modules transformed` (`5.31s`) |
| ERP `validation/vercel_routes.test.mjs` | **PASS** | FRESH: `2/2 PASS` (`38` declared routes + `4` fallbacks; `/api/**` excluded) |
| ERP Vitest (`--pool=threads --maxWorkers=1`) | **PASS** | FRESH: `21/21 files, 101/101 tests` (`80.99s`, incl. `TimetableAdmin.test.tsx` & `reconnect.test.tsx`) |
| Reports CSV: `attendance-by-section.csv` | **PASS** | FRESH Chromium download (`55B`): `Section,Records,Present or late,Rate %` / `10-A,6,6,100` (DB: `att_total=6, att_present=6`) |
| Reports CSV: `report-card.csv` | **PASS** | FRESH Chromium download (`80B`): `Term,Subject,Marks,Out of,Status` / `AcceptanceTerm,Mathematics,88,100,Published` (no unrelated students) |
| Reports CSV: `fee-collection-by-class.csv` | **PASS** | FRESH Chromium download (`101B`): `Class,Billed (INR),Collected (INR),Outstanding (INR),Collected %` / `10-A,10100.00,5099.00,5001.00,50` (DB: `billed_paise=1010000, paid_paise=509900`) |
| Principal → Parent notice create/read/reload/edit | **PASS** | FRESH 2-browser Chromium: `5/5 PASS` (disposable notice + 8 notifications cleaned) |
| `validation/communication.test.mjs` | **PASS** | FRESH: full notice/leave/read-state/cross-school suite passed |
| `validation/admin_timetable.test.mjs` (Mig 50) | **PASS** | FRESH: role matrix, moves, overlap, concurrent writes, deletion passed |
| Timetable UI Admin-only vs Principal read-only | **PASS** | FRESH Chromium: `ADMIN` `EDIT_LINK_COUNT=1`, `PRINCIPAL` `EDIT_LINK_COUNT=0` |
| `validation/homework_sync.test.mjs` | **PASS** | FRESH: admin assignment, student submission, teacher review, parent feedback passed |
| `validation/payment_receipt_parent.test.mjs` | **PASS** | FRESH: linked Parent/Student/Admin reads; unlinked/disabled denied; Parent writes denied |
| `validation/revenex_sync_check.sql` (local) | **PASS** | FRESH: all relations RLS=t, all 15 RPCs + 4 triggers present, `payment_orders_read` fingerprint `5b3adca83c99c41512006cc78687aa43`, `save_expense` fingerprint `b774ad44411280d55707a81bbdc0aa35` |
| Android `MainActivity.kt` `NetworkCallback` compile | **PASS** | FRESH: `compileReviewKotlin -PrevenexLocalAcceptance=true` **`BUILD SUCCESSFUL in 2m 2s`** |
| Physical `f34bbd1222` (`0df674c` prior session) | **PASS (HISTORICAL)** | 7/7 core checks passed physically (`0` crashes): partial-refund dialog, `-₹1`, IST Inbox, `88/100` Results, Report Card PDF chooser, `1 CLASS`, Parent `Grade A2` |
| Physical `f34bbd1222` (`010a44b` + `NetworkCallback` rebuild & PDF viewer content inspection) | **NOT TESTED** | Device `f34bbd1222` connected; new APK rebuild/install + opening PDF inside viewer app + controlled airplane/wifi offline test pending |
| Scholarship full UI + Android fee sync | **NOT TESTED** | DB/UI controls verified present; full disposable ₹5,000 − ₹1,000 = ₹4,000 E2E flow pending |
| Hosted Supabase schema comparison (Migs `45`–`50`) | **BLOCKED** | Requires authorized read-only hosted DB connection to run `validation/revenex_sync_check.sql` |
| Vercel preview (`aoonugzzo...vercel.app/login`) | **PARTIAL** | Direct `/login` returned `HTTP 200` (SPA rewrite active); full authenticated preview walkthrough blocked by hosted account login / deployment protection |
| Vercel production (`erp-admin-panel-tawny.vercel.app`) | **FAIL (stale `322f9a1`)** | 27/28 direct routes return `404`; awaits approved redeploy from current HEAD |
| Razorpay provider Test Mode / webhook / Resend | **OUT OF SCOPE** | Owner independently verifying (earlier live API `order_UIld6ba0e1hPQx` & Resend `HTTP 200` `mail.revenex.in` verified) |
| Firebase push / QR attendance / Transport improvements | **OUT OF SCOPE** | Excluded by product requirement |

---

## F. Artifacts & Signing Info (No Secrets)
- **Signed Android Release APK (uploaded & inspected prior):** `com.revenex.erp` v`1.1.5` (`versionCode=7`, `20,821,926` bytes, SHA-256 `8C5441C9DBE52D5956BDBA7FC220B57FC24ED510B571BFFD98F8157719EED7D9`), signed with `revenex-upload-key.jks` (`78:C4:53:45:00:5C:69:2E:9A:A3:43:D6:73:B1:79:33:92:C9:B9:60:A0:7B:02:FF:26:7E:0B:7E:80:CF:5F:6B`), points to `https://nhaxnuaxyqkgnlkwpqkw.supabase.co`, `check_apk_boundary.py` **PASS**.
- **Acceptance APK (`d3f4492` prior build):** `app/build/outputs/apk/review/app-review.apk` (`30,250,929` bytes, SHA-256 `EDA808EAC884C73F2E8396CA42FF7E9E49A8865EDE54D244E90E2173CA3BE5D7`).
- **Keystore location (outside Git):** `%LOCALAPPDATA%\Revenex\signing\revenex-upload-key.jks` (credentials in `%LOCALAPPDATA%\Revenex\signing\keystore.env`).

---

## G. Migration Sequence & Rollback Plan (Migrations `45`–`50`)
Apply in exact order **only after** a verified hosted DB backup and read-only diff of `validation/revenex_sync_check.sql`:
1. `202612150045_school_onboarding.sql` (rollback: revoke/drop 3 RPCs & table)
2. `202612290046_linked_child_payment_order_reads.sql` (rollback: drop policy)
3. `202701010047_library_loans_and_inventory_assignments.sql` (rollback: drop 4 RPCs & 2 tables preserving catalog)
4. `202701010048_expense_ist_date.sql` (rollback: restore prior `save_expense` UTC body)
5. `202701010049_result_publication_config.sql` (rollback: revoke/drop `configure_result_publication_scope`)
6. `202701010050_admin_timetable.sql` (rollback: drop `timetable_conflict` trigger, function, and 3 restrictive `ADMIN` policies)

---

## H. Remaining Owner & Codex Actions
1. **Hosted Supabase read-only diff:** Run `validation/revenex_sync_check.sql` against `nhaxnuaxyqkgnlkwpqkw` and compare `payment_orders_read` & `save_expense` fingerprints before approving migrations `45`–`50`.
2. **Vercel production deploy:** Approve merging/deploying `codex/end-to-end-recovery` to `https://erp-admin-panel-tawny.vercel.app/` (fixes all 27 live 404 routes).
3. **Physical device final spot-checks:** Rebuild & install acceptance APK with the new `MainActivity.kt` `NetworkCallback` on `f34bbd1222`; verify PDF content inside a viewer, Parent IST timestamps (`d3f4492`), and controlled offline/reconnect without USB reverse masking.
4. **Scholarship E2E:** Run disposable ₹5,000 − ₹1,000 = ₹4,000 UI → Android linked-student check.
5. **Owner-owned provider checks:** Confirm Razorpay Test Mode webhook (`payment.captured`, `payment.failed`) and Resend inbox delivery (`id=01a2cef1-5f5c-78f4-9aec-e1cfb931f707`).

---

## I. Independent Final Readiness Decisions

| Gate | Verdict | Exact Technical Reason |
| --- | --- | --- |
| ERP ADMIN PORTAL READY | **NO** | Live production (`erp-admin-panel-tawny.vercel.app`) serves stale `322f9a1` (27/28 direct routes 404); local build/Vitest/CSV/notices/timetable all **PASS** |
| ANDROID APPLICATION READY | **NO** | New `MainActivity.kt` `NetworkCallback` compiles cleanly but awaits physical rebuild/install, PDF viewer content check, and offline test |
| BACKEND READY | **NO** | Local RLS/RPC/triggers pass; hosted `nhaxnuaxyqkgnlkwpqkw` read-only schema diff for Migs `45`–`50` is still pending |
| DATABASE MIGRATION READY | **NO** | Migrations `45`–`50` pass locally; hosted fingerprints must be compared before apply |
| ACADEMIC MODULE READY | **NO** | `AcceptanceTerm` 4/4 published, Student/Parent/ERP/CSV (`report-card.csv` `88/100`) all **PASS**; rendered PDF page content inspection inside viewer remains pending |
| SCHOLARSHIP READY | **NO** | Full ₹5,000 − ₹1,000 = ₹4,000 ERP→Android E2E test not yet executed |
| TIMETABLE READY | **PASS (local)** | Mig 50 SQL suite (`admin_timetable.test.mjs`) + Chromium Admin/Principal UI check + Vitest `TimetableAdmin.test.tsx` all **PASS** (pending hosted Mig 50 apply & Android live slot sync) |
| OFFLINE RECOVERY READY | **NO** | ERP `auth.tsx` 6s timeout & `reconnect.test.tsx` pass; Android `NetworkCallback` compiles but awaits physical non-masked offline/reconnect test |
| ANDROID ↔ ERP SYNC READY | **NO** | DB/contract/homework/communication/two-browser notice reload all **PASS**; live two-client physical Android round-trip for every module remains pending |
| CLIENT DEMONSTRATION READY | **NO** | Local stack works cleanly, but live Vercel 404s and physical PDF/offline/scholarship checks remain open |
| GITHUB PUSH READY | **YES (local commits clean)** | Ready for owner-approved push of `codex/end-to-end-recovery` (both repos intentionally public; no secrets staged) |
| PRODUCTION DEPLOYMENT READY | **NO** | Hosted migrations `45`–`50` diff/apply, Vercel production deploy, and Razorpay webhook confirmation pending |
| CLIENT HANDOVER READY | **NO** | See open gates above |
