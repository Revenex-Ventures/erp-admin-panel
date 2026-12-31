# Revenex Final Overnight Release Report

Updated: 31 December 2026, local acceptance session

## Executive summary

The isolated demo authentication journey now works without Authenticator prompts for the fresh Principal and the other supported demo roles. The ERP browser passed email/password and School Code + Login ID journeys for all six synthetic roles. The fresh Principal's authenticated reads succeeded against all 24 Android dashboard snapshot tables. The Android Review unit suite, Android Supabase tests, ERP unit tests, ERP database suite, Edge Function tests, Deno entrypoint test, and ERP mock-browser E2E suite passed.

**DEMO READY: NO.** Role access is demonstrated, but full module-by-module browser/device CRUD acceptance is incomplete and genuine Razorpay Test Mode checkout remains paused pending the owner's credential rotation. A later authorized follow-up installed the APK, enabled isolated account administration, and verified local password recovery through Mailpit. The phone disconnected before latest-build physical dashboard retesting.

**READY FOR PRIVATE GITHUB PUSH: NO.** The configured destinations were previously identified as public; private repository URLs/remotes have not been supplied. No push was attempted.

**READY FOR PRODUCTION DEPLOYMENT: NO.** No hosted project was changed or tested during this session. No deploy, merge, or publication was performed.

## Product scope and preserved UI

Current isolated demo requirements use email/password or School Code + Login ID + password, followed directly by the role's authorized destination. Synthetic demo accounts and school data stay in `revenex-acceptance-local`. Production MFA/AAL2 policy is unchanged. The old synthetic Principal is left unchanged as instructed.

Excluded from this release scope: Firebase push/FCM, QR attendance and printed/expiring QR passes, Authenticator enrollment in the isolated demo, and troubleshooting or changing the old Principal. Manual attendance remains in scope.

No Android or ERP layout, typography, color, navigation, icon, spacing, or theme redesign was made. The Android change hides only the Authenticator management route in the local acceptance build. Pixel-level comparison was not performed, so exact visual equivalence is **NOT TESTED**.

## Principal data-loading defect and correction

The screenshot's failing table was not a database failure. The authenticated `GET /rest/v1/result_publication_scopes` query returned HTTP 200 and an exact empty result (`Content-Range: */0`); no PostgreSQL/PostgREST error code or error message was returned. The screen error came from a second Android Principal AAL2 check after the school snapshot loaded. The earlier sign-in check honored the server-confirmed demo marker, but the post-load check did not.

Android now carries the server-confirmed demo result through both Principal checks. That result is only consulted in the local acceptance build, whose backend URL is pinned to loopback. If the marker cannot be verified, normal MFA behavior remains. The isolated SQL overlay permits the active synthetic demo staff identity through its local tenant helper while retaining the school and session equality checks; canonical production migrations were not changed and RLS was not disabled.

The fresh identity `principal.fresh@revenex.test` was confirmed by local password authentication (HTTP 200), profile read (HTTP 200; active `PRINCIPAL`, the synthetic school and session), and reads of all 24 Android snapshot tables. Twenty-two requests returned HTTP 200; attendance and audit-log pages returned valid HTTP 206 responses with `Content-Range`. `result_publication_scopes` returned HTTP 200. No old Principal login was attempted.

## Authentication acceptance

| Surface and role | Email/password | School Code + Login ID | Result |
| --- | --- | --- | --- |
| ERP Principal (fresh identity) | PASS | PASS (`PRINCIPAL2`) | Principal dashboard; refresh and sign-out passed; no MFA prompt |
| ERP Administrator | PASS | PASS | Admin dashboard; refresh and sign-out passed; no MFA prompt |
| ERP Parent | PASS | PASS | Parent portal; refresh and sign-out passed; no MFA prompt |
| ERP Accountant | PASS | PASS | Accountant portal; refresh and sign-out passed; no MFA prompt |
| ERP Student | PASS | PASS | Authentication succeeded; ERP correctly refused the unsupported Student portal |
| ERP Teacher | PASS | PASS | Authentication succeeded; ERP correctly refused the unsupported Teacher portal |
| Android Principal | PASS in prior physical acceptance on the fresh identity | Latest APK installed; new-build dashboard run NOT TESTED after device disconnected | Prior fresh Principal dashboard showed school data without MFA; no old identity used |
| Android Teacher, Student, Parent | PASS in earlier physical acceptance | Edge endpoint pass in earlier acceptance | Earlier dashboard/portal evidence is retained; not rerun on the new APK during this session |

