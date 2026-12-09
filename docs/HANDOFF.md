# Revenex ERP — Comprehensive Project & Agent Handoff

> **Target Audience:** Incoming Developers & Autonomous AI Agents  
> **Status:** Local Prototype & Pre-Deployment Staging  
> **Date:** November 2026  
> **Repositories in Scope:**
> 1. **Web Admin Panel:** `D:\VS Code\erp-admin-panel` (Branch: `main`)
> 2. **Android Application:** `D:\VS Code\Revenex Android` (Branch: `codex/project-review-2026-10-29`)
> 3. **Shared Backend:** Supabase (PostgreSQL 14+, PostgREST, GoTrue Auth, Storage, Edge Functions)

---

## 1. Executive Summary & Architecture

The **Revenex ERP Admin Panel** is a desktop web workspace tailored for school ERP administrators (Principal and Administrative Staff). It sits directly atop the **same Supabase backend** used by the Revenex Android School App (used by teachers, parents, and students).

### Key Responsibilities Separation
- **Web Admin Panel Owns:** School configuration, admissions & roster setup, class/section structure, staff accounts & profiles, fee structures, office counter fee collection (cash/cheque), expense tracking, next-year fee drafts, school-wide circulars/notices, administrative leave approvals, PTA management, library catalog, physical inventory, transport routing, and aggregate oversight reports.
- **Android App Owns:** Teacher roll-call attendance, homework assignment & submissions, examination marks entry, parent notifications, student ID scanning/RFID, and student/parent fee payments (via Razorpay).
- **Hard Deliberate Boundaries:**
  1. **Online Payments:** The admin panel **never** records or edits online payment transactions or `paidAmount`. The payment gateway server is the single source of payment truth (`erp_private.protect_fee_payments()` rejects updates).
  2. **Next-Year Fees:** Fee publishing is **strictly gated** in the UI until academic workflows are approved. Drafts are not live bills.
  3. **Strict UI Invariance:** Hand-rolled custom design system (`src/theme.css` + `src/components/ui.tsx`). **No third-party UI component libraries (Tailwind, MUI, etc.) are allowed.**

```
[ Web Admin Panel (React 19 / Vite 8) ]       [ Android App (Kotlin / Compose) ]
                  │                                            │
                  └───► [ src/api.ts ]                         │
                               │                               │
                               ▼                               ▼
                 ┌───────────────────────────────────────────────┐
                 │          Shared Supabase Backend              │
                 │  - PostgreSQL 14+ with Multi-tenant RLS       │
                 │  - Hardened RPCs (save_roll_call, etc.)       │
                 │  - Deno Edge Function (admin-accounts)        │
                 └───────────────────────────────────────────────┘
```

---

## 2. Completed Work Inventory

### 2.1 Web Admin Panel Frontend (32 Screens)
All screens are implemented, wired to `src/api.ts`, and routed via `src/App.tsx` and `src/modules.ts`:
- **Core & Management:** `Dashboard` (`/`), `Admissions` (`/admissions`), `Attendance` (`/attendance`), `Faculty` (`/faculty`), `Accounts & Access` (`/accounts`), `School Profile` (`/school`), `School Structure` (`/structure`), `Settings` (`/settings`).
- **Fees & Finance:** `Fee Setup` (`/fees`), `Counter Billing` (`/counter-billing`), `Receipts & Ledgers` (`/receipts`), `Next-Year Fee Drafts` (`/next-year-fees`), `Expenses` (`/expenses`), `Scholarships` (`/scholarships`).
- **Academic & Operations:** `Timetable` (`/timetable`), `Assignments View` (`/assignments`), `Study Materials` (`/materials`), `Exams & Marks` (`/exams`), `Academic Calendar` (`/calendar`), `Notices & Circulars` (`/notices`), `Notifications` (`/notifications`), `Leaves & Approvals` (`/approvals`).
- **Campus & Logistics:** `Library` (`/library`), `Inventory` (`/inventory`), `Transport & Buses` (`/transport`), `Document Registry` (`/documents`), `Parent Links` (`/parent-links`), `PTA Records` (`/pta`), `Activity & Audit Log` (`/activity`), `Reports & Analytics` (`/reports`), `Module Directory` (`/modules`), `Login` (`/login`).

