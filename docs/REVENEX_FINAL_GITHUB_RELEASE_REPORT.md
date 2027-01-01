# Revenex — Final GitHub Release Report

**Date:** 2 January 2027 IST  
**Release Branch (both public repositories):** `codex/end-to-end-recovery`  
**Production Website:** `https://erp-admin-panel-tawny.vercel.app` (`dpl_4mKQNKe4iv7orDfSUTnWKzi8LD8Y`)  
**Hosted Supabase Project:** `nhaxnuaxyqkgnlkwpqkw` (`revenex-erp-demo`)  
**Scope Safety:** No force-push, no merge into `main`, no unapproved hosted DB migrations applied, zero credentials or personal emails committed.

---

## 1. Architecture
- **Web Admin Panel** (`https://github.com/Revenex-Ventures/erp-admin-panel`): React 19 + TypeScript + Vite 8 + `@supabase/supabase-js` v2, deployed on Vercel with extensionless SPA rewrite (`vercel.json` excluding `/api/**` and static assets).
- **Android Application** (`https://github.com/Revenex-Ventures/REVENEX-Android-App`): Kotlin + Jetpack Compose, sharing the same hosted Supabase backend (`nhaxnuaxyqkgnlkwpqkw.supabase.co`).
- **Backend:** Supabase PostgreSQL (RLS + SECURITY DEFINER RPCs), GoTrue Auth, Storage, Realtime, Edge Functions (`admin-accounts`, `auth-email`, `login-id`, `payment-refunds`, `push-dispatch`, `inspect-document`, `razorpay-payments`, `revenex-ai`).
- **External Providers:** Razorpay Test Mode (`razorpay-payments`), Resend direct email (`mail.revenex.in`).

---

## 2. Major Changes Completed by Codex & Helium
- **ERP (`erp-admin-panel`):**
  - Migrations `45`–`50`: school onboarding (`45`), linked-child payment order visibility (`46`), library loans & inventory assignments (`47`), expense `Asia/Kolkata` IST date fix (`48`), exam/result publication scope configuration UI (`49`), Admin-only timetable RLS + `timetable_conflict` trigger (`50`).
  - `vercel.json` SPA rewrite excluding `/api/**` and static assets (resolving all 27 live 404 routes).
  - `src/auth.tsx` 6s offline timeout (prevents hanging on `Loading…`).
  - `src/pages/AccountLink.tsx` unified 3-screen password recovery & invite flow (`Verify your account` → `Set your new password` with live strength meter & show/hide toggles → `Password Successfully Updated` with Revenex logo & `Continue to Sign In`).
- **Android (`REVENEX-Android-App`):**
  - `revenex-ai` `prompt.mjs` packaging fix (eliminated HTTP 500 `WORKER_ERROR`).
  - `StudentFinance.kt` `REFUNDED` transaction visibility & `-₹1` negative currency formatting; partial-refund breakdown in light & dark payment dialogs.
  - `TeacherHome.kt` singular/plural `1 CLASS` fix; `StudentCommunity.kt` & `CommonComponents.kt` (`OffsetDateTime.parse`) localized IST timestamps.
  - `MainActivity.kt` `ConnectivityManager.NetworkCallback` (`reconcileOnResume()` on validated reconnect).
  - `PasswordRecovery.kt` (`WEB_RECOVERY_URL = "https://erp-admin-panel-tawny.vercel.app/auth/account"`) and `SupabaseProvider.kt` (`FlowType.IMPLICIT` on `recoveryClient` only; normal sign-in remains `PKCE`).

---

## 3. Authenticated Email Template Configuration (DO NOT REVERT)

The hosted Supabase Dashboard (`nhaxnuaxyqkgnlkwpqkw`) **Reset Password** email template was manually corrected to:

```html
{{ .SiteURL }}/auth/account#token_hash={{ .TokenHash }}&amp;type=recovery
```

- **Site URL:** `https://erp-admin-panel-tawny.vercel.app`
- **Authorized Redirect URL:** `https://erp-admin-panel-tawny.vercel.app/auth/account`
- **Supported Roles (unified mechanism):** Student, Teacher, Principal, Parent, Administrator, Accountant.

### Two Approved Authentication Workflows
1. **New Account (Invitation):** ERP Admin → Admission → Account provisioning (`admin-accounts` Edge Function, zero plaintext passwords, fail-closed redirect) → Invitation email → `/auth/account` 3-screen setup → Android / ERP login.
2. **Existing Account (Forgot Password):** Android or ERP Forgot Password → Registered email → Recovery email (`#token_hash=...&type=recovery`) → `/auth/account` Screen 1 (`Verify your account` + email + `Set Password`) → Screen 2 (`Set your new password` + `Update Password`) → Screen 3 (`Password Successfully Updated`) → Login with new password (preserves UUID, role, school, and all records).

---

## 4. Verification Summary

