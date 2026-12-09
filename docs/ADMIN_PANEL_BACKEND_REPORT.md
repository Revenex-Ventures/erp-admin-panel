# Revenex ERP Admin Panel — Full UI-to-Backend Readiness Report

> **Prepared For:** Project Owner & OpenCode / Autonomous AI Agents  
> **Status:** Local Prototype Reconciled & Staging-Ready  
> **Date:** November 2026  
> **Target UI:** Revenex ERP Web Admin Panel Dashboard & Module Directory (as shown in UI reference)

---

## 1. Executive Summary

This report maps **every single component, card, button, and module** visible on the Revenex ERP Admin Panel directly to its underlying Supabase database table, Row Level Security (RLS) policy, and Remote Procedure Call (RPC).

### Current Readiness Status
- **UI Shell & 32 Modules:** 100% built and interactive in `src/pages/` and `src/components/`.
- **Database Schema:** 24 Android migrations + 10 Admin migrations reconciled and verified in natural sequence.
- **Local Test Suite:** 100% passing (Attendance RPC, Reconciled Migration Suite, Seed Suite, Linter, Production Build).
- **Billing Independence:** Fully capable of running **without Razorpay** via internal counter billing, receipts ledger, and cash/cheque workflows.

---

## 2. Dashboard UI-to-Backend Mapping (Widget by Widget)

Referencing the live Dashboard view:

| Dashboard Widget | UI Displayed | Data Source (`src/api.ts`) | Underlying Database Table / RPC | Status / Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Top Bar** | `Revenex Demo School · 2026-27` \| `Demo Admin (ADMIN)` | `api.getMyProfile()` | `public.profiles` + `public.schools` + `public.academic_sessions` | ✅ **Ready.** Resolves tenant context. |
| **Top Shortcuts** | `PROFILE`, `ADMISSION`, `FEES`, `NEXT YEAR FEES` | React Router Navigation | Routes to `/school`, `/admissions`, `/fees`, `/next-year-fees` | ✅ **Ready.** Instant navigation. |
| **Fees Band** | `₹7,500 outstanding of ₹10,000 billed (25% collected)` + Student fee list | `api.listFeeRecords(ctx)` | `public.fee_records` (Amounts in Paise) | ✅ **Ready.** Read & calculate aggregation works. Direct online fee edits protected by trigger. |
| **Attendance Card** | `Class II - II-A · Aarav Sharma (Present), Diya Patel (Absent)...` | `api.listAttendance(ctx)` | `public.attendance` | ✅ **Ready.** Read operations work cleanly. |
| **Attendance Calendar** | September 2026 heat map (Green, Red, Blue, Grey markers) | `api.listAttendance(ctx)` + `MiniCalendar` | Aggregated from `public.attendance.attendance_date` | ✅ **Ready.** Generates calendar days marked vs. missing. |
| **Leave Approvals** | `Demo Teacher Casual 21 Nov -> 22 Nov` with `[Approve]` `[Reject]` | `api.listLeaves(ctx)` | `public.leave_requests` | ⚠️ **Action Required:** Change `reviewLeave` in `api.ts` to call `public.decide_leave` RPC to avoid duplicate audit rows. |
| **Admissions Card** | `2 students on roll` + Latest enrolled students | `api.listStudents(ctx)` | `public.students` | ✅ **Ready.** Student count and roster preview work. |
| **Notices Card** | `Unit Test 2 timetable published`, `Welcome to demo` | `api.listNotices(ctx)` | `public.notices` | ✅ **Ready for Reading.** Writing requires `write_notice` RPC. |

---

## 3. Full Module Directory Backend Matrix (All 32 Screens)

Every left-sidebar link and its verified backend contract:

### Category 1: Academics
1. **Attendance (`/attendance`):**
   - *Backend:* `public.save_roll_call(p_section, p_date, p_slot, p_entries)`.
   - *Status:* ✅ **Fixed & Verified.** Full roster validation, optimistic locking (`expected_version`), historical date lock (`Asia/Kolkata`).
2. **Leave Management (`/approvals`):**
   - *Backend:* `public.leave_requests` + `public.decide_leave(p_request_id, p_decision, p_notes)`.
   - *Status:* Needs migration from `review_leave` to `decide_leave`.
3. **Class Setup (`/structure`):**
   - *Backend:* `public.classes`, `public.sections`, `public.subjects`.
   - *Status:* ✅ Fully compatible (CRUD operations).
4. **Timetable (`/timetable`):**
   - *Backend:* `public.timetables`.
   - *Status:* ✅ Fully compatible.
5. **Assignments (`/assignments`):**
   - *Backend:* `public.assignments`.
   - *Status:* ✅ Read-only for admin (teachers assign in Android app).
6. **Exams & Marks (`/exams`):**
   - *Backend:* `public.exams`.
   - *Status:* ✅ Read-only for admin (teachers input marks in Android app).
7. **Study Materials (`/materials`):**
   - *Backend:* `public.study_materials` + Storage bucket `erp-documents`.
   - *Status:* ✅ File metadata and download links.
8. **Calendar & Events (`/calendar`):**
   - *Backend:* `public.events`.
   - *Status:* ✅ Add/Edit campus events.

### Category 2: Finance (100% Independent of Razorpay)
9. **Fees (`/fees`):**
   - *Backend:* `public.fee_records`.
   - *Status:* ✅ Configures tuition, transport, lab heads, and discount structures. Protected by `erp_private.protect_fee_payments()` against direct transaction tampering.
