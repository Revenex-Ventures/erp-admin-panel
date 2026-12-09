# Android compatibility

Read-only inspection of `D:\VS Code\Revenex Android` (nothing in that repository was changed). Verified by reading migrations, `SupabaseDataSource.kt`, `SupabaseFileStore.kt`, `Models.kt`, `supabase/functions/*` and `docs/*`. **Not verified:** any run of the Android app, a device, or a hosted project. "Compatible" below means the contract in source matches; it does not mean a device test passed.

## Shared contract

| Area | Android (source) | Admin panel | Status |
| --- | --- | --- | --- |
| Tenant keys | Every table carries `school_id`, `session_id`; RLS helpers `context_ok`, `staff`, `teaches`, `own_student` | Same keys, same helpers (deactivation-aware since panel migration 17) | Compatible |
| Roles | `ErpRole`: PRINCIPAL, ADMIN, ACCOUNTANT, TEACHER, CLASS_TEACHER, PARENT, STUDENT, TRANSPORT_MANAGER, LIBRARIAN | Panel admits PRINCIPAL and ADMIN only; Edge Function creates the others | Compatible |
| Attendance | RPC `save_roll_call` (versioned, whole roster); direct writes revoked | Panel calls the same RPC | Compatible (panel tests: `attendance_rpc.test.mjs`) |
| Notices | RPC `write_notice` (audience, section, version) | Panel calls the same RPC | Compatible |
| Leave | RPC `decide_leave`; Android also uses `request_leave` | Panel calls `decide_leave`; `review_leave` routes to it | Compatible |
| Enrollment | RPC `enroll_student(p_id, p_section, p_payload, p_fee_amount)` | `finalize_admission` calls it inside its transaction | Compatible. Students created from an application have the same payload as those enrolled from the app |
| Student payload | `Student` model: `feeStatus` and `feePendingAmount` have no default. `enroll_student` does not write them. | Same function, so same payload | Same as Android's own enrollments. How the app fills those two fields for new students was not traced; check on a device |
| Documents | Insert `file_metadata`, upload to private bucket `erp-documents` at `school/session/owner/file-id`, call Edge Function `inspect-document` with `file_id`, expects `inspection = "FORMAT_ONLY"`, signed URL for 5 minutes | Panel follows the same sequence; signed URL for 60 seconds | Compatible. The panel skips nothing: an upload that fails inspection is removed |
| Notifications | Reads own rows; column grant `UPDATE(is_read)` | Panel reads and marks own rows read | Compatible |
| Parent links | `parent_student_links` read by Android; `own_student()` uses it | Panel writes through `link_parent_student` / `unlink_parent_student` (RPC) and Accounts | Compatible. Direct staff insert/delete policies from migration 9 remain |
| Payments | `razorpay_orders`, `fee_payment_receipts`; payment fields protected by `protect_fee_payments` | Panel never edits paid amounts; counter payments use its own receipt tables | Compatible |
| Capability probe | RPC `erp_capabilities` | Panel does not call it | Not needed |
| Session ids | Android default constants (`schola_school_001`, `session_2026_2027`) appear only as model defaults | Panel reads the ids from the signed-in profile | Compatible |

Android-only RPCs the panel does not use: `attach_mark_document`, `publish_result_batch`, `request_leave`, `review_submission`, `save_draft_mark`, `set_result_publication`, `submit_assignment`, `submit_mark_review`, `write_assignment`. Homework and marks stay teacher-side, as the product requires.

## Findings

1. **Admission documents are not "linked" in the base's sense.** The base treats a file as linked only when it has a `file_grants` row, and `file_grants.resource_table` is limited to `assignments`, `study_materials` and `marks`. Admission documents therefore look unlinked to `owns_unlinked_file()`. Consequences:
   - The uploader can delete the **storage object** of an admission document through `erp_unlinked_file_delete`. The `file_metadata` row is protected by the panel's foreign key, but the bytes would be gone.
   - I found no sweeper in the Android repo (functions are `inspect-document`, `razorpay-payments`, `revenex-ai`; no scheduled cleanup in migrations), but `file_metadata.staged_at` and its index suggest one was planned.
   - The panel hides Delete for attached files, but that is a UI rule. The fix belongs in the base: allow `file_grants` (or the `owns_unlinked_file` test) to recognise `admission_documents`. This needs an Android-repo migration and **has not been made**. Decision needed from whoever owns the Android migrations.
2. **Date formats differ.** Android's `Student.dob` and `admissionDate` are plain strings. The panel's admission form stores `dob` as `YYYY-MM-DD` and `admissionDate` as an ISO date; older seed rows and the old enrollment form use `14 May 2011` style. Android showed no parsing of `dob` in the files read, so display differs but nothing breaks. A single format is a product decision.
3. **Attendance dates.** The attendance table keeps the Android display date (`dd Mon yyyy`) plus a canonical `record_date`. The panel filters on `record_date` and writes through the RPC, so both stay consistent.
4. **Inspection is format-only.** `inspect-document` says so itself ("Format validation, not malware scanning"). If schools need malware scanning, that is a separate service.
5. **Reconcile and harness tests need the Android checkout.** They read migrations and PGlite from it (read-only) and stop with exit code 2 and a BLOCKED message when it is missing.

## Migration ownership

See `docs/MIGRATION_OWNERSHIP.md`. Android owns `202610...` (0001-0024). The panel owns `202611...` and `202612...` and only adds objects or wraps functions. One panel migration (`...021_admissions`) depends on an Android column (`file_metadata.inspected_at`, Android migration 24); the chain order guarantees it exists.

## What would confirm compatibility end to end

On a hosted staging project with both apps pointed at it:
1. Enroll through Admissions, then open the app as the linked parent and as the teacher of that section: the student, fee record and attendance roster should appear.
2. Mark attendance in the panel; read it in the app, and the reverse.
3. Publish a notice in the panel; confirm the app lists it for the chosen audience.
4. Decide a leave in the panel; confirm the app shows the decision and a notification.
5. Upload an admission photo; confirm `inspected_at` is set and the object is private.
