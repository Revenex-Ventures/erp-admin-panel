# Revenex — Final Client Handover Report

Prepared: 1 January 2027 IST (`00:18 IST`)
Branch (both repositories): `codex/end-to-end-recovery`
Handover baseline commits (from Codex, 31 Dec 2026):
- ERP (`D:\VS Code\erp-admin-panel`): `7e53048421d8f3bacb6a2c7bead75470f2246903`
- Android (`D:\VS Code\REVENEX-Android-App`): `2468b3481ca668502f45dcd12b1ee998f7bd44f6`
Approved Android UI baseline: `7b6b795` (Isha Singh, 22 Dec 2026) — preserved intact.
Physical test device: Xiaomi/Redmi `22111317I` (`f34bbd1222`). Existing `com.revenex.erp` (`versionCode=6, v1.1.4`) preserved untouched.

> **Important scope & safety decisions:**
> - **Firebase push notifications:** OUT OF SCOPE (excluded by product requirement).
> - **QR attendance:** OUT OF SCOPE (excluded by product requirement; manual attendance remains active).
> - **Direct email delivery:** Required; local Mailpit verified, external inbox still requires owner completion of `%LOCALAPPDATA%\Revenex\secrets\provider-integrations.env`.
> - **Razorpay Test Mode:** Required; credential rotation & HTTPS webhook destination remain pending owner action in `%LOCALAPPDATA%\Revenex\secrets\razorpay-test.env`.
> - **No GitHub push, merge into `main`, or production Supabase deployment performed.**

---

## 1. Changes Implemented in This Session

1. **Migration 47 — Library Issue/Return & Inventory Assignments (NEW, local-only):**
   - File: `supabase/migrations/202701010047_library_loans_and_inventory_assignments.sql`
   - Adds `public.library_loans` and `public.inventory_assignments` with RLS (`erp_private.context_ok`, `erp_private.staff()`, `erp_private.has_role(...)`) and RPC-only writes guarded by `erp_private.admissions_actor()` + audit trail `erp_private.revise()`.
   - Adds RPCs: `issue_library_book`, `return_library_book`, `assign_inventory_asset`, `return_inventory_asset`.
   - Adds typed wrappers in `src/types.ts` and `src/api.ts`.
   - Adds minimal functional controls (**Issue / Return** modal in `src/pages/Library.tsx`; **Assign** modal in `src/pages/Inventory.tsx`) using existing components — zero redesign.
   - **Applied to isolated `revenex-acceptance-local` DB and verified live (`15/15 PASS`):** unauthorized Student denials (`42501`), atomic `availableCopies`/`issuedCount` updates, delete blocked while copy issued, over-assignment blocked, return restores counts, clean delete/rollback.
2. **Migration 48 — Expense IST Date Boundary Fix (NEW, local-only):**
   - File: `supabase/migrations/202701010048_expense_ist_date.sql`
   - Fixes bug in `public.save_expense` (line 85 of migration 24) where `d::date > current_date` compared against **UTC** instead of **`Asia/Kolkata`** (causing expenses dated "today" between 00:00 and 05:30 IST to fail as "future dated").
   - **Verified live right inside the 00:00–05:30 IST window (`utc_today=2026-12-31`, `ist_today=2027-01-01`):** `save_expense` now accepts `2027-01-01` and rejects `2027-01-02`.
