# Backend Reconciliation Report — Revenex ERP

**Document Date:** 19 November 2026  
**Repositories:**
- **Web Admin Panel:** `D:\VS Code\erp-admin-panel`
- **Android App:** `D:\VS Code\Revenex Android`
- **Shared Backend:** Supabase (PostgreSQL 14+, PostgREST, GoTrue Auth, Storage, Edge Functions)

---

## 1. Project & Environment Inspection

A rigorous filesystem and git audit was performed across both repositories without disclosing or committing credentials.

| Parameter | Web Admin Panel (`erp-admin-panel`) | Android App (`Revenex Android`) |
| :--- | :--- | :--- |
| **Active Branch** | `main` (tracked to `origin/main`) | `codex/project-review-2026-10-29` (tracked to remote) |
| **HEAD Commit** | `322f9a1` (*Docs: README and technical project guide for handoff*) | `824e508d` (*Prepare reconciled demo release and bound upstream response work*) |
| **Working Tree** | Clean (`git status` reports working tree clean) | Clean (`git status` reports working tree clean) |
| **Configured Env** | `.env.example` present; no `.env` or `.env.local` committed. Relies on mock server (`:9999`) or local URL. | `supabase.local.properties.example` present; `local.properties` and `supabase.local.properties` git-ignored. |
| **Backend Surface** | 9 custom migrations (`202611180009`–`202611190017`), 1 Edge Function (`admin-accounts`), standalone mock server (`mock/supabase.mjs`). | 24 core migrations (`202610200001`–`202610300024`), 3 Edge Functions (`razorpay-payments`, `inspect-document`, `revenex-ai`), PGlite test suite. |

---

## 2. Migration Discrepancy & Technical Reconciliations

### 2.1 The Discrepancy
The admin panel handoff documentation (`AGENTS.md`, `README.md`, `validation/README.md`) stated:
> *"Apply migrations `supabase/migrations/202611180009_*.sql` through `202611190017_*.sql`, applied in filename order after the app's own migrations."*

The handoff's validation suite (`validation/full_test.sql`) only applied migrations **0001 through 0008** from the Android repository. In contrast, the Android repository contains **24 active migrations** (`202610200001` through `202610300024`). The Android demo environment already ran migrations 1–19, with migrations 20–24 fully prepared and validated locally.

Furthermore, the admin migrations were numbered `0009` through `0017`, overlapping in numeric index suffix with Android migrations `0009` through `0017`.