### 2.2 Shared Supabase Backend & Database Migrations
Both migration streams execute in natural timestamp order without renaming:
1. **Android Core Migrations (24 Files):**
   - Timestamped `202610...` (`0001_initial_schema.sql` through `0024_auth_role_verification.sql`).
   - Define multi-tenant RLS, strict permission masks, attendance optimistic concurrency (`save_roll_call`), notice publication RPCs (`write_notice`), leave decision RPCs (`decide_leave`), and offline counter collections.
2. **Admin Panel Migrations (10 Files):**
   - Timestamped `202611...` (`202611180009_admin_panel.sql` through `202611200018_admin_hardening.sql`).
   - Add staff management policies, `erp_private.protect_fee_payments()` triggers, counter billing tables, next-year fee draft schemas, expense tracking, school settings key-value store, PTA meetings/members tables, delete-aware audit trail, and session deactivation cut-offs.

### 2.3 Edge Functions
- `supabase/functions/admin-accounts/`:
  - Secure server-side user provisioning, password reset, and staff/parent deactivation using the Supabase Service Role key (which never leaves the function).
  - Enforces tenant isolation, prevents self-deactivation, and prevents deactivating the school's last administrator.
  - Tested with 15 assertion tests via Node test runner (`core.test.mjs`).

### 2.4 Local Mock Backend
- `mock/supabase.mjs` (runs on port `9999`):
  - In-memory mock server implementing Supabase REST endpoints, PostgREST filtering, Auth token signing, and custom RPC handlers (`save_roll_call`, `record_offline_payment`, `create_admin_account`).
  - Pre-seeded with realistic synthetic test fixtures (`mock/fixtures.json`).

---

## 3. Recent Reconciliation & Verified Compatibility Fixes

During the recent backend reconciliation audit between the Android and Admin codebases, critical incompatibilities were identified and resolved:

### A. Attendance Contract Reconciliation (Resolved)
- **Problem:** Android migration `0017` had revoked direct `INSERT`/`UPDATE` grants on `public.attendance`. The admin panel was attempting direct upserts, throwing PostgreSQL error `42501 (permission denied)`.
- **Solution Implemented:**
  - Migrated `src/api.ts` (`saveAttendance`) to invoke the official RPC `public.save_roll_call`.
  - Added optimistic concurrency support with `expected_version` tracking in `src/pages/Attendance.tsx` and `src/types.ts`.
  - Enforced full roster requirement (all students in section must be submitted).
  - Protected historical records: past and future dates are rendered read-only in accordance with Indian Standard Time (`Asia/Kolkata`).
  - Added full RPC mock handler in `mock/supabase.mjs`.
  - Verified with 8 standalone tests in `validation/attendance_rpc.test.mjs`.

### B. Audit Trail & Leave Decision Conflict Identified
- **Finding:** Admin migration `0009` introduced `public.review_leave`, while Android migration `0010` already provided `public.decide_leave`.
- **Finding:** Migration `0019` introduced an automated audit trigger on leave updates. Using `review_leave` created redundant dual audit entries.
- **Action Required:** Next phase will standardize all leave actions on `decide_leave`.

### C. Notice Publication Contract Identified
- **Finding:** Direct writes to `public.notices` are revoked by Android migration `0018`.
- **Action Required:** `src/api.ts` must call `public.write_notice(...)` RPC instead of direct table upserts.

---

## 4. Verification Evidence & Test Status

All suites pass locally with **0 errors**:

| Test Suite / Command | Scope / Description | Exit Code | Result |
| :--- | :--- | :--- | :--- |
| `node validation/attendance_rpc.test.mjs` | Verifies `save_roll_call` RPC, permissions, version concurrency, and historical lock | **0** | **8 / 8 tests passed** |
| `node validation/reconcile_test.mjs` | Executes 24 Android + 10 Admin migrations on in-memory PostgreSQL (PGlite) | **0** | **10 / 10 assertions passed** |
| `node --test supabase/functions/admin-accounts/core.test.mjs` | Unit tests for Edge Function auth, tenant isolation, and deactivation rules | **0** | **15 / 15 tests passed** |
| `npm test` (in `Revenex Android/supabase/tests`) | Full Android backend test suite against PostgreSQL & Edge checks | **0** | **238 checks passed** |
| `npm run lint` | Oxlint fast static analysis over all 50 panel files | **0** | **0 errors** (16 lint warnings) |
| `npm run build` | Full TypeScript compiler (`tsc -b`) and Vite production bundle generation | **0** | **Success** (3.51s build time) |

---

## 5. What We Are Planning to Build Next (Roadmap)

The project is structured into sequential, reviewable steps. **Incoming agents must execute these in order:**

### Step 1: School Notices Backend Refactor
- **Target:** `src/api.ts` (`saveNotice`) and `src/pages/Notices.tsx`.
- **Task:**
  1. Replace direct `supabase.from('notices').upsert` with the database RPC `public.write_notice(p_id, p_title, p_content, p_category, p_audience, p_section_id, p_expected_version)`.
  2. Map audience categories cleanly between Admin UI (`All School`, `Teachers`, `Students`, `Guardians`, `Class`) and database enums.
  3. Update `mock/supabase.mjs` to simulate `write_notice`.
  4. Verify with assertion tests that unprivileged users cannot publish and version mismatches are caught.

### Step 2: Leave Approvals Consolidation
- **Target:** `src/api.ts` (`reviewLeave`) and `src/pages/Leaves.tsx`.
- **Task:**
  1. Standardize on the official Android RPC `public.decide_leave(p_request_id, p_decision, p_notes)`.
  2. Deprecate `public.review_leave` to prevent duplicate audit row generation.
  3. Validate that exactly 1 audit row is logged on leave approval/rejection.

### Step 3: Production Admin Authentication & MFA
- **Target:** `src/pages/Login.tsx`, `src/auth.tsx`, and backend auth hooks.
- **Task:**
  1. Replace simple email/password sign-in with **Google OAuth (Sign in with Google)**.
  2. Implement Supabase TOTP MFA challenge (`supabase.auth.mfa.challenge`) before granting admin session.
  3. Enforce server-side role and membership validation in auth state changes (moving beyond client-side routing gates).

### Step 4: Next-Year Fee Publish Workflow & Validation
- **Target:** `src/pages/NextYearFees.tsx` and fee migration validation.
- **Task:**
  1. Maintain the current publish gate until formal approval workflow is satisfied.
  2. Build dry-run conflict check: verify draft heads, student roll-overs, and discount exclusions before publishing.
  3. Design atomic roll-over RPC to activate drafts for new academic sessions.

### Step 5: Hosted Supabase Deployment & Cross-Verification
- **Target:** Staging Supabase project.
- **Task:**
  1. Run migrations `0001`–`0024` followed by `202611180009`–`202611200018`.
  2. Deploy `admin-accounts` edge function to Deno hosting.
  3. Perform bidirectional end-to-end testing: verify data marked in Web Admin (attendance, notices) reflects immediately in the Android app UI.

---

## 6. Critical Rules & Guardrails for Developers & Agents

1. **Do NOT Modify the Approved UI:** Keep all styles, fonts (Inter/Fraunces), colors, padding, CSS tokens, and layout intact.
2. **Do NOT Run Hosted Mutations Without Explicit Direction:** No hosted database migrations, live seed resets, or production token generations.
3. **Data Access Through `src/api.ts` Only:** Screens must remain purely presentational and never construct raw Supabase queries or direct table RPCs.
4. **Preserve Android Compatibility:** All shared tables (`attendance`, `notices`, `leave_requests`, `fee_records`) must strictly follow the schema and RPC contracts defined in the Android migrations.
5. **Lint & Test Before Completion:** Always ensure `npm run lint`, `npm run build`, and all `validation/*.test.mjs` suites pass with exit code `0`.