The current ERP browser run executed 12 journeys (six roles × two methods): 12/12 passed. Principal, Admin, Parent and Accountant dashboard sessions survived page refresh and signed out. Student and Teacher successfully authenticated, then hit the documented ERP role gate. The ERP service was restarted with a loopback-only local configuration and is running at `http://127.0.0.1:3000/`.

## Backend, Android and ERP synchronization

Android and ERP point to the same isolated local Supabase API/database. Android local acceptance is compiled for `http://127.0.0.1:54321`; ADB reverse was re-established for device `f34bbd1222` with `tcp:54321`.

The authenticated Principal read check covered the 24 Android snapshot relations and returned successful 2xx results, including students, teachers, classes/sections, attendance, homework/submissions, marks/exams, fees, notices, leave, documents/materials, transport, library, inventory, notifications, audit, memberships and publication scopes. This verifies authorized reads, not complete CRUD for each module.

The previously recorded ERP admissions-draft create/edit/delete flow passed. Existing prior physical evidence includes teacher attendance write and Parent read-back. This session did not execute every requested Android↔ERP workflow through both UIs. Current sync coverage by module:

| Workflow | Verdict | Evidence / limit |
| --- | --- | --- |
| Admissions draft CRUD | PASS | Prior ERP browser create/edit/delete; list read-back was empty afterward |
| Finalized admission and student account provisioning | PARTIAL | Later ERP UI enrolled a synthetic student through the validated workflow; student login provisioning and Android display remain NOT TESTED |
| Student profile edit/deactivation | PARTIAL | ERP UI edited the new student's parent name and confirmed persistence after reload; deactivation not tested |
| Faculty and class/subject assignment CRUD | PARTIAL | ERP Accounts UI created a disposable Teacher with a section assignment and exercised its active/deactivated lifecycle; Teacher dashboard assignment read-back remains NOT TESTED |
| Manual attendance | PASS (contract); PARTIAL (cross-app UI) | Android/ERP database suites pass; earlier physical attendance sync evidence exists; latest physical run pending |
| QR attendance | EXCLUDED BY PRODUCT DECISION | No QR implementation or test required |
| Homework and submissions | PARTIAL | Android backend contract tests pass; full Teacher-create → Student-submit UI journey not run this session |
| Marks, publication and report cards/PDF | PARTIAL | RLS/publication and report contract tests pass; complete Android role UI/PDF journey not run this session |
| Leave, notices and events | PARTIAL | Later ERP UI published, reloaded and edited a synthetic notice; Android delivery, leave and events full live journeys remain untested |
| Documents and uploads | PARTIAL | Storage/RLS/inspection tests pass; complete physical upload/download path not rerun |
| Fees, invoices and counter collection | PARTIAL | Later ERP UI enrolled a synthetic ₹5,000 fee student, adjusted the structure to ₹5,100, reloaded it, issued a ₹100 local cash counter receipt and confirmed ₹5,000 outstanding after reload; Android invoice and genuine checkout remain untested |
| Transport, library and inventory | PARTIAL | Later ERP UI added, reloaded and edited a synthetic library book, inventory asset and transport route; allocation, issue/return, removal and Android read-back remain untested |
| School onboarding, settings, PTA, expenses, scholarships | PARTIAL | Real PostgreSQL contract suites pass; complete actual-interface CRUD not run |
| Account management | PASS for tested lifecycle | Follow-up enabled the isolated demo worker: Principal list HTTP 200 after worker restart; ERP UI created a disposable Teacher with section assignment, reloaded, deactivated, reloaded, reactivated, and deactivated again. The old Principal remains unchanged |

## Razorpay and financial integrity

The native Android Standard Checkout code path remains present: Android asks the payment Edge Function for an order and invokes the Razorpay SDK; server code owns amount/order verification and ledger settlement. Unit and PostgreSQL tests cover server-controlled amounts, captured/failed/cancelled states, retries, idempotency, refunds, invoice balance and authorization boundaries.

