# Supabase Deployment Checklist — Revenex

> **SAFETY WARNING:** Do NOT replay the full migration chain onto an existing hosted database. Do NOT apply production migrations, reset hosted data, or deploy production functions without explicit operator approval and fresh backups.

## 1. Pre-Deployment Catalog Verification (Read-Only)

- [ ] Capture a fresh read-only catalog snapshot from the target Supabase project (tables, columns, functions, policies, triggers, constraints, grants).
- [ ] Compare against `test-results/operator-schema-comparison-1798552198910.json`.
- [ ] Resolve the 53 normalized function definition fingerprint differences before applying replacements.
- [ ] Decide fate of hosted-only legacy objects:
  - `public.student_id_cards` (policy `principal_recovery_scope`)
  - Trigger `public.students.allocate_profile_card` (`erp_private.allocate_profile_card()`)
  - RPC pairs: `get_student_card`, `issue_student_card`, `lookup_student_card`, `report_card_summary`, `revoke_student_card`, `scan_student_card` (and `*_showcase_unchecked`)

## 2. Pending Source-Only Migrations (Review Individually)

1. `202612150045_school_onboarding.sql`
   - Adds `public.school_onboarding_requests`, RLS policy `school_onboarding_read_own`, and RPCs (`submit_school_onboarding`, `review_school_onboarding`, `activate_school_onboarding`).
   - Keep onboarding UI feature gate OFF until operator acceptance is complete.
2. `202612290046_linked_child_payment_order_reads.sql`
   - Expands read-only `razorpay_orders` visibility to Student and linked Parent for their own fee record while preserving school/session scoping and deactivation cut-off.
   - Compare against existing hosted policy before applying.
   - **Verified rollback:** forward migration restoring the previous reviewed policy definition.

## 3. Edge Function Deployment Requirements

Verify each Edge Function is deployed with exact required environment variable **names** (never commit or log secret values):

| Function | Required Env Var Names | Special Packaging Note |
| --- | --- | --- |
| `admin-accounts` | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, `ADMIN_ACCOUNTS_ENABLED`, `ADMIN_ACCOUNTS_ALLOWED_ORIGINS` | Uses server-side service role only |
| `auth-email` | `AUTH_EMAIL_HOOK_SECRET`, `RESEND_API_KEY` (or configured provider), `AUTH_EMAIL_ENABLED`, `AUTH_EMAIL_ALLOWED_REDIRECTS` | Hook-signed payloads |
| `login-id` | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY`, `LOGIN_ID_ENABLED`, `LOGIN_ID_ALLOWED_ORIGINS` | `verify_jwt = false` (resolves credentials server-side) |
| `payment-refunds` | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `PAYMENT_REFUNDS_ENABLED` | **Test Mode keys only** until Live approval |
| `push-dispatch` | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `PUSH_DISPATCH_TOKEN`, `PUSH_DISPATCH_ENABLED`, Firebase service account JSON or split secrets | Queue worker |
| `inspect-document` | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | `verify_jwt = false` (handler validates bearer) |
| `razorpay-payments` | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` | `verify_jwt = false`; rejects Live keys in test build |
| `revenex-ai` | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `OPENAI_API_KEY`, `OPENAI_MODEL`, `REVENEX_AI_ENABLED` | Bundled via `prompt.mjs` import (generated from `prompt.md`, drift-tested in `assistant-edge.test.mjs`). No runtime filesystem read needed. |

## 4. External Provider Gates

- [ ] **GitHub repository visibility:** Both origins currently report `private: false` (public). Confirm intended visibility before pushing any integration branches.
- [ ] **Razorpay webhooks:** Configure reachable HTTPS webhook endpoint in Razorpay Test Mode dashboard (localhost cannot receive real provider webhooks).
- [ ] **Email SMTP / Hook:** Verify real invitation and password-recovery delivery outside Mailpit.
- [ ] **FCM Push:** Provide server service account secrets and test on a physical Android device.