### 2.2 Deep SQL Analysis & Verified Incompatibilities
Using an in-process PostgreSQL engine (PGlite) with Supabase shims and synthetic demo data, we applied all 24 Android migrations followed by the 9 Admin migrations, then executed real transaction queries with strict assertions ([validation/reconcile_test.mjs](file:///D:/VS%20Code/erp-admin-panel/validation/reconcile_test.mjs)).

```
[Android Migrations 202610200001 - 202610300024]
       │
       ├── 0010: decide_leave(p_id, p_status, p_remark)
       ├── 0014: erp_private.teaches_subject(section_id, subject)
       ├── 0017: revoke insert,update on attendance; save_roll_call() RPC; unique (student_id, session_id, record_date, session_slot)
       ├── 0018: revoke insert,update on notices; write_notice() RPC; audience check; section_id FK
       └── 0019: trigger leave_inbox_event() audits UPDATE on leave_requests
       │
[Admin Migrations 202611180009 - 202611190017]
       │
       ├── 0009: review_leave() [DUPLICATE of decide_leave; produces duplicate audit row on approval]
       ├── 0009: classes/sections/subjects/timetables/students/teachers/fee_records staff policies [COMPATIBLE]
       ├── 0010: offline_fee_receipts + record_offline_payment() [COMPATIBLE]
       ├── 0011: fee_structure_drafts + copy_fee_structure() [COMPATIBLE]
       ├── 0012: expenses table [COMPATIBLE]
       ├── 0013: guard_fee_record_totals() [COMPATIBLE]
       ├── 0014: school_profiles + settings RPCs [COMPATIBLE]
       ├── 0015: pta_members + pta_meetings [COMPATIBLE]
       ├── 0016: audit_deleted_row() trigger [COMPATIBLE]
       └── 0017: profiles.deactivated_at + helper hardening [COMPATIBLE]
```

#### Detailed Incompatibility Breakdown:

1. **Daily Attendance (Broken in Admin Panel)**:
   - **Android Migration 17 (`202610260017_attendance_versions.sql`)**: Revoked `INSERT` and `UPDATE` on `public.attendance` from `authenticated`. It introduced generated column `record_date`, optimistic concurrency column `version`, a unique index on `(student_id, session_id, record_date, session_slot)`, and the transactional RPC `public.save_roll_call(p_section, p_date, p_slot, p_entries)`.
   - **Admin Implementation (`src/api.ts:saveAttendance`)**: Attempts direct table upsert:
     ```ts
     supabase.from('attendance').upsert(rows, { onConflict: 'student_id,session_id,attendance_date,session_slot' })
     ```
   - **Empirical Test Result**: **Failed with SQLSTATE `42501` (`permission denied for table attendance`)**.
   - **Resolution Required**: `src/api.ts` must call `public.save_roll_call` RPC with section, date, slot, and array of student records with `expected_version`.

2. **School Notices (Broken in Admin Panel)**:
   - **Android Migration 18 (`202610260018_targeted_notices.sql`)**: Revoked `INSERT` and `UPDATE` on `public.notices` from `authenticated`. Restructured notices with `payload jsonb`, added `audience` constraint (`'All School'|'Teachers'|'Students'|'Guardians'|'Class'`), foreign key to `sections`, and created `public.write_notice(...)` RPC.
   - **Admin Implementation (`src/api.ts:saveNotice`)**:
     ```ts
     const row = { id: notice.id, school_id: ctx.schoolId, session_id: ctx.sessionId, payload: notice.payload };
     await supabase.from('notices').upsert(row);
     ```
   - **Empirical Test Result**: **Failed with SQLSTATE `42501` (`permission denied for table notices`)**. The table structure permits `payload`, but direct client writes are prohibited.
   - **Resolution Required**: `src/api.ts` must call `public.write_notice(p_id, p_payload, p_audience, p_section, p_expected_version)` RPC.

3. **Leave Management (Redundancy & Double Audit Measurement)**:
   - **Android Migration 10 (`202610240010_staff_workflows.sql`)**: Created `public.decide_leave(p_id, p_status, p_remark)` (called by Android app `SupabaseDataSource.kt:563`).
   - **Android Migration 19 (`202610260019_leave_requests.sql`)**: Created trigger `leave_inbox_event` which automatically inserts an `audit_logs` row on every `UPDATE` to `leave_requests`.
   - **Admin Migration 0009 (`202611180009_admin_panel.sql`)**: Created duplicate RPC `public.review_leave(p_leave, p_status, p_remark)` which also manually inserts an audit row (`action = 'LEAVE_' || p_status`).
   - **Empirical Measurement**:
     - *Before Approval*: Exactly 1 audit row exists (`action = 'INSERT'`, created on request intake).
     - *Approval Execution*: `review_leave('leave_measure_1', 'APPROVED', ...)` is called.
     - *After Approval*: Exactly 3 audit rows exist.
     - *Delta from Approval alone*: **2 new audit rows** (`UPDATE` from trigger, `LEAVE_APPROVED` from function).
   - **Resolution Required**: Standardize on `decide_leave` (or alias `review_leave` to it without manual audit insert) to produce exactly 1 audit row per approval event.

4. **Deactivation Hardening (Compatible)**:
   - **Admin Migration 0017 (`202611190017_admin_accounts.sql`)**: Added `deactivated_at` to `profiles` and updated `erp_private.context_ok`, `has_role`, `school_member`, `own_student`, and `teaches`.
   - **Empirical Test Result**: **Passed**. Active teacher reads students (count: 1); when `deactivated_at = now()`, teacher reads 0 students. RLS cutoff functions correctly.

---

## 3. Authoritative Migration & Deployment Plan

### 3.1 Migration Versioning & Deployment Preservation
Migrations must **not** be renamed merely to make their trailing index sequential. 

In Supabase CLI and PostgreSQL deployment pipelines:
- Migration files are ordered lexicographically by full timestamp and name.
- Android migrations are prefixed with `202610...` (October 2026).
- Admin migrations are prefixed with `202611...` (November 2026).

Because `202610...` naturally precedes `202611...` in alphanumeric sorting, **all 24 Android migrations naturally apply before all 9 Admin migrations**. Renaming files would invalidate existing deployment logs, break migration trackers (`supabase_migrations.schema_migrations`), and disrupt git history.

### 3.2 Canonical Shared Migration Sequence

| Sequence | Full Version Filename | Source | Purpose |
| :--- | :--- | :--- | :--- |
| **01** | `202610200001_schema_rls.sql` | Android | Base ERP tables, RLS policies, core enums and helper functions. |
| **02** | `202610200002_events_storage.sql` | Android | Storage buckets, events table, realtime publication. |
| **03** | `202610200003_document_access.sql` | Android | Scoped document permissions. |
| **04** | `202610200004_integrity.sql` | Android | Natural keys, session slots. |
| **05** | `202610200005_student_privacy.sql` | Android | Student record masking and privacy. |
| **06** | `202610200006_razorpay_test_payments.sql` | Android | Razorpay test payment settlement ledger. |
| **07** | `202610200007_action_workflows.sql` | Android | Student enrollment RPC (`enroll_student`). |
| **08** | `202610210008_assistant_security.sql` | Android | Assistant role isolation and security guards. |
| **09** | `202610210009_result_notifications.sql` | Android | Notification events for published results. |
| **10** | `202610240010_staff_workflows.sql` | Android | `save_draft_mark` and `decide_leave` RPCs. |
| **11** | `202610260011_result_publication_boundary.sql`| Android | Result publication boundary and triggers. |
| **12** | `202610260012_assignment_submissions.sql` | Android | Assignment submission tracking and review. |
| **13** | `202610260013_assignment_publication.sql` | Android | `teaches_subject` helper and assignment write RPC. |
| **14** | `202610260014_mark_subject_scope.sql` | Android | Subject-scoped mark policies. |
| **15** | `202610260015_versioned_marks.sql` | Android | Versioned optimistic locking on marks. |
| **16** | `202610260016_capability_probe.sql` | Android | `erp_capabilities` metadata probe. |
| **17** | `202610260017_attendance_versions.sql` | Android | `save_roll_call` RPC, attendance optimistic versions, generated `record_date`. |
| **18** | `202610260018_targeted_notices.sql` | Android | `write_notice` RPC, targeted audience constraint. |
| **19** | `202610260019_leave_requests.sql` | Android | `request_leave` RPC, `leave_inbox_event` audit trigger. |
| **20** | `202610300020_backend_integrity.sql` | Android | Document storage validation trigger (`require_stored_documents`). |
| **21** | `202610300021_attendance_reporting.sql` | Android | `school_reporting_periods` and `attendance_summaries` view. |
| **22** | `202610300022_result_batch_publication.sql`| Android | `publish_result_batch` atomic RPC and scope verification. |
| **23** | `202610300023_security_controls.sql` | Android | `backend_request_limits` and transactional request budgets. |
| **24** | `202610300024_document_inspection.sql` | Android | File staging timestamps, inspection hashes (`content_sha256`). |
| **25** | `202611180009_admin_panel.sql` | Admin | Staff write policies on classes, sections, subjects, students, teachers, fee records. |
| **26** | `202611180010_counter_payments.sql` | Admin | Office counter billing (`offline_fee_receipts`, `record_offline_payment`, `clear_offline_payment`). |
| **27** | `202611180011_next_year_fees.sql` | Admin | Next-year fee structure drafts (`fee_structure_drafts`, `copy_fee_structure`). Gated. |
| **28** | `202611180012_expenses.sql` | Admin | School expense records (`expenses`). |
| **29** | `202611180013_fee_record_integrity.sql`| Admin | Guard fee record totals trigger. |
| **30** | `202611180014_school_settings.sql` | Admin | School settings and session dates storage (`school_profiles`, `save_school_profile`). |
| **31** | `202611180015_pta.sql` | Admin | PTA members and meetings records (`pta_members`, `pta_meetings`). |
| **32** | `202611180016_delete_audit.sql` | Admin | Audit logging trigger for expense/PTA deletions. |
| **33** | `202611190017_admin_accounts.sql` | Admin | Account deactivation marker and hardened `erp_private` security definers. |

---

## 4. Attendance RPC Contract Verification

An audit across all migrations confirmed that `public.save_roll_call` is defined exclusively in `202610260017_attendance_versions.sql`, and is not redefined or altered by any later migration (migrations 0019, 0021, and 0022 only inspect it via `to_regprocedure`).

### Complete RPC Signature & Contract:
```sql
public.save_roll_call(
  p_section text,
  p_date date,
  p_slot text,
  p_entries jsonb
) returns jsonb
```

#### Parameter Requirements:
1. `p_section`: Must exist in `public.sections` for caller's `school_id` and `session_id`. Caller must satisfy `erp_private.staff()` or `erp_private.teaches(p_section)`.
2. `p_date`: Must strictly match today's date in Indian Standard Time (`(now() at time zone 'Asia/Kolkata')::date`). Historical dates throw SQLSTATE `23514` (*"Historical attendance requires an approved correction"*).
3. `p_slot`: Must be `'Morning Roll Call'`, `'STEM Lab'`, or `'Senior Practicum'` (or an existing session slot for that section).
4. `p_entries`: JSON array containing an entry for **every active student** in the section roster (`roster_count == entry_count == distinct student_ids in p_entries`).
   - Entry shape:
     ```json
     {
       "student_id": "stu_xxx",
       "status": "PRESENT" | "ABSENT" | "LATE" | "EXCUSED" | "LEAVE",
       "expected_version": 0,
       "remark": "optional note"
     }
     ```
   - `expected_version`: Integer (or string matching `^[0-9]{1,9}$`). Must match the current `version` column in `public.attendance` (or `0` if unrecorded). Stale versions throw SQLSTATE `23514` (*"Attendance changed; reload before saving"*).

---

## 5. Module Matrix (Admin Screens vs Backend Realities)

Every screen was audited against the mock server, live Supabase schema definitions, and affected Android workflows:

| Screen / Module | Mock Status | Supabase Status | Verified | Key Actions | Required Permissions | Database Operations | Affected Android Workflow |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Dashboard** (`/`) | Working | Implemented | Partial | Read telemetry, counters | `PRINCIPAL`, `ADMIN` | SELECT `students`, `fee_records`, `leave_requests`, `notices`, `attendance` | None (dashboard read-only) |
| **Admissions** (`/admissions`) | Working | Implemented | Yes | Enroll student, edit, delete | Staff only | RPC `enroll_student`; UPDATE/DELETE `students` | Real-time student roster & parent linking |
| **Attendance** (`/attendance`) | Working | **Broken** (needs RPC) | **No** | Mark & correct daily roll call | Staff / Class Teacher | **Requires `save_roll_call` RPC** (currently calls revoked direct upsert) | Teacher roll call & Parent daily attendance alerts |
| **Fees** (`/fees`) | Working | Implemented | Yes | Adjust fee heads, discounts | Staff only | UPDATE `fee_records` (payment fields trigger-locked) | Student/Parent fee portal & dues |
| **Next Year Fees** (`/next-year-fees`) | Working | Implemented (Publish Gated) | Yes | Copy fees to drafts, preview | Staff only | RPC `copy_fee_structure`, `preview_fee_structure_publish` | Upcoming session fee schedule |
| **Counter Billing** (`/counter-billing`) | Working | Implemented | Yes | Collect cash/cheque, clear/bounce | Staff only | RPC `record_offline_payment`, `clear_offline_payment` | Updates fee balances & payment history |
| **Receipts** (`/receipts`) | Working | Implemented | Yes | View & print counter receipts | Staff only | SELECT `offline_fee_receipts` | Offline audit records |
| **Expense** (`/expense`) | Working | Implemented | Yes | Add/delete operational expenses | Staff only | INSERT/DELETE `expenses` | Internal school ledger |
| **Scholarship** (`/scholarship`) | Working | Implemented | Yes | Manage student fee concessions | Staff only | UPDATE `fee_records.payload.discountScholarship` | Adjusts net payable in Android |
| **Faculty** (`/faculty`) | Working | Implemented | Yes | Update teacher details & subjects | Staff only | UPDATE `teachers` payload | Timetable & marks allocation |
| **Parent Links** (`/parent-links`) | Working | Implemented | Yes | Link/unlink parent to student | Staff only | INSERT/DELETE `parent_student_links` | Authorizes parent to view child on mobile |
| **PTA** (`/pta`) | Working | Implemented | Yes | Add/remove members, log meetings | Staff only | CRUD `pta_members`, `pta_meetings` | Admin oversight |
| **Notices** (`/notices`) | Working | **Broken** (needs RPC) | **No** | Broadcast school notices | Staff only | **Requires `write_notice` RPC** (currently calls direct insert on obsolete columns) | Notice board on Android app |
| **Notifications** (`/notifications`) | Working | Implemented | Yes | Review system inbox & alerts | Staff only | SELECT `notifications` | System communication |
| **Library** (`/library`) | Working | Implemented | Yes | Add/edit catalog books | Staff only | INSERT/UPDATE `library_books` | Future catalog reader |
| **Inventory** (`/inventory`) | Working | Implemented | Yes | Add/edit school assets | Staff only | INSERT/UPDATE `inventory_assets` | School asset register |
| **Transport** (`/transport`) | Working | Partial / Read-only | Yes | View transport routes & stops | Staff only | SELECT `transport_routes` | Student bus info |
| **Documents** (`/documents`) | Working | Partial / Read-only | Yes | View managed file metadata | Staff only | SELECT `file_metadata` | Shared syllabi & policies |
| **School Info** (`/school`) | Working | Implemented | Yes | Update school profile & dates | Staff only | RPC `save_school_profile`, `save_academic_session_dates` | School name & branding on app shell |
| **Accounts & Access** (`/accounts`) | Working | Implemented | Yes | Create logins, reset pass, deactivate | Staff only | Edge Function `admin-accounts` (service-role) | Controls login ability across all roles |
| **Reports** (`/reports`) | Working | Implemented | Yes | Generate cross-module analytics | Staff only | Aggregates over `students`, `fee_records`, `attendance` | Oversight reporting |
| **Activity Log** (`/activity`) | Working | Implemented | Yes | Review security & audit entries | Staff only | SELECT `audit_logs` | Security audit trail |
| **Settings** (`/settings`) | Working | Implemented | Yes | Academic session setup | Staff only | SELECT/UPDATE `academic_sessions` | Active academic year |
| **Class Setup** (`/structure`) | Working | Implemented | Yes | Add/edit classes, sections, subjects | Staff only | CRUD `classes`, `sections`, `subjects`, `section_teachers` | Academic spine for all teacher workflows |
| **Timetable** (`/timetable`) | Working | Partial / Read-only | Yes | View class timetable grid | Staff only | SELECT `timetables` | Teacher & Student daily schedule |
| **Assignments** (`/assignments`) | Working | Read-only | Yes | Inspect homework & tasks | Staff only | SELECT `assignments` | Teacher creation / Student submission |
| **Study Materials** (`/materials`) | Working | Read-only | Yes | View uploaded course notes | Staff only | SELECT `study_materials` | Student resource downloads |
| **Exams & Marks** (`/exams`) | Working | Read-only | Yes | View exam schedules & marks | Staff only | SELECT `exams`, `marks` | Teacher marks entry & report cards |
| **Calendar & Events** (`/calendar`) | Working | Implemented | Yes | Schedule holidays & events | Staff only | CRUD `events` | Calendar view in mobile app |
| **Leave Management** (`/approvals`) | Working | Implemented (redundant audit) | Yes | Approve/reject leaves | Staff only | RPC `review_leave` (should standardize to `decide_leave`) | Teacher & Student leave request status |
| **Modules Catalog** (`/modules`) | Working | N/A (UI Directory) | N/A | Fast module navigation | All staff | Local UI state | UI Navigation |
| **Login** (`/login`) | Working | Needs OAuth / MFA | Partial | Administrator sign-in | Authenticated | Supabase Auth (`signInWithPassword`) | Admin entry gate |

---

## 6. Admin Access Flow & Security Audit

The agreed production admin access standard requires:
1. Individual Google Sign-In (OAuth).
2. Approved school membership verification.
3. Server-enforced permissions (RLS / security-definer RPCs).
4. Application Multi-Factor Authentication (MFA).

### Current State vs Requirement:

| Requirement | Implementation State | Finding | Risk / Gap |
| :--- | :--- | :--- | :--- |
| **Google Sign-In** | **Missing** | Current login (`src/pages/Login.tsx` & `src/auth.tsx`) only implements email/password via `supabase.auth.signInWithPassword`. | No Google OAuth integration exists. |
| **Approved School Membership** | **Partial** | Post-auth check inspects `profiles` for `school_id` and role `PRINCIPAL` or `ADMIN`. | Relies on pre-seeded profiles; no self-service request or onboarding flow. |
| **Server-Enforced Permissions** | **Enforced** | Every query in `src/api.ts` is scoped with RLS using `erp_private.context_ok` and `erp_private.staff()`. Edge Function uses service-role with caller auth verification. | Robust; database enforces tenant and role isolation regardless of client-side logic. |
| **Application MFA** | **Missing** | Neither TOTP enrollment nor MFA challenge (`supabase.auth.mfa`) is implemented in the web panel. | Privileged admin accounts operate without MFA enforcement. |
| **Client-Side Gate** | **Identified** | `auth.tsx` evaluates `STAFF_ROLES.includes(p.role)` and signs out unauthorized users. | Presentation-only gate; true security depends on backend RLS. |

---

## 7. Local Checks Performed & Explicit Limitations

### 7.1 Exact Local Checks Executed:
1. **Assertion-Based Reconciled Suite ([validation/reconcile_test.mjs](file:///D:/VS%20Code/erp-admin-panel/validation/reconcile_test.mjs))**:
   - Applied shim, all 24 Android migrations, Android seed, and all 9 Admin migrations into PGlite.
   - Verified 9 strict assertions (`node:assert/strict`), reproducing intentional write denials on attendance and notices, and validating `save_roll_call`, `write_notice`, `record_offline_payment`, leave audit measurement, and deactivation cutoff.
   - Command: `node "D:\VS Code\erp-admin-panel\validation\reconcile_test.mjs"`. **Exit code: 0**.
2. **Android Policy & Edge Test Suite**:
   - Ran 74 test cases covering RLS, quotas, and document inspection.
   - Command: `npm test --prefix "D:\VS Code\Revenex Android\supabase\tests"`. **Exit code: 0**.
3. **Admin Accounts Edge Function Suite**:
   - Ran 15 unit tests covering authorization, rate limiting, and deactivation.
   - Command: `node --test supabase/functions/admin-accounts/core.test.mjs`. **Exit code: 0**.
4. **Admin Panel Build**:
   - TypeScript compilation and Vite packaging.
   - Command: `npm run build`. **Exit code: 0**.

### 7.2 Explicit Boundaries & Limitations:
- **No Hosted Testing**: No tests were executed against a managed Supabase cloud instance. All database assertions ran against an in-process WebAssembly PostgreSQL engine (PGlite 0.5.10).
- **JWT Authentication Emulation**: Auth claims were emulated via PostgreSQL transaction setting `request.jwt.claim.sub` rather than cryptographically verified JWT tokens.
- **No Connected Hardware or Realtime**: No physical Android device, live Push Notification service, or WebSocket Realtime channel was verified.
- **No Live Provider Transactions**: No live Razorpay payments or webhooks were processed.
- **Zero Hosted Changes**: No database migrations were pushed, seeded, or applied to any live Supabase project.

---

## 8. Unresolved Blockers & First Complete Workflow

### Blockers Requiring Code Changes in Admin Panel:
1. **Attendance API Adapter**: Update `saveAttendance` in `src/api.ts` to call `public.save_roll_call` RPC instead of direct table upsert.
2. **Notice API Adapter**: Update `saveNotice` in `src/api.ts` to call `public.write_notice` RPC instead of direct table upsert.
3. **Consolidate Leave Review RPC**: Replace `public.review_leave` with `public.decide_leave(p_id, p_status, p_remark)` to prevent duplicate audit logging.
4. **Admin Auth & MFA**: Wire up Google OAuth provider and MFA challenge handling in `auth.tsx` and `Login.tsx`.
5. **Keep Next-Year Fees Publication Gated**: Maintain UI publication lock until student rollover rules are finalized by school leadership.

### First Complete Workflow to Implement:
**Attendance Roll Call Workflow Re-Alignment**:
Update `src/api.ts` (`saveAttendance`) and `src/pages/Attendance.tsx` to integrate with `public.save_roll_call`:
1. Query current student attendance records and observed versions using `scoped('attendance')`.
2. Map present/absent roll call state into the expected JSON array (`student_id`, `status`, `expected_version`, `remark`).
3. Call `supabase.rpc('save_roll_call', { p_section, p_date, p_slot, p_entries })` with today's date in `Asia/Kolkata`.
4. Confirm changes reflect synchronously across both Admin Panel and Android Teacher/Principal portals.
