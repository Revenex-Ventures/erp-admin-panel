# Android ↔ ERP Integration Matrix

Last updated: 30 December 2026
Shared backend: Single Supabase project (PostgreSQL + GoTrue + PostgREST + Storage + Realtime + Edge Functions).
Android HEAD: `a265f80` | ERP HEAD: `b0200d2` | Approved UI Baseline: `7b6b795`.

| Workflow | Android (`SupabaseDataSource.kt`) | ERP (`src/api.ts`) | Shared DB / RPC / Function | Status | Test Evidence |
| --- | --- | --- | --- | --- | --- |
| Email + Password Auth | `authenticate` | `supabase.auth.signInWithPassword` | GoTrue | PASS | Local live check (all 6 roles) + refresh + logout |
| School Code + Login ID | `loginWithSchoolId` | — (Admin manages IDs) | Edge `login-id` + `202612100025` | PASS | Unit tests + local unauth boundary (HTTP 401) |
| Principal MFA (TOTP) | `verifyPrincipalMfa` / `AuthenticatorSettings` | `webMfa` + AAL2 triggers | GoTrue MFA + `202612120027` | PASS | ERP browser local Auth + Android unit tests |
| Student Admissions / Roster | `enroll_student`, `getStudentsFlow` | `finalize_admission`, `enroll_student` | `students`, `enroll_student` | PASS | Live 5-role roster read + PGlite + DB regression |
| Faculty & Assignments | `getTeachersFlow`, `write_assignment` | `save_faculty_profile`, `set_teacher_sections` | `teachers`, `section_teachers`, `assignments` | PASS | PGlite + Vitest + DB regression |
| Manual Attendance (Roll Call) | `saveRollCall` → `save_roll_call` | `save_roll_call` | `attendance` (`record_date`, `session_slot`, `version`) | PASS | Live Teacher↔Parent sync + stale version guard (`23514`) + JVM adapter |
| QR Student Cards / Passes | Historical `891e326`, `1595ee5` only | — | Hosted-only `student_id_cards` + 6 RPC pairs | BLOCKED | Canonical source reconciliation required |
| Notices & Circulars | `write_notice` | `write_notice` | `notices` (`audience`, `section_id`, `version`) | PASS | Live Student/Parent denial (`42501`) + PGlite + DB regression |
| Leave Requests & Approvals | `request_leave`, `decide_leave` | `decide_leave` | `leave_requests` | PASS | Live Teacher denial (`42501`) + PGlite + DB regression |
| Fee Structures & Ledger | `getFeeRecordsFlow` | `fee_totals`, `publish_fee_structure` | `fee_records` (`payload.totalFee/paidAmount/transactions`) | PASS | Live 4-role balance check (`500000 = 499900 + 100`) + Accountant mutation denied |
| Online Payments (Razorpay Test) | `razorpay-payments` Edge | `receipts`, `razorpay_orders` read | `razorpay_orders`, `fee_payment_receipts` | PASS | Test checkout + webhook replay + Migration 46 read verified live |
| Refunds (Razorpay Test) | Reads refunded `fee_records` | `request_fee_refund`, `review_fee_refund`, `payment-refunds` | `fee_records` + refund ledger | PASS | Provider Test refund verified + JVM adapter read-back |
| Offline Counter Billing | Reads updated `fee_records` | `record_offline_payment`, `clear_offline_payment` | Counter receipts + ledger | PASS | DB regression + ERP Playwright |
| Next-Year Fee Drafts | N/A | `copy_fee_structure`, `adjust_fee_draft` | Draft tables (UI publishing gated) | PASS | Vitest + DB regression (intentional gate preserved) |
| Scholarships | Reads updated `fee_records` | `request_scholarship`, `award_scholarship` | `202612140044_manual_scholarship_awards.sql` | PASS | DB regression |
| Transport Allocation | `child_transport(p_student)` | `assign_student_transport`, `save_transport_vehicle` | `transport_routes`, `transport_vehicles`, `transport_staff` | PASS | Live Parent RPC call + DB regression |
| Private Documents | `inspect-document` + `erp-documents` | `inspect-document` + `attach_admission_document` | `file_metadata`, `file_grants`, `erp-documents` | PASS | Live anon denial (HTTP 400) + Edge unit tests |
| Marks & Report Cards | `save_draft_mark`, `publish_result_batch` | Read-only Oversight | `marks`, `result_batches` | PASS | Android PGlite 39/39 + PDF export unit/emulator check |
| Realtime Updates | Supabase Realtime client | `liveSync` | `supabase_realtime` publication | PASS | 23 tables verified in live publication |
| Push Notifications | `push_devices` | `push-dispatch` Edge | `push_devices`, `push_delivery` outbox | PASS (local) / NOT TESTED (FCM) | Unit tests + DB regression; real device delivery pending |
| AI Assistant | `revenex-ai` Edge | — | `revenex-ai` (`prompt.mjs` bundled from `prompt.md`) | PASS (auth/unauth/guard) | Node 19/19 + live HTTP 401 unauth, 503 auth (unconfigured), 400 forged role |
| School Onboarding | — | `submit_school_onboarding` | `202612150045_school_onboarding.sql` | PASS (local only) | Source-only; not yet applied on hosted DB |
