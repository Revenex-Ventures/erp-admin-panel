# Revenex Client Onboarding Guide

This guide covers onboarding a new school using the implemented **Migration 45 (`school_onboarding`)** and **Migration 49 (`configure_result_publication_scope`)** workflows. Do **not** clone synthetic demo data (`RVXTEST`) into a real school.

## 1. School Registration & Independent Approval (Migration 45)
1. **Requester submits onboarding request** (authenticated user with confirmed email and no existing `profiles` row):
   - Calls `public.submit_school_onboarding(p_school_id, p_school_name, p_session_id, p_session_name, p_principal_name, p_ownership_evidence)`.
   - State starts at `SUBMITTED` (version `1`). Self-provisioning is intentionally blocked.
2. **Independent operator reviews** (`service_role`, operator UUID **must differ** from requester UUID):
   - Calls `public.review_school_onboarding(p_request, p_operator_id, 'APPROVED' | 'REJECTED', p_note, p_expected_version)`.
   - Self-approval raises `42501: An independent operator is required`.
   - `APPROVED` advances the request to version `2`.
3. **Independent operator activates** (`service_role`):
   - Calls `public.activate_school_onboarding(p_request, p_operator_id, 2)`.
   - Atomically invokes canonical `public.provision_school(...)`, advances state to `ACTIVATED` (version `3`), and records `OPERATOR_ACTIVATED_SCHOOL_ONBOARDING` in `public.audit_logs`.

## 2. Accounts & Academic Structure (ERP Admin Panel)
1. Sign in as the new school's **Principal / Admin** (complete MFA/AAL2 enrollment on production).
2. Under **Settings**, configure school address, contact details, session dates, and admissions policy.
3. Under **Class Setup (`/structure`)**, create classes, sections (e.g., `10-A`), and subjects (e.g., `Mathematics`).
4. Under **Accounts (`/accounts`)**, provision **Admin**, **Teacher**, **Student**, **Parent**, and **Accountant** accounts via the server-side `admin-accounts` Edge Function (never embed service-role keys in the browser or Android app).
5. Link parents to students under **Parent Links (`/parent-links`)** and assign teachers to classes/subjects.

## 3. Examination & Publication Scope Setup (Migration 49)
1. Under **Exams & Marks (`/exams`)**, click **Configure publication scope**.
2. Select the section, term/assessment name, exam title, and required subjects with positive `maxMarks`.
3. Confirm the server saves `public.result_publication_scopes` (enforced by `admissions_actor()` and school isolation). New schools no longer require manual SQL to enable result publication.
4. Teachers enter marks (`DRAFT`) and submit (`SUBMITTED`) in Android; an authorized Principal/Admin publishes atomically via `publish_result_batch`.

## 4. Finance, Operations & Android Rollout
1. Configure **Fee structures (`/fees`)**, **Scholarships (`/scholarship`)**, **Transport routes (`/transport`)**, **Library (`/library`)**, **Inventory (`/inventory`)**, **Calendar (`/calendar`)**, and **PTA (`/pta`)**.
2. Install the production-configured Android build (pointing to the hosted Supabase URL and publishable/anon key — **never** `127.0.0.1` or `adb reverse`).
3. Verify each role sign-in (Principal, Teacher, Student, Parent) and confirm cross-school isolation: users from one school cannot see students, marks, or fees belonging to another school.

## 5. Pre-Launch Verification Checklist
- [ ] Cross-school read isolation verified (0 leaked rows across `students`, `fee_records`, `marks`).
- [ ] Inactive/deactivated accounts denied access immediately (Migration 0017).
- [ ] Razorpay Test Mode order, capture, webhook, and refund verified before enabling live keys.
- [ ] Approved external email provider configured and tested with a controlled inbox.
- [ ] Operator backup taken before promoting to production.
- [ ] **Out of scope:** Firebase push notifications and QR attendance are excluded from the current release scope.

> **Verification status (1 Jan 2027):** Steps 1–3 (Migration 45 `submit` → self-approval denial → `review` → `activate` → audit log + bidirectional cross-school isolation + Migration 49 `configure_result_publication_scope` in the newly onboarded school) passed **9/9** in isolated PostgreSQL (`.local/test-fresh-school-onboarding.mjs`). Full hosted staging rehearsal with live email and Razorpay Test Mode remains pending owner credentials.