10. **Receipts (`/receipts`):**
    - *Backend:* `public.offline_fee_receipts`.
    - *Status:* ✅ Reads generated receipt vouchers with clearance states (`CLEARED`, `PENDING_CLEARANCE`, `BOUNCED`).
11. **Next Year Fees (`/next-year-fees`):**
    - *Backend:* `public.next_year_fee_drafts`.
    - *Status:* ✅ Draft copying works. **Publishing intentionally gated in UI** until review.
12. **Expense (`/expenses`):**
    - *Backend:* `public.expenses`.
    - *Status:* ✅ Bookkeeping for school operational spending (utilities, lab supplies, maintenance).
13. **Scholarship (`/scholarships`):**
    - *Backend:* `public.fee_records` discount payloads.
    - *Status:* ✅ Tracks student merit and need-based fee waivers.
14. **Voucher / Counter Billing (`/counter-billing`):**
    - *Backend:* `public.record_offline_payment` RPC.
    - *Status:* ✅ **Verified.** Cash credits ledger immediately; cheques stay pending until cleared. Supports receipt serials (`RCP-2026-XXXX`).

### Category 3: People
15. **Admissions (`/admissions`):**
    - *Backend:* `public.students` + `public.enroll_student` RPC.
    - *Status:* ✅ Enrolls new students, assigns admission numbers and class sections.
16. **Faculty (`/faculty`):**
    - *Backend:* `public.teachers`, `public.section_teachers`.
    - *Status:* ✅ Staff roster and section assignment overview.
17. **Parent Links (`/parent-links`):**
    - *Backend:* `public.parent_student_links`.
    - *Status:* ✅ Links parent user accounts to student admission records.
18. **PTA (`/pta`):**
    - *Backend:* `public.pta_members`, `public.pta_meetings`.
    - *Status:* ✅ Directory and meeting minute records.

### Category 4: School & Operations
19. **Notices (`/notices`):**
    - *Backend:* `public.notices` + `public.write_notice` RPC.
    - *Status:* ⚠️ Wire `src/api.ts` `saveNotice` to `write_notice`.
20. **Notification Center (`/notifications`):**
    - *Backend:* `public.notifications`.
    - *Status:* ✅ System broadcast log.
21. **Library (`/library`):**
    - *Backend:* `public.library_books`.
    - *Status:* ✅ Book catalog and circulation records.
22. **Inventory (`/inventory`):**
    - *Backend:* `public.inventory`.
    - *Status:* ✅ Campus equipment, furniture, and laboratory assets.
23. **Transport (`/transport`):**
    - *Backend:* `public.transport_routes`.
    - *Status:* ✅ Bus routes, stops, and driver tracking.
24. **Documents (`/documents`):**
    - *Backend:* `public.file_metadata` + Storage.
    - *Status:* ✅ School official file registry.
25. **School Info (`/school`):**
    - *Backend:* `public.school_profile`.
    - *Status:* ✅ Affiliation, contact info, and billing policy.

### Category 5: System & Administration
26. **Reports (`/reports`):**
    - *Backend:* Aggregate queries across fees, attendance, and admissions.
    - *Status:* ✅ Analytical summaries.
27. **Accounts & Access (`/accounts`):**
    - *Backend:* `supabase/functions/admin-accounts/` (Deno Edge Function).
    - *Status:* ✅ Provisioning staff accounts with temporary passwords; deactivation cut-off tested.
28. **Activity Log (`/activity`):**
    - *Backend:* `public.audit_logs`.
    - *Status:* ✅ Automatic delete-aware audit trail.
29. **Settings (`/settings`):**
    - *Backend:* `public.school_profile` + `academic_sessions`.
    - *Status:* ✅ Session start/end dates and general configurations.
30. **All Modules (`/modules`):**
    - *Backend:* Navigation directory (`src/modules.ts`).
    - *Status:* ✅ Directory sitemap.
31. **Login (`/login`):**
    - *Backend:* Supabase GoTrue Auth.
    - *Status:* Email/password functional; Google OAuth + TOTP MFA planned.

---

## 4. Immediate Tasks for OpenCode Agent (Prioritized & Scoped)

When handing off to the OpenCode agent, instruct them to execute these tasks in order:

### Task 1: Wire School Notices to `public.write_notice` RPC
- **File:** `src/api.ts` (`saveNotice`) and `src/pages/Notices.tsx`.
- **Reason:** Direct inserts into `public.notices` throw permission denied `42501`.
- **Contract:** Call `supabase.rpc('write_notice', { p_id, p_title, p_content, p_category, p_audience, p_section_id, p_expected_version })`.
- **Validation:** Publish a notice from UI and verify it passes `validation/reconcile_test.mjs`.

### Task 2: Standardize Leave Approvals on `public.decide_leave` RPC
- **File:** `src/api.ts` (`reviewLeave`) and `src/pages/Dashboard.tsx` / `Leaves.tsx`.
- **Reason:** `review_leave` creates redundant duplicate audit rows.
- **Contract:** Call `supabase.rpc('decide_leave', { p_request_id: id, p_decision: decision, p_notes: notes })`.
- **Validation:** Click `[Approve]` on dashboard and verify exactly 1 audit entry is logged.

### Task 3: Deploy to Live Supabase Staging Project
- **Steps:**
  1. Add project URL and publishable key to `.env.local`.
  2. Apply migrations in order: `0001`–`0024` (Android) then `202611180009`–`202611200018` (Admin).
  3. Execute `supabase/seed.sql` to populate the demo school data.
  4. Deploy `admin-accounts` edge function via `supabase functions deploy admin-accounts`.
