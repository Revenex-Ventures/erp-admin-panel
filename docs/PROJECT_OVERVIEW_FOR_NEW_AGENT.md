# Revenex School ERP — Complete Zero-Context Project Overview

**Prepared:** 1 January 2027 IST  
**Purpose:** Give any new engineer, reviewer, or AI agent — starting with **0% prior knowledge** — the complete truth about what Revenex is, how it is built, every feature inside it, what is verified and working, what is failing or missing, and exactly what to do next.

> **Security Note:** This document contains **zero** passwords, API keys, service-role keys, tokens, signing secrets, or personal emails.

---

## 1. What Is Revenex? (Plain English)

**Revenex** is a **multi-school ERP (Enterprise Resource Planning) platform** built for Indian K–12 schools. One school platform serves **six user roles** across **two connected apps** sharing a **single Supabase backend**:

| App | Users | What It Does |
| --- | --- | --- |
| **Web Admin Panel** (`erp-admin-panel`, React/Vite) | **Principal, Admin, Accountant, Parent** *(Teacher & Student are Android-only)* | Back-office school management: admissions, faculty, login accounts, classes/sections/subjects, Admin-only timetable, fee structures, counter billing, scholarships, expenses, next-year fee drafts, exam/result publication config, notices, leave approvals, manual attendance, library, inventory, transport, calendar, PTA, documents, reports & CSV exports, school settings. |
| **Android Mobile App** (`REVENEX-Android-App`, Kotlin/Compose) | **Principal, Teacher, Student, Parent** | Daily school operations: role dashboards, manual roll-call attendance, homework & assignment submissions/feedback, marks entry & published results, report card PDF generation & download, timetable, fee invoices & Razorpay Test Mode checkout/payment history/partial-refund breakdown, leave requests, notices & in-app Inbox notifications, school profiles. |

### Who Should It Be Given To?
- **Schools / School Trusts** (Principal, Admin, Accountant) managing admissions, academics, attendance, fees, and staff.
- **Teachers, Students, and Parents** using the Android app (and Parent web portal) for day-to-day school updates.
- **NOT** ready for live paying schools yet (see Section 7 for exact open release gates).

---

## 2. System Architecture

```text
  [Android App — Kotlin/Compose]          [Web Admin Panel — React 19/TS/Vite]
     com.revenex.erp (v1.1.5)                  erp-admin-panel-tawny.vercel.app
                 \                                          /
                  \----------> Supabase Backend <----------/
                       (PostgreSQL + RLS + RPCs + Auth
                         + Storage + Realtime + Edge)
                        Hosted: nhaxnuaxyqkgnlkwpqkw
                        Local:  127.0.0.1:54321 (Docker)
                                 |
          +----------------------+----------------------+
          |                                             |
   Razorpay Test Mode                              Resend Email
   (razorpay-payments Edge Fn)                     (mail.revenex.in)
```

### Repositories & Current Branch
Both repositories are **intentionally PUBLIC** on GitHub.

| Repo | Local Path | Branch | Local HEAD (unpushed) | Remote Repo |
| --- | --- | --- | --- | --- |
| **ERP Web + DB Migrations** | `D:\VS Code\erp-admin-panel` | `codex/end-to-end-recovery` | `8b7e53f` | `https://github.com/Revenex-Ventures/erp-admin-panel` |
| **Android App + Edge Fns** | `D:\VS Code\REVENEX-Android-App` | `codex/end-to-end-recovery` | `414d71f` | `https://github.com/Revenex-Ventures/REVENEX-Android-App` |

*(No push, merge into `main`, production deploy, or hosted DB migration has been executed for these latest commits.)*

