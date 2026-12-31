# Revenex Final Master Release Report

> **Superseded for current acceptance:** use [REVENEX_FINAL_OVERNIGHT_RELEASE_REPORT.md](REVENEX_FINAL_OVERNIGHT_RELEASE_REPORT.md) for the fresh Principal, current demo scope, and rerun results. The dated sections below preserve the earlier 30 December snapshot and should not be read as the latest verdict.

Updated: 30 December 2026 (local acceptance session; fresh Principal rechecked)

## Latest fresh Principal check

The fresh synthetic Principal `principal.fresh@revenex.test` is the primary demo identity. Its password is stored only in the ignored local acceptance account file. Local Supabase password authentication returned HTTP 200; the profile read returned HTTP 200 with role `PRINCIPAL`, active status, and the existing synthetic school and academic session. An authenticated read of all 24 Android dashboard snapshot tables succeeded: 22 returned HTTP 200 and attendance/audit logs returned HTTP 206 with valid `Content-Range` paging. `result_publication_scopes` returned HTTP 200. These checks used the isolated local endpoint only. No hosted project was accessed.

The old synthetic Principal was not retried. No actor, audit, payment, or historical record was rewritten. A supported `admin-accounts` deactivation check using the fresh Principal session returned HTTP 503, `Account administration is not configured on the server.` The owner's later overnight instruction is to leave the old synthetic account unchanged, so deactivation is out of the current scope and no runtime enablement is needed for this task. Do not use direct profile edits as a workaround.

## Executive status

**Demo backend and ERP password journeys: PARTIAL PASS. Physical Android: PARTIAL PASS. Release: NOT READY.** No production deployment or GitHub push was performed. Production Supabase and customer data were not accessed.

The isolated Supabase stack is running as `revenex-acceptance-local` with synthetic Revenex Test School records. The immediate Login ID HTTP 503 was repaired and verified through a complete Edge container restart. Several requested Android, payment and CRUD workflows remain untested; this report does not treat them as passed.

## Confirmed Edge Runtime repair

The 503 was emitted by Kong while resolving its Edge Runtime upstream. The preserved Edge container had been renamed to `supabase_edge_runtime_revenex-acceptance-local_before_demo`; its Docker network endpoint retained only the `edge_runtime` alias. Kong's configured upstream uses the canonical name `supabase_edge_runtime_revenex-acceptance-local`. Docker's embedded DNS itself was healthy: `/etc/resolv.conf` used `127.0.0.11`, the Edge container resolved `kong`, and Kong could reach Auth/PostgREST. The missing alias was the failing layer, not the Deno worker's outbound resolver.

Added network-scoped aliases `supabase_edge_runtime_revenex-acceptance-local` and `edge_runtime` to the existing Edge container. This uses Docker service discovery, not a hardcoded IP. The original container, its Deno cache volume, database volumes, and records were preserved. Set the existing container restart policy to `unless-stopped`.

Evidence: before repair the Login ID endpoint returned HTTP 503 `name resolution failed`; after alias repair all six synthetic roles returned HTTP 200 sessions. Restarted the same Edge container and repeated Principal Login ID: HTTP 200 with a session. The alias is attached to the existing Docker network and survives container restart. The stack has not been recreated through Supabase CLI, so the alias must be captured in the local stack's declarative Docker configuration before any future container replacement.

## Demo authentication and role verification

The demo SQL overlay is kept in `supabase/demo/isolated_demo_mode.sql`, outside canonical production migrations. It requires the dedicated synthetic school and session and verifies the signed-in profile server-side. No JWT claims are forged. Production `aal2()` migration behavior was not modified. Android local acceptance uses an explicit local-only build flag and a server RPC check; ERP similarly confirms the server demo marker before skipping its MFA gate.

| Surface | Role | Email + password | School Code + Login ID + password | Dashboard result |
|---|---|---:|---:|---|
| ERP browser | Principal | PASS | PASS | Principal/admin panel |
| ERP browser | Administrator | PASS | PASS | Admin panel |
| ERP browser | Parent | PASS | PASS | Parent portal |
| ERP browser | Accountant | PASS | PASS | Accountant portal |
| ERP browser | Teacher | Auth PASS | Auth PASS | Refused by existing ERP role gate; no teacher ERP panel is in scope |
| ERP browser | Student | Auth PASS | Auth PASS | Refused by existing ERP role gate; no student ERP panel is in scope |
| Physical Android | Teacher | PASS | Not run | Teacher dashboard opened; class/assignment/attendance tiles visible |
| Physical Android | Student | PASS | Not run | Student dashboard opened; homework/results/fees shortcuts visible |
| Physical Android | Principal | PASS (email) | Not verified on device | Fresh Principal reached dashboard in the prior device acceptance run; backend recheck now confirms the same active school identity and valid empty publication-scope response. School Code login remains backend-verified, not physically verified. |
| Physical Android | Parent | PASS | Not run | Parent dashboard with linked student and attendance was physically opened in the prior acceptance run; this turn only rechecked the fresh Principal's local backend identity. |