No real provider checkout, cancellation, failure, webhook callback, or refund was performed in this session. The previously exposed Test Mode credentials are not used. The owner is rotating them separately. Provider verification remains **BLOCKED** until a fresh uncompromised Test Mode key ID, key secret and webhook secret are present in `%LOCALAPPDATA%\Revenex\secrets\razorpay-test.env`; do not use Live Mode. Localhost cannot receive a Razorpay webhook callback without a reachable HTTPS Test Mode endpoint.

Local controlled PostgreSQL refund/idempotency tests passed. They do not substitute for native provider checkout. No financial or audit history was edited or removed.

## Email, AI and other providers

Firebase push is excluded. No Firebase client/server secret was requested or used.

Local Mailpit on port 54324 later returned HTTP 200. A new Student password recovery email was captured, its link opened in the ERP, the password was saved to ignored secure local configuration, and independent password sign-in passed. Other message types and external inbox delivery remain NOT TESTED. Provider template path is `%LOCALAPPDATA%\Revenex\secrets\provider-integrations.env.template`; external hook delivery requires `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `AUTH_EMAIL_HOOK_SECRET`, `AUTH_EMAIL_ENABLED`, `AUTH_EMAIL_ALLOWED_REDIRECTS`, and a matching `ADMIN_INVITE_REDIRECT` plus Auth hook/redirect configuration.

The Deno AI entrypoint passed its anonymous-caller rejection test. A real AI provider call was not made. Optional server configuration names are `OPENAI_API_KEY`, `OPENAI_MODEL`, and `REVENEX_AI_ENABLED`.

## Supabase, Edge Runtime and migration status

The Login ID 503 root cause was the missing canonical Edge container alias on the shared Docker network. The existing container was repaired previously with Docker service discovery and passed restart verification; six Login ID role requests returned HTTP 200 after the repair. The current ERP browser run again passed all six roles through both methods.

Docker’s network repair helper at `supabase/demo/start_local_edge.py` was rewritten to reconcile aliases and restart policy in place. It never stops, removes, renames or recreates containers and never reads environment values. Its two mocked unit tests pass. Actual helper execution is **BLOCKED** in this session because WSL user `prashil_dalvi` cannot access `/var/run/docker.sock` and `sudo -n` reports that interactive authentication is required. Do not grant or print credentials; the operator must run the helper with authorized Docker access if the alias ever needs repair.

In an authorized follow-up, the local account administration function was enabled in a separate demo Edge worker with `ADMIN_ACCOUNTS_ENABLED=true` and `REVENEX_DEMO_STACK=true`; its server-confirmed synthetic actor check remains mandatory. The preserved original worker was left running. `supabase/demo/start_account_edge.py` documents the in-place local Docker service alias and sibling startup. After a full demo worker restart, authenticated Principal account listing returned HTTP 200 and the ERP account lifecycle passed. No database or volume was reset.

Reviewed migration regression, including school onboarding and linked-child payment-order read policy, passed the local isolated database suite. No hosted migration was applied. The demo SQL overlay stays outside canonical migration files.

## Automated verification

| Suite | Result |
| --- | --- |
| ERP lint | PASS; existing warnings remain |
| ERP TypeScript + Vite production build | PASS; Vite reports a large bundle chunk |
| ERP Vitest | PASS: 98/98 across 19 files using one worker |
| ERP mock Playwright | PASS: 38/38 |
| ERP PostgreSQL/RLS migration regression | PASS: 36/36, 0 failed, 0 blocked |
| ERP Edge Function Node tests | PASS: 106/106 |
| Edge alias helper Python unit tests | PASS: 2/2; real Docker invocation blocked by socket access |
| Android Review JVM | PASS: 230 tests, 0 failures, 0 errors, 3 skipped, 62 suites |
| Android Supabase tests | PASS: 142 PostgreSQL/RLS checks, 25 Razorpay handler tests, and 75 Node tests |
| Android live Supabase adapter | PASS: 2/2 local acceptance tests |
| Android-to-ERP attendance read-back | PASS: Parent ERP browser saw Android-written roll call after reload |
| Deno AI entrypoint | PASS: 1/1 on Deno 2.9.10 |
| Local secret history scan | PASS: 14 known credential entries checked in each repository; no matching blobs in reachable refs/reflogs |

The first ERP Vitest attempt ran in parallel with Gradle and database work and could not start workers. It was rerun serially and passed 98/98. The first full database run had a temporary PostgreSQL teardown error in transport allocation; its standalone test and the subsequent uncrowded 36/36 full run passed.

## Physical device, APK and crashes

Device `f34bbd1222` is authorized and the isolated acceptance package `com.revenex.erp.acceptance` is already installed. `adb reverse tcp:54321 tcp:54321` is active. The package is side-by-side and no `pm clear`, uninstall, or data deletion was used.

The prior fresh-Principal physical acceptance showed the dashboard and actual school data. The latest source changes built successfully at `D:\VS Code\REVENEX-Android-App\app\build\outputs\apk\review\app-review.apk` (`versionName=1.0-acceptance`, SHA-256 `99E38F0BC4FAF7C07B094AD70295EE1D3512D53DF532F5CA2D2D800227D07E22`). After the operator approved USB installation, `adb install -r` returned `Success` without clearing data. The package launched and the captured log window contained no fatal app exception or ANR. The phone then disconnected; latest-build Principal dashboard and cross-app physical UI retesting remain NOT TESTED.

## Credentials and sensitive data

The new Principal password is held only in ignored local configuration at `D:\VS Code\erp-admin-panel\.local\revenex-acceptance-accounts.json`. Do not copy it into Git, reports, terminal output or APKs. The local Supabase public key is supplied only to debug/review acceptance build configuration; server secrets are not compiled into Android.

An earlier diagnostic exposed credential values in a conversation/tool result. The affected variable names include `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, `SUPABASE_INTERNAL_PUBLISHABLE_KEY`, `SUPABASE_INTERNAL_SECRET_KEY`, `SUPABASE_INTERNAL_JWT_SECRET`, and `SUPABASE_JWKS`. Values are intentionally omitted. Known current local credentials were searched across reachable Git refs/reflogs in both repositories; no matches were found. The owner’s Razorpay rotation remains pending, so provider calls remain paused.

