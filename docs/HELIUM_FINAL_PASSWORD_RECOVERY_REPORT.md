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

## 4. Exact Production Steps Remaining (Owner Approval Required)

1. **Supabase Dashboard (`nhaxnuaxyqkgnlkwpqkw`) → Authentication → URL Configuration:**
   - **Site URL:** `https://erp-admin-panel-tawny.vercel.app`
   - **Redirect URLs:** add `https://erp-admin-panel-tawny.vercel.app/auth/account` (and optionally `https://erp-admin-panel-tawny.vercel.app/**` for previews if desired).
2. **Deploy latest ERP HEAD to Vercel** (`https://erp-admin-panel-tawny.vercel.app/`) so `/login` and `/auth/account` return `HTTP 200` and serve the 3-screen `AccountLink` flow.
3. **Rebuild signed Android release APK/AAB** including the updated `PasswordRecovery.kt` (`WEB_RECOVERY_URL`) and `414d71f` `NetworkCallback`.
4. **Live Gmail end-to-end acceptance:** After steps 1–2, request one fresh reset email, click the link in Gmail, enter registered email → `Set Password` → `New Password` / `Confirm Password` → `Update Password` → `Password Successfully Updated` → sign in with the new password on ERP or Android (confirming old password is rejected and all school records remain intact).
