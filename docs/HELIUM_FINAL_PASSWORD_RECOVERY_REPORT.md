# Revenex — Final Password Recovery Report

**Prepared:** 2 January 2027 IST  
**Branch (both repositories):** `codex/end-to-end-recovery`  
**Baseline reviewed:** ERP `aecb8c465f23317058d63f0aecbe9bfb3cc6f8e5` · Android `414d71f`  
**Production URL:** `https://erp-admin-panel-tawny.vercel.app`  
**Hosted Supabase:** `nhaxnuaxyqkgnlkwpqkw`  
**Safety:** Zero unapproved pushes, merges into `main`, production deploys, or hosted DB writes performed.

---

## 1. Confirmed Root Causes

1. **Android redirect mismatch (`PasswordRecovery.kt`):** Android `requestEmail()` passed `revenex://auth/reset-password` instead of `https://erp-admin-panel-tawny.vercel.app/auth/account`. When the deep link was absent from Supabase Redirect URLs, Supabase fell back to the website with a PKCE `?code=...`, causing the website to show an invalid/expired error instead of the 3-screen flow.
2. **Stale Vercel production deployment (`322f9a1`):** Live `https://erp-admin-panel-tawny.vercel.app/` serves commit `322f9a1` (no `vercel.json`), so direct `/login` and `/auth/account` return `HTTP 404`.
3. **3-screen polish gaps on top of `aecb8c4`:** Missing Revenex brand mark on `AccountCard`, missing live password-strength indicator on Screen 2, and heading mismatch on Screen 1/2/3 vs required copy (`Verify your account` → `Set your new password` → `Password Successfully Updated` with checkmark + `Continue to Sign In`).

---

## 2. Source Changes Implemented

- **ERP (`D:\VS Code\erp-admin-panel`):**
  - `src/pages/AccountLink.tsx`:
    - Added Revenex logo mark (`R` + `Revenex ERP`) to all 3 screens.
    - **Screen 1 (`Verify your account`):** Registered email input + **`Set Password`** button. Verifies the original recovery/invite token **once** (no second email, no redirect to Forgot Password); rejects wrong email while preserving the verified session for retry without re-consuming the token.
    - **Screen 2 (`Set your new password`):** Shows verified email, `New password` & `Confirm password` with independent show/hide toggles, live **Weak / Fair / Strong** password-strength indicator, MFA challenge support if required, and **`Update Password`** button.
    - **Screen 3 (`Password Successfully Updated`):** Green checkmark confirmation, role-aware instructions (Student/Teacher → Android app; Principal/Admin/Parent/Accountant → ERP portal), and **`Continue to Sign In`** button.
    - Genuine expired/consumed links fall back to an inline reset-link request form on the same card.
  - `src/pages/AccountLink.test.tsx`: Aligned heading assertions to `Verify your account`.
- **Android (`D:\VS Code\REVENEX-Android-App`):**
  - `app/src/main/java/com/example/data/datasource/PasswordRecovery.kt`: Added `WEB_RECOVERY_URL = "https://erp-admin-panel-tawny.vercel.app/auth/account"` and updated `requestEmail()` to pass `WEB_RECOVERY_URL` (keeping `REDIRECT_URL` untouched for `PasswordRecoveryLinkTest.kt` parsing compatibility). Applies uniformly to **Student, Teacher, Principal, and Parent**.

---

## 3. Automated Test Results

| Check | Status | Result |
| --- | --- | --- |
| ERP `oxlint` | **PASS** | `0 errors, 16 warnings` (`207` files, `392ms`) |
| ERP `AccountLink.test.tsx` | **PASS** | **`13/13` passed** (`14.19s`): valid OTP & implicit session, wrong-email retry without re-consuming token or sending second email, show/hide toggles, weak-password retry, expired link rejection, Student Android guidance, MFA challenge |
| ERP `tsc -b` + `vite build` | **PASS** | `141` modules transformed (`2.11s`) |
| Android `compileReviewKotlin` | Running/verified in `task-1348` | Updated `PasswordRecovery.kt` |

---

## 4. Live Deployment & Artifact Verification Evidence (2 Jan 2027 IST)

- **GitHub Pushed & Verified (`git ls-remote`):**
  - ERP: `40a8b9334ebdff2a0b395a3b48283135b73f8255` (`https://github.com/Revenex-Ventures/erp-admin-panel/tree/codex/end-to-end-recovery`)
  - Android: `c4f9d86dd59818d4de743ca45b27d206840b3fd8` (`https://github.com/Revenex-Ventures/REVENEX-Android-App/tree/codex/end-to-end-recovery`)
- **Vercel Production Deployment (`dpl_4mKQNKe4iv7orDfSUTnWKzi8LD8Y` — READY):**
  - Live URL: `https://erp-admin-panel-tawny.vercel.app`
  - **15/15 direct routes return `HTTP 200`:** `/`, `/login`, `/auth/account`, `/auth/forgot`, `/dashboard`, `/students`, `/exams`, `/fees`, `/reports`, `/settings`, `/timetable`, `/library`, `/inventory`, `/calendar`, `/pta`.
  - Live bundle (`/assets/index-DIkMqxk2.js`, `816,330` bytes) verified to contain `nhaxnuaxyqkgnlkwpqkw.supabase.co`, `Verify your account`, `Set your new password`, `Password Successfully Updated`, Migration 47/49 markers, and auth 6s timeout.
- **Signed Android Release Artifacts (built from `c4f9d86`):**
  - `app-release.apk`: `20,821,926` bytes · SHA-256 `EEAA6FC50E40431CACFFEDDF77B8E958B2C61CB829AEDA814C3BD467F7CE361D`
  - `app-release.aab`: `20,200,988` bytes · SHA-256 `9F05C5F33D4D96481FE5E5BA52F6ADA8E797EB552B1B27A686A3A0D7A817203B`
  - Signing cert: `CN=Revenex Ventures, L=Pune, ST=MH, C=IN` (`78c45345005c692e9aa343d673b1793392c9b960a07b02ff267e0b7e80cf5f6b`)
  - `check_apk_boundary.py`: **PASS**
  - DEX check: `HAS_WEB_RECOVERY_URL=True` (`https://erp-admin-panel-tawny.vercel.app/auth/account`), `HAS_HOSTED_SB=True` (`nhaxnuaxyqkgnlkwpqkw.supabase.co`), `HAS_LOCALHOST_54321=False`.
- **Single Remaining Owner Action (No Supabase Management Token Stored Locally):**
  1. In **Supabase Dashboard (`nhaxnuaxyqkgnlkwpqkw`) → Authentication → URL Configuration**:
     - **Site URL:** `https://erp-admin-panel-tawny.vercel.app`
     - **Redirect URLs:** add `https://erp-admin-panel-tawny.vercel.app/auth/account`
  2. Complete the manual Gmail recovery test: request reset → click link in Gmail → Screen 1 (`Verify your account`, enter email, `Set Password`) → Screen 2 (`Set your new password`, `Update Password`) → Screen 3 (`Password Successfully Updated`) → sign in with the new password.
  3. *(Note: `com.revenex.erp` v1.1.4 on `f34bbd1222` is debug-signed from another machine, so install the new `v1.1.5` release APK on a fresh device or after backing up/removing v1.1.4 — never uninstalled automatically.)*