## Git and delivery state

Both worktrees use branch `codex/end-to-end-recovery`; both are clean after the local commits. ERP acceptance implementation commit: `5aaeec8a632ca7610dc0919bec7d302a9dc5283c` (`test: document isolated demo acceptance and harden local edge setup`), followed by a docs-only report commit. Android latest commit: `c4a598e693145920aafb95971a7d3ce964bb87aa` (`fix: allow server-confirmed local demo principal session`). A scan of 491 ERP and 1,734 Android reachable Git blobs checked 14 known credential entries and found no matches. No force push, GitHub push, merge, or deployment occurred.

Private GitHub URLs are still missing. Do not push to the configured public destinations. After the owner configures a private remote, the safe branch-only command pattern is:

```powershell
git -C 'D:\VS Code\erp-admin-panel' push <PRIVATE_ERP_REMOTE> codex/end-to-end-recovery
git -C 'D:\VS Code\REVENEX-Android-App' push <PRIVATE_ANDROID_REMOTE> codex/end-to-end-recovery
```

## Remaining work, ordered

1. Reconnect the physical Android device and test the fresh Principal dashboard on the installed APK.
2. Adapter integration and Android-written attendance → ERP Parent browser read-back passed in this session.
3. Extend the successful disposable account lifecycle to Student and Parent provisioning and verify Android role access. Keep the old Principal unchanged.
4. Extend the successful Mailpit password recovery test to invitation and notification templates; external delivery still requires approved provider configuration.
5. After the owner confirms Razorpay credential rotation, perform Test Mode native checkout and webhook/refund verification using the secure file only.
6. Complete remaining actual-interface module CRUD and cross-application read-back that is currently marked PARTIAL or NOT TESTED.
7. Record the successful APK build hash above, commit verified Android/ERP changes, verify both worktrees, and wait for private GitHub URLs before preparing publication.

## Morning demonstration sequence

1. Open ERP at `http://127.0.0.1:3000/` and sign in as the fresh Principal (credentials are in ignored local config).
2. Show Student Management and the synthetic school roster.
3. Open Faculty/Class assignment and Manual Attendance; use the synthetic Teacher login in Android.
4. Show the Teacher attendance/assignment view, then sign in as Student and open homework/fees.
5. Show the existing invoice and payment history. Razorpay checkout is a **blocked Test Mode step** until credential rotation is confirmed.
6. Return to the ERP dashboard and show synchronized records and financial balances.