### Environments
- **Isolated Local Stack:**
  - Supabase API: `http://127.0.0.1:54321` (WSL Ubuntu Docker, `revenex-acceptance-local`)
  - Local Mailpit: `http://127.0.0.1:54324`
  - Local ERP Web: `http://127.0.0.1:3000` (started via `scripts/start-revenex-local.ps1`)
  - Synthetic school: `RVXTEST` (`revenex_acceptance`, session `revenex_acceptance_2026`)
  - Local side-by-side Android test app: `com.revenex.erp.acceptance` (`adb reverse tcp:54321`)
- **Hosted Production / Cloud:**
  - Hosted Supabase project: `nhaxnuaxyqkgnlkwpqkw` (`revenex-erp-demo`)
  - Vercel production URL: `https://erp-admin-panel-tawny.vercel.app/` *(currently serving OLD commit `322f9a1` — 63+ commits behind!)*
  - Vercel preview URL: `https://erp-admin-panel-aoonugzzo-revenex-ventures-projects.vercel.app/`

---

## 3. Complete Feature Inventory (What Is Inside)

### Implemented & In Scope
1. **Authentication & RBAC:** Email/password + School Code/Login ID sign-in, session persistence, logout, server-side account provisioning/reset/deactivation (`admin-accounts` Edge Function), immediate deactivation cutoff (Migration 0017), multi-school tenant isolation via PostgreSQL RLS, Principal MFA/AAL2 on production (demo bypass strictly isolated to local `revenex-acceptance-local`).
2. **School Onboarding (Migration 45):** `submit_school_onboarding` → independent operator `review_school_onboarding` → `activate_school_onboarding` (calls `provision_school`, writes audit log; self-approval blocked).
3. **Admissions, Students, Faculty & Parent Links:** Student enrollment, editing, profiles, faculty records, class/section/subject assignments, parent-to-student linking.
4. **Manual Attendance:** Same row shape across Android and ERP so roll calls saved in either appear in both without duplicates; attendance calendar & monthly totals.
5. **Academics & Report Cards (Migration 49):** Homework creation, student submissions, teacher feedback; exam & `result_publication_scopes` configuration in ERP UI (`/exams`, no manual SQL needed); Teacher marks (`DRAFT` → `SUBMITTED`) → authorized `publish_result_batch`; Student & linked Parent result visibility; Report Card PDF generation & download.
6. **Admin-Only Timetable (Migration 50):** Restrictive RLS policies allow **only `ADMIN`** to create/edit/move/delete slots (Principal & Teacher are read-only; Student & Parent view relevant slots); `timetable_conflict` trigger blocks overlapping teacher or section periods.
7. **Fees, Payments, Refunds & Billing:** Fee structures, counter billing (cash credits immediately; cheques pending until cleared), Razorpay Test Mode checkout & server-side verification, partial-refund display (`Original payment`, `Refunded`, `Net paid`, `Outstanding`), receipts & payment history (`REFUNDED` rows shown as `-₹1`).
8. **Scholarships:** Independently reviewed workflow (`configure_scholarship_procedure`, `request_scholarship`, `review_scholarship`, `award_scholarship`), idempotent award (no double discount), no fake payment rows, guard blocking direct browser overrides.
9. **Expenses (Migration 48):** Bookkeeping records validated against **`Asia/Kolkata` (IST)** date instead of UTC.
10. **Library & Inventory (Migration 47):** `library_loans` & `inventory_assignments` tables with atomic RPCs (`issue_library_book`, `return_library_book`, `assign_inventory_asset`, `return_inventory_asset`), over-assignment/delete guards.
11. **Notices, Leave & In-App Notifications:** Audience-targeted notices (`All School`, `Students`, `Guardians`, `Teachers`, `Class`), leave requests & approvals, per-recipient read/unread Inbox notifications with localized IST timestamps.
12. **Operations:** Calendar events, PTA members & meetings, school settings, documents, next-year fee drafts (publishing intentionally disabled in UI until approved), activity audit logs, reports & **3 CSV exports** (`attendance-by-section.csv`, `report-card.csv`, `fee-collection-by-class.csv`).