ERP browser tests used the real local app at `http://127.0.0.1:3000/` and the same local Supabase database as Android. Login journeys completed for both login methods independently. Teacher and Student rejection is an existing ERP role restriction documented in `AGENTS.md`, not a failed credential check.

The latest acceptance APK was installed with `adb install -r` at package `com.revenex.erp.acceptance`; this preserved existing app data and no app data was cleared. ADB device `f34bbd1222` was authorized; `adb reverse tcp:54321 tcp:54321` is active. APK: `D:\VS Code\REVENEX-Android-App\app\build\outputs\apk\review\app-review.apk` (rebuilt 30 Dec 2026 22:20 local; SHA-256 `D902FA6A49185320D920B65785E61F4940CDBE3FEC0B592122DF738084C4B488`). Installed with `adb install -r`; existing app data was preserved. Physical UI evidence: Teacher and Student dashboards opened. No fatal exception was found in the inspected recent Android log window. Principal MFA remains a blocker requiring a local acceptance build correction and retest.

## Provider configuration and external blockers

The user's secure Razorpay file is present at `%LOCALAPPDATA%\Revenex\secrets\razorpay-test.env` with the expected variable names: `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`. A diagnostic accidentally included local Edge environment values in a tool result, exposing the Razorpay Test Mode secret and isolated local keys in this conversation. Rotate the Razorpay Test Mode key secret and webhook secret, update this secure file, and reload the local Edge runtime before any checkout. No Razorpay checkout, cancellation, failure, refund or webhook acceptance test was executed.

A blank, git-external template was created at `%LOCALAPPDATA%\Revenex\secrets\provider-integrations.env.template`. Copy values only to the sibling `provider-integrations.env` when configured:

- Email provider: `RESEND_API_KEY`, `AUTH_EMAIL_HOOK_SECRET`; optional `AUTH_EMAIL_ENABLED`, `AUTH_EMAIL_ALLOWED_REDIRECTS`. Local Mailpit is available for synthetic email, but message delivery/templates were not tested in this pass.
- Firebase push: `FIREBASE_SERVICE_ACCOUNT_JSON` or `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, `FIREBASE_PRIVATE_KEY`; also `PUSH_DISPATCH_TOKEN`, `PUSH_DISPATCH_ENABLED`. Android public project configuration `D:\VS Code\REVENEX-Android-App\app\google-services.json` is absent.
- Revenex AI: `OPENAI_API_KEY`, `OPENAI_MODEL`, `REVENEX_AI_ENABLED`.
- Local webhook callbacks cannot be received by Razorpay from localhost. A reachable HTTPS Test Mode webhook URL is required for real provider callback verification.

Never place server secrets in `VITE_*`, APK resources, committed files, or chat. Supabase supplies the local Edge service-role values internally.

## Implementation and regression checks

Changes include isolated demo authentication gates in ERP, server-confirmed demo mode handling, Login ID route coverage, guarded local payment/account authorization behavior, the isolated SQL overlay, and this report. Android source changes already present in the worktree add a local acceptance server-marker check and hide authenticator management in that build; the Principal physical result above shows this still needs correction.

Verified in this pass:

- All six accounts passed email/password Auth + demo-marker verification against local Supabase.
- All six accounts passed both ERP login methods; role-specific portal results are recorded above.
- All six accounts passed School Code + Login ID endpoint session tests after the canonical alias fix.
- Edge Runtime restarted and the endpoint still passed.
- `npm run lint`: PASS (existing warnings remain).
- `npm run build`: PASS (bundle-size warning remains).
- Login page Vitest: 4/4 PASS.
- Full ERP Vitest after correcting the isolated-demo Login expectation: 98/98 PASS across 19 files.
- Selected Edge handler Node tests: 65/65 PASS (login-id, admin-accounts, payment-refunds).
- `npm run test:db`: 36/36 PASS, including migration reconciliation, full RLS, admissions, attendance, login IDs, MFA guards, account lifecycle and TEST refund handler.

## Module-by-module acceptance status

| Area | Verdict | Evidence / remaining work |
|---|---|---|
| Isolated Supabase local stack | PASS | Running; existing records retained |
| Edge DNS / Kong to Edge | PASS | Canonical network alias; login endpoint survives Edge restart |
| Email/password Auth | PASS | Six synthetic accounts; server demo marker verified |
| School Code Login ID | PASS | Six HTTP 200 sessions before/after runtime restart (Principal repeated after restart) |
| ERP Principal/Admin/Parent/Accountant portals | PASS | Browser login and portal render tested with email and School ID |
| ERP Teacher/Student | BLOCKED BY PRODUCT SCOPE | Existing panel intentionally rejects them; mobile is their product surface |
| Android Teacher/Student | PASS | Physical dashboards opened |
| Android Principal MFA-free demo | PASS (email dashboard) | Server-confirmed demo marker bypass reached the dashboard on the fresh synthetic Principal; local backend authentication and publication-scope request rechecked. |
| Android Parent | PASS | Parent dashboard opened; linked student and attendance surfaced |
| Admissions draft CRUD | PASS | Created a synthetic draft in ERP, edited it, deleted it, and verified the list returned to zero drafts. |
| Student/teacher account CRUD and deactivation | NOT TESTED | No end-to-end account changes executed |
| Attendance/QR | NOT TESTED | No record/correction sync proof captured |
| Homework/marks/report cards | NOT TESTED | No workflow executed |
| Leave/notices/documents | NOT TESTED | No workflow executed |
| Fees/invoices/payment history | NOT TESTED | No ledger workflow executed |
| Razorpay Test Mode/refund/webhook | BLOCKED | Test credentials must be rotated after the diagnostic exposure; no checkout or provider callback was run |
| Firebase push | BLOCKED | Android `google-services.json` and server identity/token absent |
| External email | BLOCKED | Resend credentials absent; local Mailpit not yet exercised |
| Revenex AI | BLOCKED | OpenAI credentials/model configuration absent |
| Android ↔ ERP data synchronization | NOT TESTED | Both use the same database, but mutation/read-back workflow was not run |
| Approved UI preservation | NOT VERIFIED | Changes were auth/backend focused; no pixel comparison performed |
| Production readiness | FAIL / NOT READY | No hosted integration, live MFA regression, release review, or production deployment is authorized |
| GitHub publication | NOT DONE | No branch pushed |

## Local repository state

ERP repository: `D:\VS Code\erp-admin-panel` (`codex/end-to-end-recovery`). Local commits include `81170aa`, `b5dfb7d`, `e60fd2f`, `fbe10f4` and `46b7acd`. The local demo SQL overlay is modified and one unverified `supabase/demo/start_local_edge.py` helper remains untracked and preserved. Android repository: `D:\VS Code\REVENEX-Android-App` (`codex/end-to-end-recovery`); demo-auth and result-pagination source changes remain uncommitted. No work was pushed, merged, or deployed.

## Prioritized remaining work

1. Configure `ADMIN_ACCOUNTS_ENABLED=true` in the isolated Edge Runtime, then deactivate the old synthetic Principal through the supported `admin-accounts` action and verify its session/data access is revoked. This is blocked by the current HTTP 503 function configuration.
2. Rerun Android unit/acceptance suites after fixing the Principal demo gate.
3. Execute synthetic CRUD, attendance, academics, notices, documents, invoice, payment and cross-client read-back workflows; record before/after IDs without exposing account secrets.
4. Run Razorpay Test Mode order/payment/refund and webhook tests; configure an HTTPS webhook endpoint if callback verification is required.
5. Configure Firebase and external email/Revenex AI only after their secure local values are provided.
6. Capture UI comparison evidence and update any Android/ERP README acceptance instructions.
7. Commit only verified changes locally, update this report with hashes, and verify both worktrees. Keep publication/deployment manual.



## 31 December 2026 current acceptance

The current [client delivery report](REVENEX_CLIENT_DELIVERY_MASTER_REPORT.md), [test results](REVENEX_COMPLETE_TEST_RESULTS.md), and [final push decision](REVENEX_FINAL_PUSH_DECISION.md) supersede historical status above.