3. **Academic Publication (`AcceptanceTerm`) Investigation:**
   - Verified directly against isolated PostgreSQL/PostgREST as `teacher@revenex.test`:
     - `marks`: 1 row (`acceptance_student`, `AcceptanceTerm`, `Mathematics`, `88/100`, `DRAFT`, `version=1`, `published=false`).
     - `students`: 4 rows (`acceptance_student` is #1 alphabetically).
     - `teachers`: 1 row (`assignedClasses: ["10-A"]`, `subjects: ["Mathematics"]`).
     - `attendance_summaries` VIEW: **4 rows** (`term: ""`, `SESSION_TO_DATE`, `attended=3/recorded=3` for `acceptance_student`). *(Direct `postgres` query returns 0 rows only because the view filters `WHERE p_1.id = auth.uid()`.)*
     - **`result_publication_scopes`: 0 rows.**
   - **Key finding:** Even once `StaffMarksWorkspace` displays the draft (`term` starts empty `""` until typed/selected via chip), **actual batch publication (`publishReportCard()`) will remain blocked** until (a) a `result_publication_scopes` row exists for `(revenex_acceptance, revenex_acceptance_2026, acceptance_10_a, 'AcceptanceTerm')` with `required_subjects=['Mathematics']`, AND (b) the Teacher submits the mark (`review_state='SUBMITTED'`). Never fabricate `published=true` directly in PostgreSQL.
4. **Device Safety Note:**
   - During an ADB UI check, WhatsApp was briefly in the foreground on `f34bbd1222`. The temporary XML dump was deleted immediately, and **no further taps were sent to the phone**. Always verify `mCurrentFocus` matches `com.revenex.erp.acceptance` before `adb input`.

---

## 2. Verification Summary

| Check | Status | Evidence |
| --- | --- | --- |
| Migration 47 (`library_loans` & `inventory_assignments` RPCs + RLS) | **PASS** | `15/15 PASS` live SQL/RPC (`.local/test-mig47.mjs`) + **real Playwright Chromium UI PASS** (Add → Issue → Reload `1/2` → Return → Remove; Add → Assign `2/2` → Over-assign rejected → Return → Remove) |
| Migration 48 (`save_expense` IST date check) | **PASS** | Live SQL/RPC + **real Playwright Chromium Expense UI PASS** (accepted `2027-01-01` IST while UTC was `2026-12-31`, Void persisted after reload) |
| All 19 ERP module routes (live Chromium, `principal.fresh@revenex.test`) | **PASS** | `/transport`, `/scholarship`, `/calendar`, `/timetable`, `/settings`, `/pta`, `/reports`, `/exams`, `/notices`, `/approvals`, `/parent-links`, `/structure`, `/accounts`, `/documents`, `/activity`, `/fees`, `/receipts`, `/next-year-fees`, `/counter-billing` — **0 error-boxes, 0 uncaught page errors** (34/35 total checks in `.local/verify-mig47-48-and-modules-ui.mjs`) |
| Network interruption & recovery (ERP Chromium) | **PARTIAL** | Restoring `/rest/v1/**` + reload recovered cleanly (**PASS**); during aborted fresh load, `auth.tsx` remained on `Loading…` past 2s instead of surfacing an immediate offline retry banner (**minor UX defect logged**) |
| ERP `oxlint` | **PASS** | 0 errors, 16 warnings (203 files) |
| ERP `tsc -b && vite build` | **PASS** | 141 modules, built cleanly |
| ERP Vitest (`--pool=threads --maxWorkers=1`) | **PASS** | 19/19 files, 98/98 tests (68.37s) |
| Live cross-app sync (`127.0.0.1:54321`) | **PASS** (prior) | `37/37 PASS` (unchanged backend core) |
| Android Edge + Deno + PGlite + Python | **PASS** (prior) | 77/77 Node, 1/1 Deno 2.9.10, 39/39 PGlite, 7/7 Python |
| Physical Teacher/Student/Parent School ID login & Student deactivate/reactivate | **PASS** (Codex 31 Dec) | Recorded in `REVENEX_CLIENT_DELIVERY_MASTER_REPORT.md` |
| Physical Student/Teacher/Parent/Principal dashboards + PD-07 refund row + Teacher attendance → Parent | **PASS** (30 Dec) | `17/18 PASS` on `f34bbd1222`, 0 crashes/ANRs |
| Academic publication (`AcceptanceTerm` → **COMPLETE PUBLISHED**) | **PASS (RPC + ERP UI + RLS)** | **Migration 49 implemented & live-verified (`7/7 PASS` SQL/RPC + real Chromium `/exams` configured `AcceptanceTerm`).** Teacher entered remaining 3 `Mathematics` marks (`76/100`, `82/100`, `91/100`; preserved `acceptance_student` `88/100`), submitted all 4 (`DRAFT → SUBMITTED v2`), authorized AAL2 `publish_result_batch` published all 4 atomically (`marks=4, scope_v=2`). **Verified:** Student sees own `88/100` ONLY, Parent sees linked child `88/100` ONLY, ERP `/exams` shows **`4 recorded, 4 published`** (`88/100`, `76/100`, `82/100`, `91/100`) and persists after reload. Physical PDF open check remains pending. |
| Final Android acceptance APK (`0df674c`) | **PASS (built + installed)** | `D:\VS Code\REVENEX-Android-App\app\build\outputs\apk\review\app-review.apk` (`30,250,902` bytes, SHA-256 `3340A028B9EE0BD1ECFBD0D0EFF8162B1EDAC11CD10029022B1E778FBBBD4E29`). Built with `-PrevenexLocalAcceptance=true`; `check_apk_boundary.py` **PASS**; `check_docs.py` **PASS (36 docs, 157 links)**; `check_secrets.py` **PASS**. Installed side-by-side onto `f34bbd1222` (`com.revenex.erp.acceptance`), preserving `com.revenex.erp` v1.1.4. |
| Android partial-refund payment dialogs (`0df674c`) | **PASS (built + installed)** | `Dialogs.kt`, `StudentLightPayment.kt`, `StudentDarkPayment.kt`, `MainActivity.kt`: dynamically derives `Original payment`, `Refunded`, `Net paid`, and `Outstanding` from `repository.feeRecords` (zero hardcoding). Fixed 4 broken cross-repo links in Android `README.md`. **Physical retest:** `f34bbd1222` disconnected mid-run after APK install (`safe_adb.py` safety guard halted cleanly); retest awaits USB reconnect. |
| ERP Calendar & Transport CRUD (live Chromium) | **PASS** | `.local/verify-remaining-erp-crud.mjs`: Calendar event Create → Reload → Remove **PASS**; Transport route Create → Reload → Remove **PASS** (disposable rows cleaned up). |
| ERP Reports CSV exports (live Chromium) | **PASS** | `attendance-by-section.csv` (`Section,Records,Present or late,Rate %` → `10-A,6,6,100`) and `fee-collection-by-class.csv` (`Class,Billed (INR),Collected (INR),Outstanding (INR),Collected %` → `10-A,10100.00,5099.00,5001.00,50`). Academics tab renders `View a report card` selector. |
| ERP `auth.tsx` 6s offline timeout | **PASS** | Wrapped `loadProfile()` with `Promise.race` 6s timeout; verified in real Chromium aborting `/rest/v1/**` surfaces `School sign-in could not be verified` cleanly instead of hanging on `Loading…`. |
| Android fixes (`-₹1`, `1 CLASS`, IST Inbox timestamps) (`6a94a5b`) | **PASS (built + installed)** | `StudentFinance.kt`, `TeacherHome.kt`, `StudentCommunity.kt` — included in `0df674c` APK installed on `f34bbd1222`. Physical spot-check awaits USB reconnect. |
| Razorpay genuine Test Mode provider checkout/webhook/refund | **BLOCKED** | Owner must confirm rotated Test Mode creds in `razorpay-test.env` + HTTPS webhook destination |
| Direct external email delivery | **BLOCKED** | Local Mailpit verified; owner must complete `provider-integrations.env` + controlled inbox |
| Hosted Supabase schema comparison (137 raw / 53 normalized diffs) | **BLOCKED** | Requires authorized read-only hosted definitions |
| Private GitHub push | **BLOCKED** | Origins previously reported public; awaiting private repo destinations |
| Firebase push notifications | **OUT OF SCOPE** | Excluded by product requirement |
| QR attendance | **OUT OF SCOPE** | Excluded by product requirement |

---

## 3. Remaining Owner Dependencies

1. Confirm rotated Razorpay **Test Mode** credentials in `%LOCALAPPDATA%\Revenex\secrets\razorpay-test.env` and provide an authorized HTTPS webhook endpoint.
2. Complete `%LOCALAPPDATA%\Revenex\secrets\provider-integrations.env` and approve a controlled external inbox for direct email testing.
3. Provide private GitHub repository URLs before any push.
4. Provide authorized read-only hosted Supabase schema definitions for migration reconciliation (including `202612150045`, `202612290046`, and new `202701010047`, `202701010048`, `202701010049`).
5. Review earlier credential exposure remediation by variable name only (`SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, `SUPABASE_INTERNAL_PUBLISHABLE_KEY`, `SUPABASE_INTERNAL_SECRET_KEY`, `SUPABASE_INTERNAL_JWT_SECRET`, `SUPABASE_JWKS`, and the three Razorpay Test Mode names).

---

## 4. Independent Final Decisions

| Gate | Verdict | Reason |
| --- | --- | --- |
| ANDROID APPLICATION READY | **NO** | Academic publication (`AcceptanceTerm`), PDF physical check, and genuine offline network recovery still pending |
| ERP ADMIN PORTAL READY | **NO** | Full live browser CRUD across all modules (incl. newly added Library loans / Inventory assignments UI) pending final browser walkthrough |
| BACKEND READY | **NO** | Hosted schema diff review, migrations 45–48 review, and external provider integrations open |
| ACADEMIC MODULE READY | **PARTIAL** | `AcceptanceTerm` configured, submitted, atomically published (`4/4 PUBLISHED`), verified in ERP, Student & Parent; physical PDF download/open still pending |
| PAYMENT INTEGRATION READY | **NO** | Genuine rotated Test Mode provider checkout & HTTPS webhook pending owner action |
| EMAIL DELIVERY READY | **NO** | Mailpit verified; real external inbox delivery pending owner config |
| SCHOOL ONBOARDING READY | **NO** | Full fresh-school rehearsal pending staging approval |
| CLIENT DEMONSTRATION READY | **NO** | Isolated core dashboards & flows work, but academic publication & provider payments are incomplete |
| PRIVATE GITHUB PUSH READY | **NO** | Private destination repos not yet confirmed |
| PRODUCTION DEPLOYMENT READY | **NO** | Hosted migration review, staging rehearsal, provider & security gates open |
| CLIENT HANDOVER READY | **NO** | See gates above |