### Intentionally Excluded (Out of Scope)
- **Firebase push notifications** *(code hooks exist for future opt-in, excluded from current release; in-app notifications work without Firebase)*
- **QR attendance & printed QR ID cards** *(manual attendance is active instead)*
- **Transport improvements** *(existing basic routes CRUD works and is preserved)*
- **Unrequested UI redesigns** *(Isha Singh's approved Android UI `7b6b795` and the ERP design must stay visually identical)*
- **Razorpay Live Mode / real money** *(Test Mode only until final launch)*

---

## 4. Current Position — What Is COMPLETED & VERIFIED

| Area | Status | Exact Evidence |
| --- | --- | --- |
| **ERP Code Quality & Build** | **PASS** | `oxlint` **0 errors** (16 warnings, 207 files), `tsc -b` **0 errors**, `vite build` **141 modules** |
| **ERP Automated Unit/Component Tests** | **PASS** | **Vitest 21/21 files, 101/101 tests** (`TimetableAdmin.test.tsx`, `reconnect.test.tsx`, `AccountLink.test.tsx`, `Onboarding.test.tsx`, etc.) |
| **Local Vercel SPA Rewrite (`vercel.json`)** | **PASS** | Excludes `/api/**` & static assets; `validation/vercel_routes.test.mjs` **2/2** (38 routes + 4 fallbacks); Chromium direct nav + reload **12/12** |
| **All 3 Reports CSV Exports** | **PASS** | Real Chromium downloads cross-checked directly against PostgreSQL: `attendance-by-section.csv` (`10-A,6,6,100`), `report-card.csv` (`AcceptanceTerm,Mathematics,88,100,Published`), `fee-collection-by-class.csv` (`10-A,10100.00,5099.00,5001.00,50`) |
| **ERP Live Browser CRUD** | **PASS** | Calendar, Transport, PTA (members & meetings), School Settings, Library (Mig 47), Inventory (Mig 47), Expense (Mig 48), Exams scope config (Mig 49), Timetable role gate (Mig 50: `ADMIN` sees `Edit timetable`, `PRINCIPAL` read-only) |
| **Principal → Parent Notice & Reload** | **PASS** | Two separate Chromium sessions **5/5**: create → Parent sees → hard reload persists → Principal edits → Parent reload sees edit |
| **Academic Publication (`AcceptanceTerm`)** | **PASS** | 4/4 `Mathematics` marks published via authorized workflow (`88`, `76`, `82`, `91`); Student & Parent see only `88/100` |
| **Scholarship E2E (`₹5,000 − ₹1,000 = ₹4,000`)** | **PASS (DB)** | Student denied, over-fee rejected, `paidAmount=0` (no fake payment), retry idempotent |
| **Fresh-School Onboarding (Mig 45 + 49)** | **PASS (DB)** | `school_onboarding.test.mjs` PASS + full fresh-school script **9/9** (self-approval denied, audit log, bidirectional tenant isolation) |
| **Backend Contract Suites** | **PASS** | `admin_timetable.test.mjs`, `homework_sync.test.mjs`, `communication.test.mjs`, `payment_receipt_parent.test.mjs`, `revenex_sync_check.sql` (local) |
| **Local `admin@revenex.test` Password Reset** | **PASS** | Reset via official Auth Admin API `updateUserById` (`HTTP 200`); verified login, refresh, logout, fresh re-login |
| **Android Physical Device (`f34bbd1222`, `0df674c`)** | **PASS (7/7 core)** | Partial-refund dialog (`₹5,000 / -₹1 / ₹4,999 / ₹1`), `-₹1` history, IST Inbox timestamps, `88/100` Results, Report Card PDF chooser, `1 CLASS`, Parent `Grade A2`, **0 crashes** |
| **Android Latest Fixes (`d3f4492`, `414d71f`)** | **PASS (compiled)** | `OffsetDateTime.parse` in `shortSchoolTimestamp` (fixes Parent Dashboard raw ISO timestamps) + `ConnectivityManager.NetworkCallback` (`compileReviewKotlin` **BUILD SUCCESSFUL**) |
| **Razorpay Test Mode API** | **PASS (API/HMAC)** | Live `GET/POST /v1/orders` created Test Mode order `order_UIld6ba0e1hPQx` (`100` paise INR) + HMAC checks **4/4** |
| **Resend External Email** | **PASS (send accepted)** | Live send returned `HTTP 200` (`id=01a2cef1-5f5c-78f4-9aec-e1cfb931f707`, `from_domain=mail.revenex.in`) |
| **Hosted Supabase Health & Edge CORS** | **PASS (read-only)** | `GoTrue v2.201.0` `HTTP 200`; all 8 Edge Functions deployed; CORS `HTTP 204` for Vercel production origin |

---

## 5. What Is FAILING Right Now (Known Issues)

1. **Live Production Website 404s (`https://erp-admin-panel-tawny.vercel.app/`):**
   - `/` returns `HTTP 200`, **but `/login`, `/reports`, `/exams`, and 24 other direct routes return `HTTP 404`**.
   - **Cause:** Vercel production is still running old `main` commit `322f9a1` (which has **no `vercel.json`**). Local `8b7e53f` fixes this completely.
2. **Hosted Supabase Schema Drift (`nhaxnuaxyqkgnlkwpqkw`):**
   - Read-only inspection confirmed **migrations `45`, `46`, `47`, `48`, `49`, and `50` are ALL missing on hosted production**:
     - `45`: `school_onboarding_requests` table & 3 RPCs missing
     - `46`: `payment_orders_read` lacks linked-child `own_student` clause
     - `47`: `library_loans` & `inventory_assignments` tables & 4 RPCs missing
     - `48`: `save_expense` still checks UTC `current_date` instead of `Asia/Kolkata`
     - `49`: `configure_result_publication_scope` RPC missing
     - `50`: 3 restrictive `ADMIN` timetable policies & `timetable_conflict` trigger missing
3. **Android Release APK/AAB Lag Behind `414d71f`:**
   - Current signed `app-release.apk` / `app-release.aab` were built at `07:53` (before `414d71f` `NetworkCallback` was added). Needs one clean `assembleRelease bundleRelease` rebuild.
4. **Physical Phone Final Spot-Check Still Pending on `414d71f`:**
   - Opening the generated report card **PDF contents inside a viewer** (not just the chooser), verifying **Parent Dashboard IST timestamps (`d3f4492`)**, and a **non-masked offline/reconnect test** with `414d71f`.

---

## 6. Release Artifacts & Signing Info

- **Upload Keystore (stored safely OUTSIDE both repos):** `%LOCALAPPDATA%\Revenex\signing\revenex-upload-key.jks` (`CN=Revenex Ventures, L=Pune, ST=MH, C=IN`, alias `upload`, valid until `19 May 2054`, SHA-256 `78:C4:53:45:00:5C:69:2E:9A:A3:43:D6:73:B1:79:33:92:C9:B9:60:A0:7B:02:FF:26:7E:0B:7E:80:CF:5F:6B`).
- **Signed Release APK** (`app-release.apk`, `20,821,926` B, SHA-256 `8C5441C9DBE52D5956BDBA7FC220B57FC24ED510B571BFFD98F8157719EED7D9`) — `v1.1.5`, `versionCode=7`, hosted Supabase URL, `check_apk_boundary.py` **PASS**. *(Note: old `v1.1.4` on the phone was debug-signed on another machine, so `v1.1.5` installs cleanly as a fresh app, not an in-place update.)*
- **Signed Release AAB** (`app-release.aab`, `20,198,776` B, SHA-256 `032A31517F080C0C30EE9F1B001B0059A93E698FA8ED9B8A538AFCBBBB94B7D5`).
- **Acceptance APK** (`app-review.apk`, `29,559,333` B, SHA-256 `80A1F23FF45E30E243B5EDB8F134AD786BCF7D1DED18E762AA3E3B2F69E6EDE4`) — includes `414d71f`.

---

## 7. Exact Remaining Steps to Ship (Ordered)

1. **GitHub Push:** Push `codex/end-to-end-recovery` in both repos (`8b7e53f` ERP, `414d71f` Android) after owner approval.
2. **Hosted Supabase Backup & Migrations `45`–`50`:** Follow `docs/HOSTED_MIGRATION_45_50_DEPLOYMENT_PACKAGE.md` (take backup, capture old `payment_orders_read` & `save_expense` defs, apply `45`→`50`, run `validation/revenex_sync_check.sql`).
3. **Vercel Production Deploy:** Deploy `8b7e53f` to `https://erp-admin-panel-tawny.vercel.app/` and confirm `/login`, `/reports`, `/exams` return `HTTP 200`.
4. **Rebuild Signed Android `app-release.apk` & `app-release.aab`** on `414d71f` so `NetworkCallback` is included.
5. **Final Physical Spot-Check (`f34bbd1222`):** Install `app-review.apk` (`414d71f`), verify rendered PDF pages in a viewer, Parent Dashboard IST timestamps, and offline/reconnect recovery.
6. **Owner Provider Checks:** Confirm Razorpay Test Mode webhook URL (`https://nhaxnuaxyqkgnlkwpqkw.supabase.co/functions/v1/razorpay-payments`, events `payment.captured`, `payment.failed`) and Resend inbox delivery.

---

## 8. Key Rules (Do Not Break)
- **Never** commit `.env.local`, passwords, API keys, service-role keys, or `.jks`/`.keystore` files.
- **Never** redesign Isha's approved Android UI (`7b6b795`) or the ERP UI.
- **Never** modify `paidAmount` or `transactions` directly from the ERP Fees page (`protect_fee_payments()` enforces server-only payment truth).
- **Never** reset or replay all migrations against hosted production; apply only reviewed forward migrations (`45`→`50`) after a backup.
- **Never** enable Razorpay Live Mode during testing.
- **Always** verify `mCurrentFocus` matches `com.revenex.erp.acceptance` before any automated `adb input` command.

---

## 9. Copy-Paste Brief for Your Next Agent

> Revenex is a multi-school ERP (React/Vite Web Admin + Kotlin/Compose Android + Supabase PostgreSQL/RLS/Edge). Both public repos are clean locally on branch `codex/end-to-end-recovery` (ERP HEAD `8b7e53f`, Android HEAD `414d71f`). All local tests pass (Vitest 101/101, `oxlint` 0 errors, `vite build`, 3/3 Reports CSVs, 5/5 two-browser Parent notice reload, Scholarship E2E, Mig 45–50 local suites, Android `0df674c` 7/7 physical checks + `414d71f` compile PASS). The exact remaining release items are: (1) push `codex/end-to-end-recovery` in both repos, (2) backup hosted Supabase `nhaxnuaxyqkgnlkwpqkw` and apply migrations `45`–`50` per `docs/HOSTED_MIGRATION_45_50_DEPLOYMENT_PACKAGE.md`, (3) redeploy Vercel `erp-admin-panel-tawny.vercel.app` from `8b7e53f` to fix live 404s on `/login`, `/reports`, `/exams`, (4) rebuild signed `app-release.apk/.aab` from `414d71f`, (5) finish final phone spot-check (PDF viewer pages, Parent IST timestamps, offline reconnect), and (6) confirm Razorpay Test Mode webhook & Resend inbox receipt. Firebase push, QR attendance, and Transport improvements are excluded. Read `docs/PROJECT_OVERVIEW_FOR_NEW_AGENT.md` first and give me the exact step-by-step execution prompt.
