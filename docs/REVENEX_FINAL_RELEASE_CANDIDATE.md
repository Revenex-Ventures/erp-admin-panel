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
| Physical Device `f34bbd1222` (`0df674c` retest) | **PENDING USB RECONNECT** | APK `3340A028...` installed cleanly; device disconnected mid-run before Student spot-check (`safe_adb.py` stopped safely). Needs reconnect to verify partial-refund dialog, `-₹1`, `1 CLASS`, IST Inbox timestamps, Student/Parent `88/100` + PDF open, and offline disconnect/reconnect |
| Razorpay Genuine Test Mode API & Order Lifecycle | **PASS (live Test Mode)** | `%LOCALAPPDATA%\Revenex\secrets\razorpay-test.env` has all 3 vars (`rzp_test_*`, secret, webhook secret). `.local/test-razorpay-live-testmode.mjs` **4/4 PASS**: `GET /v1/orders` **HTTP 200**, created real Test Mode order `order_UIld6ba0e1hPQx` (`100` paise INR, `status=created`), fetched back **HTTP 200**, HMAC-SHA256 payment & webhook signature checks **PASS**. Live HTTPS webhook delivery remains open. |
| Resend Email Provider Key (`provider-integrations.env`) | **PASS (key verified, send-only)** | `RESEND_API_KEY` + `RESEND_FROM_EMAIL` present. Live `GET https://api.resend.com/domains` returned `HTTP 401 restricted_api_key: "This API key is restricted to only send emails"` (valid least-privilege sending key). Actual external inbox send awaits a designated controlled recipient address. |
| Hosted Supabase Health & Edge Deployment | **PASS (read-only probe)** | `https://nhaxnuaxyqkgnlkwpqkw.supabase.co/auth/v1/health` → **HTTP 200** (`GoTrue v2.201.0`). All 8 Edge Functions respond live (`admin-accounts`, `payment-refunds`, `inspect-document`, `razorpay-payments`: `403` CORS reject for untrusted origin; `login-id`: `204`; `auth-email`, `push-dispatch`, `revenex-ai`: `405` on OPTIONS). Read-only SQL schema diff for migrations `45`–`49` still requires authorized DB read access. |
| Vercel Production Deployment | **CONFIRMED 404 (STALE `322f9a1`)** | Live `https://erp-admin-panel-tawny.vercel.app/` returned **200 on `/` only and 404 on all 27 other direct routes** (`/login`, `/dashboard`, `/students`, `/exams`, `/fees`, `/reports`, etc.). Deployed bundle `/assets/index-Cj9vzPQ0.js` (`639,903` bytes) is from `main` commit `322f9a1` (**63 commits behind local HEAD**, **no `vercel.json`**): lacks `/account-link`, Mig 47 (`issue_library_book`), Mig 49 (`configure_result_publication_scope`), and auth 6s timeout. Hosted Supabase URL baked in is **correct** (`https://nhaxnuaxyqkgnlkwpqkw.supabase.co`). Hosted Edge Function CORS for `https://erp-admin-panel-tawny.vercel.app` is **PASS (HTTP 204)** on `admin-accounts`, `payment-refunds`, `inspect-document`, `razorpay-payments`, and `login-id`. |
| Local `vercel.json` SPA Rewrite Fix | **PASS (local)** | Tightened `vercel.json` rewrite to `"/((?!api/)(?!.*\\.).*)" → "/index.html"` (preserves `/api/**` and static assets). `node --test validation/vercel_routes.test.mjs` **2/2 PASS** (38 declared routes + 4 deep links). Live Chromium direct navigation + reload **12/12 PASS** (`/login`, `/dashboard`, `/students`, `/exams`, `/fees`, `/reports`, `/settings`, `/transport`, `/library`, `/inventory`, `/calendar`, `/pta`). |
| Private GitHub Push | **BLOCKED (Owner)** | `origin` is `https://github.com/Revenex-Ventures/erp-admin-panel.git`; awaiting confirmation before any push |
| Firebase Push & QR Attendance | **OUT OF SCOPE** | Excluded by product requirement |

---

## 4. Consolidated Remaining Actions Before Production Release

1. **Reconnect physical Android device `f34bbd1222`** for the final 5-minute spot-check of installed APK `0df674c` (`3340A028...`): partial-refund dialog breakdown, `-₹1`, `1 CLASS`, IST Inbox timestamps, Student/Parent `88/100` + Report Card PDF open, and offline disconnect/reconnect.
2. **External Email Send Test:** Supply one designated controlled recipient address to send and verify a real Resend email using the verified sending-only `RESEND_API_KEY`.
3. **Razorpay Live Webhook Verification:** Configure/confirm the HTTPS webhook endpoint URL on Razorpay Test Mode pointing to the hosted `razorpay-payments` Edge Function.
4. **Hosted Supabase Migrations (`45`–`49`) & Vercel Redeploy:** Run read-only schema review on `nhaxnuaxyqkgnlkwpqkw`, apply `202612150045`–`202701010049` after a backup (only with explicit approval), and deploy current `erp-admin-panel` (with `vercel.json` SPA rewrite) to Vercel.
5. **Release Signing & Git Push:** Supply the Android release keystore + hosted env vars for the signed production AAB/APK (no `-PrevenexLocalAcceptance=true`), and authorize Git push/merge to the intended branch.

---

## 5. Independent Readiness Verdicts

| Gate | Verdict | Reason |
| --- | --- | --- |
| **ERP Admin Panel (Isolated Local)** | **PASS** | All core modules, Mig 47–49, Calendar/Transport/PTA/Settings CRUD, CSV exports, `oxlint`, `tsc`, `vite build`, and Vitest (`98/98`) pass cleanly |
| **Fresh-School Onboarding (Mig 45 + 49)** | **PASS (Isolated DB)** | `9/9` pass incl. self-approval denial, activation audit log, bidirectional tenant isolation, and publication scope setup |
| **Android App (Isolated Local Build)** | **PARTIAL** | `0df674c` built, boundary-scanned, and installed cleanly; final USB spot-check awaits reconnect of `f34bbd1222` |
| **Razorpay Test Mode API** | **PASS (API/Order/HMAC)** | Live `GET/POST /v1/orders` (`order_UIld6ba0e1hPQx`) and HMAC checks pass; provider HTTPS webhook delivery still pending |
| **External Email Delivery** | **PARTIAL** | Sending-only `RESEND_API_KEY` verified valid + Mailpit verified; controlled external inbox send test pending recipient address |
| **Hosted Supabase Connectivity** | **PASS (Read-only)** | `GoTrue v2.201.0` HTTP 200 and all 8 Edge Functions deployed & reachable; Mig `45`–`49` not yet applied to hosted DB |
| **Production Deployment Ready** | **NO** | Hosted migration apply, Vercel redeploy of current HEAD (replacing `322f9a1`), release signing keystore, and final physical spot-check remain open |