| Suite / Layer | Status | Evidence |
| --- | --- | --- |
| ERP `oxlint` | **PASS** | `0 errors, 16 warnings` (`207` files) |
| ERP `tsc -b` + `vite build` | **PASS** | `141` modules transformed cleanly |
| ERP Vitest | **PASS** | `21/21` files, `101/101` tests (incl. `AccountLink.test.tsx` `13/13`, `TimetableAdmin.test.tsx`, `reconnect.test.tsx`) |
| ERP `vercel_routes.test.mjs` | **PASS** | `2/2` (`38` declared routes + `4` fallbacks; `/api/**` excluded) |
| ERP Reports CSV Exports | **PASS** | `attendance-by-section.csv`, `report-card.csv` (`88/100`), `fee-collection-by-class.csv` (3/3 match PostgreSQL) |
| ERP Browser Flows | **PASS** | Principal→Parent notice reload/edit (`5/5`), Calendar/Transport/PTA/Settings/Library/Inventory/Expense/Exams CRUD, Admin-only Timetable UI |
| Backend Contract Suites | **PASS** | `admin-accounts` (`35/35`), `admin_timetable`, `homework_sync`, `communication`, `payment_receipt_parent`, `school_onboarding`, Scholarship E2E (`₹5,000 − ₹1,000 = ₹4,000`, idempotent) |
| Android Compilation & Scans | **PASS** | `assembleRelease bundleRelease` (`64bfaa3`) **BUILD SUCCESSFUL**; `check_secrets.py` **PASS**; `check_docs.py` **PASS** (`36` docs, `157` links); `check_apk_boundary.py` **PASS** |
| Physical Device (`f34bbd1222`) | **PASS (prior `0df674c` + owner manual)** | `7/7` core checks (`0` crashes) incl. partial-refund dialog, `-₹1`, IST Inbox, `88/100` Results, Report Card PDF chooser, `1 CLASS`, Parent `Grade A2`; owner manually verified Gmail password recovery, Razorpay, and core flows |
| Hosted Vercel Production | **PASS** | `dpl_4mKQNKe4iv7orDfSUTnWKzi8LD8Y` (`https://erp-admin-panel-tawny.vercel.app`) — **15/15 direct routes `HTTP 200`** incl. `/login` and `/auth/account` |
| Hosted Supabase Migrations `45`–`50` | **PENDING APPROVAL** | Confirmed absent on `nhaxnuaxyqkgnlkwpqkw`; apply in order after backup using `docs/HOSTED_MIGRATION_45_50_DEPLOYMENT_PACKAGE.md` |

---

## 5. Final Signed Android Release Artifacts (`64bfaa3`)

- **APK:** `D:\VS Code\REVENEX-Android-App\app\build\outputs\apk\release\app-release.apk`
  - Package: `com.revenex.erp` · `versionCode=7` · `versionName=1.1.5` · `targetSdkVersion=36`
  - Size: `20,821,926` bytes
  - SHA-256: `8C002864E465E12864732C42B5E04A50D0568C3214AF3B968D497E44B9F906B0`
- **AAB:** `D:\VS Code\REVENEX-Android-App\app\build\outputs\bundle\release\app-release.aab`
  - Size: `20,201,000` bytes
  - SHA-256: `AE26E7FC9005BE569226E03A0985FD876DAA416027D50C648A3CC5D00DAF3CAC`
- **Signing Certificate (outside Git at `%LOCALAPPDATA%\Revenex\signing\revenex-upload-key.jks`):**
  - `CN=Revenex Ventures, OU=Engineering, O=Revenex Ventures, L=Pune, ST=MH, C=IN`
  - SHA-256: `78c45345005c692e9aa343d673b1793392c9b960a07b02ff267e0b7e80cf5f6b`
- **Embedded URL verification (DEX):** `HAS_WEB_RECOVERY_URL=True` (`https://erp-admin-panel-tawny.vercel.app/auth/account`), `HAS_HOSTED_SB=True` (`nhaxnuaxyqkgnlkwpqkw.supabase.co`), `HAS_LOCALHOST_54321=False`.
- **Install Note:** Earlier `v1.1.4` on `f34bbd1222` was debug-signed on another machine (SHA-256 `c60667...`); install `v1.1.5` cleanly on a new device or after manually backing up/removing `v1.1.4`.

---

## 6. Known Limitations & Out of Scope
- **Hosted DB migrations `45`–`50`** are prepared with backup & rollback SQL but **not yet applied** to `nhaxnuaxyqkgnlkwpqkw` (awaiting separate approval).
- **Out of scope:** Firebase push notifications, QR attendance, Transport improvements, and unrequested UI redesigns.
- **Maintenance follow-up:** Merge `codex/end-to-end-recovery` into `main` when ready after applying hosted migrations `45`–`50`.

---

## 7. Independent Release Decisions
- **GitHub Push Ready (`codex/end-to-end-recovery`):** **YES**
- **Signed Android Release Artifacts Ready (`64bfaa3`):** **YES**
- **Vercel Production Web Deployment Ready:** **YES** (`dpl_4mKQNKe4iv7orDfSUTnWKzi8LD8Y`, 15/15 `HTTP 200`)
- **Hosted Database Production Ready:** **PENDING** (apply migrations `45`–`50` after backup)
- **Full Client Production Handover Ready:** **PENDING** (after hosted migrations `45`–`50` + optional `main` merge)
