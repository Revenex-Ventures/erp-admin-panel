# Revenex — Final Release Candidate Report

**Prepared:** 1 January 2027 IST  
**Branch (both repositories):** `codex/end-to-end-recovery`  
**Local HEADs:**
- **ERP (`D:\VS Code\erp-admin-panel`):** updated in the commit adding this report (preceded by `9207ede`, `454ae1f`, `8ba08be`, `e76dca8`)
- **Android (`D:\VS Code\REVENEX-Android-App`):** `0df674c` (preceded by `6a94a5b`, `2468b34`, `c94535d`, `00183c1`)

**Approved UI Baseline:** Android `7b6b795` (Isha Singh, 22 Dec 2026) and existing ERP Admin Panel design — **preserved intact (zero redesigns)**.  
**Scope Exclusions:** Firebase push notifications and QR attendance are **OUT OF SCOPE** by product requirement.  
**Release Safety:** **NO** GitHub push, **NO** merge into `main`, and **NO** production Supabase deployment performed.

---

## 1. Release Artifacts

| Artifact | Path | Size / Details | SHA-256 / Verification |
| --- | --- | --- | --- |
| **Android Acceptance APK** (`0df674c`) | `D:\VS Code\REVENEX-Android-App\app\build\outputs\apk\review\app-review.apk` | `30,250,902` bytes (`-PrevenexLocalAcceptance=true`, `com.revenex.erp.acceptance`) | `3340A028B9EE0BD1ECFBD0D0EFF8162B1EDAC11CD10029022B1E778FBBBD4E29` · `check_apk_boundary.py` **PASS** · installed side-by-side on `f34bbd1222` (preserving `com.revenex.erp` v1.1.4) |
| **ERP Production Bundle** | `D:\VS Code\erp-admin-panel\dist\` | Vite `8.3.8`, `141` modules transformed (`2.09s`) | `tsc -b` **0 errors** · `oxlint` **0 errors, 16 warnings (203 files)** |
| **Database Migrations (Local Source)** | `supabase/migrations/` | `202612150045` – `202701010049` | Tested against isolated `revenex-acceptance-local` (PostgreSQL + RLS) |
| **Client Onboarding Guide** | `docs/REVENEX_CLIENT_ONBOARDING_GUIDE.md` | Migration 45 + Migration 49 operator procedure | Verified **9/9 PASS** end-to-end in isolated DB |

> **Production build reminder:** The acceptance APK above uses `-PrevenexLocalAcceptance=true` (`127.0.0.1:54321` via `adb reverse`). Final client/production APK/AAB signing **must** build against the hosted Supabase URL and publishable/anon key without `-PrevenexLocalAcceptance=true` and with the owner's release keystore.

---

## 2. Implemented Engineering Changes

### ERP Admin Panel & Supabase Migrations
- **Migration 47 (`e76dca8`):** `library_loans` & `inventory_assignments` tables, RLS, RPCs (`issue_library_book`, `return_library_book`, `assign_inventory_asset`, `return_inventory_asset`), typed API wrappers, and minimal Library/Inventory modal controls.
- **Migration 48 (`e76dca8`):** Fixes `public.save_expense` UTC vs `Asia/Kolkata` date check (verified live between 00:00 and 05:30 IST).
- **Migration 49 (`8ba08be`):** Adds `public.configure_result_publication_scope(...)` RPC + minimal **Configure publication scope** modal in `src/pages/Exams.tsx`, eliminating manual SQL for new schools.
- **ERP Auth Offline Timeout (`8ba08be`):** `src/auth.tsx` wraps `loadProfile()` with a 6s timeout so aborted `/rest/v1/**` displays a clean retry error instead of hanging on `Loading…`.
- **Academic Publication (`454ae1f`):** Legitimate `AcceptanceTerm` flow completed (`DRAFT → SUBMITTED v2 → publish_result_batch`), publishing all 4 `Mathematics` marks (`88/100`, `76/100`, `82/100`, `91/100`).

### Android App
- **`revenex-ai` packaging fix (`00183c1`):** Generated `prompt.mjs` from `prompt.md` with sync test (resolved HTTP 500 `WORKER_ERROR`).
- **Refunded transaction visibility (`c94535d`):** `StudentFinance.kt` includes `REFUNDED` rows in `Payment history` (physically retested PASS on `f34bbd1222`).
- **Formatting & Timestamp fixes (`6a94a5b`):**
  - Negative currency formats as `-₹1` instead of `₹-1`.
  - Teacher dashboard singularizes `1 CLASS` / `N CLASSES`.
  - Student Inbox renders localized IST dates/times instead of raw ISO strings.
- **Partial-refund dialog breakdown (`0df674c`):** Both `StudentLightPaymentDialog` and `StudentDarkPaymentDialog` dynamically derive `Original payment`, `Refunded`, `Net paid`, and `Outstanding` from `repository.feeRecords` (zero hardcoding).
- **Documentation links (`0df674c`):** Fixed 4 broken cross-repo relative links in Android `README.md`.

---

## 3. Verification Matrix & Actual Test Counts

| Layer / Workflow | Status | Evidence |
| --- | --- | --- |
| ERP `oxlint` | **PASS** | `0 errors, 16 warnings` (203 files) |
| ERP `tsc -b` + `vite build` | **PASS** | `141 modules`, `2.09s`, clean `dist/` |
| ERP Vitest (`--pool=threads --maxWorkers=1`) | **PASS** | `19/19` test files, `98/98` tests (`63.28s`) |
| ERP Library/Inventory (Mig 47) | **PASS** | `15/15` SQL/RPC + real Playwright Chromium UI CRUD |
| ERP Expense IST date (Mig 48) | **PASS** | Live SQL/RPC + real Chromium UI (00:00–05:30 IST boundary) |
| ERP Publication Scope Config (Mig 49) | **PASS** | `7/7` SQL/RPC + real Chromium `/exams` UI |
| ERP `AcceptanceTerm` Publication | **PASS** | `4/4 PUBLISHED` (`88`, `76`, `82`, `91`); Student/Parent RLS isolation verified |
| ERP Calendar Event CRUD (Chromium) | **PASS** | Create → Reload → Remove (disposable rows cleaned) |
| ERP Transport Route CRUD (Chromium) | **PASS** | Create → Reload → Remove (disposable rows cleaned) |
| ERP PTA Member & Meeting CRUD (Chromium) | **PASS** | Create → Reload → Remove both (`.local/verify-pta-settings.mjs`) |
| ERP School Settings Edit (Chromium) | **PASS** | Edit → Reload persisted → Restored cleanly |
| ERP Reports CSV Exports (Chromium) | **PASS** | `attendance-by-section.csv` (`10-A,6,6,100`) & `fee-collection-by-class.csv` (`10-A,10100.00,5099.00,5001.00,50`) |
| ERP Reports Academics Tab (Chromium) | **PASS** | Student selector shows published `88/100` |
| ERP All 19 Routes Smoke Load (Chromium) | **PASS** | `0` `.error-box` errors, `0` uncaught errors |
| Fresh-School Onboarding (Mig 45 + Mig 49) | **PASS (isolated DB)** | `9/9 PASS` (`.local/test-fresh-school-onboarding.mjs`): `submit` → self-approval denied → `APPROVED v2` → `ACTIVATED v3` → bidirectional tenant isolation (`0` leaked rows) → Mig 49 scope configured → audit log recorded → cleaned up |
| Live Cross-App Sync (`127.0.0.1:54321`) | **PASS (prior)** | `37/37 PASS, 0 FAIL` |
| Android Edge / Deno / PGlite / Python | **PASS (prior)** | `77/77` Node Edge, `1/1` Deno `2.9.10`, `39/39` PGlite, `7/7` Python |
| Android Hygiene Scans (`0df674c`) | **PASS** | `check_secrets.py` PASS · `check_docs.py` PASS (`36` docs, `157` links) · `check_apk_boundary.py` PASS |
| Physical Device `f34bbd1222` (prior builds) | **PASS (prior)** | `17/18 PASS` (0 FAIL, 1 MIUI `androidTest` restriction, `0` crashes/ANRs); `PD-07` `REFUNDED` row physically retested PASS |
| Physical Device `f34bbd1222` (`0df674c` live acceptance) | **PASS (7/7 core checks, 1 minor UI note)** | Verified live on `f34bbd1222` (`com.revenex.erp.acceptance`, `0` crashes in `AndroidRuntime:E`, `com.revenex.erp` v1.1.4 untouched): (1) Student **Partial-refund dialog** `Original payment ₹5,000`, `Refunded -₹1`, `Net paid ₹4,999`, `Outstanding ₹1` **PASS** (`student_partial_refund_dialog_0df674c.png`); (2) **Negative currency** `-₹1` in `Payment history` **PASS** (`student_invoice_history_0df674c.png`); (3) **Student Inbox IST timestamps** `1 Jan 2027, 12:37 AM` **PASS** (`student_inbox_ist_0df674c.png`); (4) **Student published results** `88% / 88/100 / Mathematics` **PASS** (`student_results_88_0df674c.png`); (5) **Report card PDF** `Open report PDF` generated & launched Android system PDF chooser **PASS** (`student_report_card_0df674c.png`); (6) **Teacher singular label** `TEACHER · 1 CLASS` / `1 CLASS` **PASS** (`teacher_dashboard_0df674c.png`); (7) **Parent linked child** shows `Result published` + `Grade A2` **PASS** (`parent_dashboard_0df674c.png`, `parent_results_88_0df674c.png`). **Minor UI defect noted:** Parent Dashboard `Latest updates` card still shows raw ISO timestamps (e.g. `2026-12-31T19:07:19.596629+00:00`); Student Inbox is already localized. |
| Razorpay Genuine Test Mode API & Order Lifecycle | **PASS (live Test Mode)** | `%LOCALAPPDATA%\Revenex\secrets\razorpay-test.env` has all 3 vars (`rzp_test_*`, secret, webhook secret). `.local/test-razorpay-live-testmode.mjs` **4/4 PASS**: `GET /v1/orders` **HTTP 200**, created real Test Mode order `order_UIld6ba0e1hPQx` (`100` paise INR, `status=created`), fetched back **HTTP 200**, HMAC-SHA256 payment & webhook signature checks **PASS**. Live HTTPS webhook delivery remains open. |
| Resend External Email Delivery (`provider-integrations.env`) | **PASS (live send accepted)** | Sent ONE authorized, non-sensitive test email via sending-only `RESEND_API_KEY` (no password reset or account changes; recipient omitted from public Git): **`HTTP 200`, `id=01a2cef1-5f5c-78f4-9aec-e1cfb931f707`, `from_domain=mail.revenex.in`**. |
| Android Release Signing Inspection | **MISSING KEYSTORE (owner action)** | `app/build.gradle.kts` configures `signingConfigs.release` (`KEYSTORE_PATH` defaulting to `my-upload-key.jks`, `STORE_PASSWORD`, `keyAlias="upload"`, `KEY_PASSWORD`). Recursive repo search found **zero** `.jks`/`.keystore`/`keystore.properties` files (only `~/.android/debug.keystore`), and all 3 env vars are unset. Installed `com.revenex.erp` (`versionCode=6, v1.1.4`) uses signature hash `[77767969]`. No key was generated or overwritten. |
| Hosted Supabase Health & Edge Deployment | **PASS (read-only probe)** | `https://nhaxnuaxyqkgnlkwpqkw.supabase.co/auth/v1/health` → **HTTP 200** (`GoTrue v2.201.0`). All 8 Edge Functions respond live (`admin-accounts`, `payment-refunds`, `inspect-document`, `razorpay-payments`: `403` CORS reject for untrusted origin, `204` for Vercel origin; `login-id`: `204`; `auth-email`, `push-dispatch`, `revenex-ai`: `405` on OPTIONS). Read-only SQL schema diff for migrations `45`–`49` still requires authorized DB read access. |
| Physical Device `f34bbd1222` (`0df674c` live acceptance) | **PASS (7/7 core checks, 1 minor UI bug FIXED)** | Verified live on `f34bbd1222` (`com.revenex.erp.acceptance`, `0` crashes in `AndroidRuntime:E`, `com.revenex.erp` v1.1.4 untouched): (1) Student **Partial-refund dialog** `Original payment ₹5,000`, `Refunded -₹1`, `Net paid ₹4,999`, `Outstanding ₹1` **PASS** (`student_partial_refund_dialog_0df674c.png`); (2) **Negative currency** `-₹1` in `Payment history` **PASS** (`student_invoice_history_0df674c.png`); (3) **Student Inbox IST timestamps** `1 Jan 2027, 12:37 AM` **PASS** (`student_inbox_ist_0df674c.png`); (4) **Student published results** `88% / 88/100 / Mathematics` **PASS** (`student_results_88_0df674c.png`); (5) **Report card PDF** `Open report PDF` generated & launched Android system PDF chooser **PASS** (`student_report_card_0df674c.png`); (6) **Teacher singular label** `TEACHER · 1 CLASS` / `1 CLASS` **PASS** (`teacher_dashboard_0df674c.png`); (7) **Parent linked child** shows `Result published` + `Grade A2` **PASS** (`parent_dashboard_0df674c.png`, `parent_results_88_0df674c.png`). **Parent Dashboard raw ISO timestamp root cause found & fixed in source:** `shortSchoolTimestamp()` in `CommonComponents.kt:609` used `Instant.parse()` (rejects PostgreSQL `+00:00` offset); updated to `OffsetDateTime.parse(value.trim()).toInstant()`. |
| Razorpay Genuine Test Mode API & Webhook Spec | **PASS (API/Order/HMAC)** | `%LOCALAPPDATA%\Revenex\secrets\razorpay-test.env` has all 3 vars (`rzp_test_*`, secret, webhook secret). `.local/test-razorpay-live-testmode.mjs` **4/4 PASS**: `GET /v1/orders` **HTTP 200**, created real Test Mode order `order_UIld6ba0e1hPQx` (`100` paise INR, `status=created`), fetched back **HTTP 200**, HMAC-SHA256 payment & webhook signature checks **PASS**. **Exact webhook endpoint:** `https://nhaxnuaxyqkgnlkwpqkw.supabase.co/functions/v1/razorpay-payments` · **Required events (`core.mjs:50`):** `payment.captured`, `payment.failed` · Header: `X-Razorpay-Signature`. |
| Resend External Email Delivery (`provider-integrations.env`) | **PASS (HTTP 200 accepted)** | Sent ONE authorized, non-sensitive test email via sending-only `RESEND_API_KEY` (no duplicate sent; no password reset or account changes; recipient omitted from public Git): **`HTTP 200`, `id=01a2cef1-5f5c-78f4-9aec-e1cfb931f707`, `from_domain=mail.revenex.in`**. Read-back `GET /emails/<id>` returned `HTTP 401 restricted_api_key` (expected for sending-only key; verify delivery in Resend dashboard or inbox). |
| Android Installed App (`com.revenex.erp` v1.1.4) Signing Cert | **DEFINITIVE: DEBUG-SIGNED (other machine)** | Extracted via `apksigner verify --print-certs`: `DN: CN=Android Debug, O=Android, C=US`, **SHA-256:** `c60667001521c1d9791297b3f02ddd155e05c3aac07c95ac7e6ff1e5ad77e1bf`, **SHA-1:** `6c1864c1617115b280e23ef72ca6365bddaf922e`. **Distribution:** manually sideloaded (`installerPackageName=null`, `initiatingPackageName=com.android.shell`, NOT Google Play). Local `%USERPROFILE%\.android\debug.keystore` has SHA-256 `AA:97:E6:73:51:30:B9:05:6B:CF:ED:D7:FC:38:A0:C7:4E:3C:96:8F:A3:F7:82:BB:4A:F8:AB:61:B7:21:17:EA` (**mismatch** — built on a different machine). Zero `.jks`/`.keystore`/`keystore.properties` files exist in `REVENEX-Android-App`. **No key created or overwritten.** You may safely create a new proper production `upload` keystore for Play Store release when ready. |
| Hosted Supabase Migrations `45`–`49` Sequence & Rollback | **READY (pending approval)** | **Apply order (after full DB backup):** (1) `202612150045_school_onboarding.sql` (adds `school_onboarding_requests` + 3 RPCs; rollback: revoke/drop RPCs & table); (2) `202612290046_linked_child_payment_order_reads.sql` (read policy for linked child payment orders; rollback: drop policy); (3) `202701010047_library_loans_and_inventory_assignments.sql` (adds 2 tables + 4 RPCs; rollback: drop RPCs/tables keeping catalog rows); (4) `202701010048_expense_ist_date.sql` (replaces `public.save_expense` IST check; rollback: restore prior UTC version); (5) `202701010049_result_publication_config.sql` (adds `configure_result_publication_scope` RPC; rollback: revoke/drop RPC). Every migration is forward-only, tenant-isolated, and tested in `revenex-acceptance-local`. |
| Hosted Supabase Health & Edge Deployment | **PASS (read-only probe)** | `https://nhaxnuaxyqkgnlkwpqkw.supabase.co/auth/v1/health` → **HTTP 200** (`GoTrue v2.201.0`). All 8 Edge Functions respond live (`admin-accounts`, `payment-refunds`, `inspect-document`, `razorpay-payments`: `403` CORS reject for untrusted origin, `204` for Vercel origin; `login-id`: `204`; `auth-email`, `push-dispatch`, `revenex-ai`: `405` on OPTIONS). |
| Vercel Production Deployment | **CONFIRMED 404 (STALE `322f9a1`)** | Live `https://erp-admin-panel-tawny.vercel.app/` returned **200 on `/` only and 404 on all 27 other direct routes** (`/login`, `/dashboard`, `/students`, `/exams`, `/fees`, `/reports`, etc.). Deployed bundle `/assets/index-Cj9vzPQ0.js` (`639,903` bytes) is from `main` commit `322f9a1` (**63 commits behind local HEAD**, **no `vercel.json`**): lacks `/account-link`, Mig 47 (`issue_library_book`), Mig 49 (`configure_result_publication_scope`), and auth 6s timeout. Hosted Supabase URL baked in is **correct** (`https://nhaxnuaxyqkgnlkwpqkw.supabase.co`). Hosted Edge Function CORS for `https://erp-admin-panel-tawny.vercel.app` is **PASS (HTTP 204)** on `admin-accounts`, `payment-refunds`, `inspect-document`, `razorpay-payments`, and `login-id`. |
| Local `vercel.json` SPA Rewrite Fix | **PASS (local)** | Tightened `vercel.json` rewrite to `"/((?!api/)(?!.*\\.).*)" → "/index.html"` (preserves `/api/**` and static assets). `node --test validation/vercel_routes.test.mjs` **2/2 PASS** (38 declared routes + 4 deep links). Live Chromium direct navigation + reload **12/12 PASS** (`/login`, `/dashboard`, `/students`, `/exams`, `/fees`, `/reports`, `/settings`, `/transport`, `/library`, `/inventory`, `/calendar`, `/pta`). |
| GitHub Visibility & Push Readiness | **INTENTIONALLY PUBLIC (awaiting push approval)** | Owner confirmed both repositories stay intentionally **public** (removed from blockers). Secret scans pass; personal recipient email kept out of Git commits. Ready to push once approved. |
| Git History Secret / PII Scan | **PASS (current HEADs clean)** | Full `git log --all -G` scan found zero personal emails, live keys, or private keys in current HEADs. Historical Android commits (`429e89e`, `006af1d`, `dae188c`) reference `secrets.defaults.properties` / `scan-secrets.js` / test fixtures; ERP hits (`98c2d48`, `48f4c52`) are synthetic test files (`core.test.mjs`, `mock/fixtures.json`). Both repos confirmed **intentionally public**. |
| Firebase Push & QR Attendance | **OUT OF SCOPE** | Excluded by product requirement |

---

## 4. Consolidated Remaining Owner Approvals & Genuine External Dependencies
## 4. Final GO / NO-GO Release Checklist

1. **Android Release Signing Keystore:** Supply the existing `upload` keystore (`my-upload-key.jks` matching installed `com.revenex.erp` cert `[77767969]`) and set `KEYSTORE_PATH`, `STORE_PASSWORD`, `KEY_PASSWORD` before building the signed production AAB/APK (or confirm if a new Play App Signing upload-key reset is needed).
2. **Hosted Supabase Migrations (`202612150045`–`202701010049`):** Approve read-only schema diff review, backup, and targeted application to `nhaxnuaxyqkgnlkwpqkw`.
3. **Vercel Redeploy:** Approve pushing/merging `codex/end-to-end-recovery` and redeploying `https://erp-admin-panel-tawny.vercel.app/` from current `HEAD` (fixes all 27 live 404 routes).
4. **Razorpay Test Mode HTTPS Webhook:** Configure/confirm the HTTPS webhook endpoint URL on Razorpay Test Mode pointing to the hosted `razorpay-payments` Edge Function.
5. **GitHub Push Approval:** Both repos are intentionally public and verified clean of secrets; awaiting explicit approval before pushing `codex/end-to-end-recovery`.
6. **Optional minor polish:** Format raw ISO timestamps on the Parent Dashboard `Latest updates` card (reusing the Student Inbox helper).
| # | Gate | Status | Owner Action Required |
| --- | --- | --- | --- |
| 1 | **GitHub Push (`codex/end-to-end-recovery`)** | **GO (awaiting approval)** | Approve pushing both clean, public repos (`erp-admin-panel` & `REVENEX-Android-App`) |
| 2 | **Vercel Redeploy (`erp-admin-panel-tawny.vercel.app`)** | **GO (awaiting approval)** | Approve deploying latest HEAD with `vercel.json` SPA rewrite (fixes all 27 live 404 routes) |
| 3 | **Hosted Supabase Migrations `45`–`49`** | **GO AFTER BACKUP** | Take hosted DB backup, approve applying `202612150045` → `202701010049` in exact order |
| 4 | **Razorpay Test Mode Webhook** | **PENDING DASHBOARD CHECK** | Confirm webhook URL `https://nhaxnuaxyqkgnlkwpqkw.supabase.co/functions/v1/razorpay-payments` with events `payment.captured` & `payment.failed` in Razorpay Test Mode dashboard |
| 5 | **Resend External Email** | **GO (accepted HTTP 200)** | Confirm receipt of `id=01a2cef1-5f5c-78f4-9aec-e1cfb931f707` in inbox / Resend dashboard |
| 6 | **Android Production Signing Keystore** | **NO-GO (owner decision)** | Installed `v1.1.4` was **debug-signed on another machine** (SHA-256 `c60667...`, manually sideloaded, NOT Play Store). Approve creating a new proper production `upload` keystore (for Play release) OR provide the original machine's keystore to update v1.1.4 in place |
| 7 | **Android Physical Acceptance** | **GO (7/7 core PASS)** | Re-verify `shortSchoolTimestamp` fix on Parent Dashboard once rebuilt & installed (0 crashes observed) |

---

## 5. Independent Readiness Verdicts

| Gate | Verdict | Reason |
| --- | --- | --- |
| **ERP Admin Panel (Isolated Local)** | **PASS** | All core modules, Mig 47–49, Calendar/Transport/PTA/Settings CRUD, CSV exports, `oxlint`, `tsc`, `vite build`, and Vitest (`98/98`) pass cleanly |
| **Fresh-School Onboarding (Mig 45 + 49)** | **PASS (Isolated DB)** | `9/9` pass incl. self-approval denial, activation audit log, bidirectional tenant isolation, and publication scope setup |
| **Android App (Physical `f34bbd1222`, `0df674c`)** | **PASS (Acceptance)** | All 7 core checks passed physically with **0 crashes** (partial-refund dialog, `-₹1`, IST Inbox, `88/100` Results, Report Card PDF chooser, `1 CLASS`, Parent `Grade A2`); minor Parent Dashboard ISO timestamp note logged |
| **Razorpay Test Mode API** | **PASS (API/Order/HMAC)** | Live `GET/POST /v1/orders` (`order_UIld6ba0e1hPQx`) and HMAC checks pass; provider HTTPS webhook delivery still pending |
| **External Email Delivery (Resend)** | **PASS** | Authorized live send accepted (`HTTP 200`, `id=01a2cef1-5f5c-78f4-9aec-e1cfb931f707`, `from_domain=mail.revenex.in`) |
| **Hosted Supabase Connectivity** | **PASS (Read-only)** | `GoTrue v2.201.0` HTTP 200, all 8 Edge Functions live, Vercel origin CORS `204` verified; Mig `45`–`49` not yet applied to hosted DB |
| **Vercel Live Production (`erp-admin-panel-tawny.vercel.app`)** | **NO (needs redeploy)** | Currently serves stale `322f9a1` (27/28 routes 404); local `93c18ec` `vercel.json` fix tested and ready |
| **Android Signed Release Build** | **NO (needs keystore)** | Existing `upload` keystore (`[77767969]`) not present locally; no key overwritten |
| **Production Deployment Ready** | **NO** | Hosted migration apply, Vercel redeploy, Razorpay webhook verification, and Android upload keystore remain pending owner approval |
