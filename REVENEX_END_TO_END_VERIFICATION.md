# Revenex end-to-end verification

29 December 2026. Scope covers the Android integration based on `b184700` and ERP integration based on `98c2d48`. Local recovery branches are `codex/end-to-end-recovery` in both repositories; the reviewed implementation commits are Android `4c01b91a` and ERP `88a262c2`, `f57a395a`.

## Recovery and preservation

All four worktrees were inspected with untracked files included. The branches, remote refs, detached checkout at `6600859`, reflog objects and Android stash `dd6cc3a` were captured in two local Git bundles. Bare restores passed object verification and contained all reflog commits. Ignored local properties, relevant logs and the hosted-inventory file were copied separately and hash-verified. The recovery location is under `%LOCALAPPDATA%/RevenexRecovery/20261229-191614`. It contains private local configuration.

| Historical work | Finding |
| --- | --- |
| `891e326` | Android UI and operations integration candidate. Its QR entry points, eight migrations and AI additions are absent from the approved integration. Its historical suite passed 45 tests, including card, preview, scan, monthly summary, fee and AI cases. |
| `f834e19`, `7001e5d` | Backend report summary and Android adapter. Approved Android derives report data from authorized marks, published results and attendance summaries. Hosted contains a report summary RPC and wrapper absent from the current source chain. Adopt the canonical response and authorization contract before wiring it in. |
| `78f7eef` | Monthly RPC and AI tool absent from current source. The current attendance view supports session and configured periods, with different calculation semantics. The historic monthly AI tool remains unintegrated. |
| `e374c71` | Cash collection is superseded by the ERP cash/cheque and receipt contracts. The historical scheduled fee reminder RPC/job was absent from the hosted inventory. |
| `a4ed057` | PDF export and basic resource cleanup were already integrated. Recovered and hardened cleanup around the rendering phase in both PDF renderers. |
| `1595ee5` | Expiring pass issuance, consumption and retry are absent from the approved clients and hosted inventory. The old write path predates current authorization and register handling. |
| `57302ce`, `4abfdc8`, `83e3788` | Printed card, identity preview and demo fixture. Card issuance, lookup, scan, revocation and allocation exist in the hosted snapshot. Their definitions and integration are missing from canonical source. Historical demo setup was retained in recovery storage. |
| `stash@{0}` | QR UI and profile allocation overlap the historical integration or hosted inventory. Its date fix is covered by the approved India-time school-date helper. Its direct attendance upsert is superseded by the versioned register RPC. No stash changes were applied wholesale. |

`git cherry` found all ten historical patches unique against the approved Android head. Source and behavior comparisons above account for features integrated through different patches. Neither historical Android branch replaced the approved frontend.

## Changes

- ERP now routes Google OAuth through portal authentication and keeps invite and password recovery sessions isolated. Existing browser coverage now explicitly selects temporary-password provisioning and exercises the Parent portal without an MFA challenge. Clean npm installation and Android checkout discovery were repaired. Disposable PostgreSQL cleanup retries transient Windows file locks.
- Android has an offline device suite for the four mobile demo dashboards and a published report PDF. A separate local-acceptance package uses USB loopback for the isolated stack. Android release configuration requires HTTPS.
- The ERP repository includes a read-only catalog comparison tool, a local acceptance fixture provisioner and an Auth/Mailpit smoke suite.
- A new ERP migration expands read-only payment-order visibility to a Student and linked Parent for the child's fee, while retaining school/session checks, deactivation cut-off and the existing write boundary. The Parent portal can now display the online receipt behind a Student-paid order.

## Supabase reconciliation

The saved operator snapshot lists 66 tables, one view, 180 functions, 176 policies, 88 triggers, 306 constraints and eight active Edge Functions. Migration history and deployed Edge source bytes were unavailable. The raw comparison file is `test-results/operator-schema-comparison-1798552198910.json`.

| Category | Matching | Source only | Hosted only | Differences |
| --- | ---: | ---: | ---: | ---: |
| Relations | 66 | 1 | 1 | 0 |
| Columns | 481 | 17 | 8 | 0 |
| Functions | 30 | 3 | 13 | 137 |
| Policies | 172 | 1 | 1 | 3 |
| Triggers | 87 | 0 | 1 | 0 |
| Constraints | 301 | 434 | 5 | 0 |

Migration 45 is the identified source-only onboarding change in the pre-change comparison. The new migration 46 is also local-only and must undergo deployment review. The hosted-only card table, allocation trigger and associated wrappers are a source recovery gap. School-profile policy checks and function definitions/grants need operator comparison against the actual definitions. The raw comparison used PostgreSQL 19 locally and 17.11 in the hosted snapshot. The local catalog includes 417 additional named not-null constraints for columns already compared separately. Of 137 shared function differences, 117 include a definition fingerprint difference and 20 are ACL-only. A second read-only comparison using local PostgreSQL 17.12 found 115 raw definition differences and 53 after normalizing source line endings. The remaining fingerprints require definition-level review.

The local `revenex-acceptance-local` project applied the original 61 migrations plus migration 46 with Supabase CLI and Docker. Six synthetic school accounts, three school-scoped login IDs, a teacher assignment and a parent-student link were created. Actual Auth went through GoTrue and School Code sign-in ran through the local Edge Function. The school payment setting was enabled for Test Mode in this isolated database only. No hosted DB, storage, users or production resources were written.

The final backend regression runner passed all 36 suites with no failures or blocks. Evidence is `test-results/backend-regression-1798569341545.json`. An earlier concurrent run timed out on two suites during host contention; both subsequently passed alone and in the complete rerun. Concurrency covered simultaneous enrollments, payment settlement, refund recording, push claims, account deactivation and quotas. The full SQL suite reported 85 PASS, zero FAIL and zero statement errors. Android `assembleDebug`, `testDebugUnitTest`, `lintDebug`, `lintReview` and `verifyNoFirebaseDependencies` completed successfully; the debug unit XML reports 228 tests, zero failures, zero errors and one skipped.

## Module results

PASS in this table applies to the stated test layer. Physical and provider acceptance are recorded separately.

| Area | Status | Evidence |
| --- | --- | --- |
| Six role accounts, provisioning, school code, logout | PASS | Local Auth adapter smoke verified each real password grant and profile, School Code + Login ID session, linked student RLS and logout. |
| Tenant isolation, account status and role-scoped access | PASS | Disposable backend suites exercised separate tenants, deactivated accounts, guarded staff writes and role-scoped reads. |
| ERP builds, types and components | PASS | `npm ci`, `npm run test -- --maxWorkers 2` (98), `npm run lint` (warnings), and `npm run build` including TypeScript. |
| ERP browser flows | PASS | 38 Chromium mock-backed tests cover OAuth routing, recovery and invite form, MFA, admissions, faculty, structure/timetable, attendance, fee structures, counter billing/receipts, next-year fees, scholarships, notices, leave, parent links, accounts, library, inventory, PTA, transport, events, expenses, school settings, reports, audit, documents and refund UI. |
| ERP browser with real local Auth | PASS | Principal, Admin and Accountant completed TOTP enrollment and verified session after refresh. Parent reached the linked-child portal, refreshed and signed out. Student and Teacher were correctly refused by the ERP web portal. Evidence is in `test-results/local-browser-acceptance.json`. |
| Assignments, marks, results, attendance periods, private documents | PASS | Current Android Supabase test suite passed RLS, publication boundaries, result completeness, document inspection, notification scoping and reporting. |
| Printed QR, identity preview, expiring QR attendance and QR camera | BLOCKED | Legacy behavioral evidence exists. The canonical card implementation and current device flows need integration and verification. |
| AI report access and scheduled fee reminders | BLOCKED | Historical tests cover both. Current provider/model access and delivery are unverified. |
| Invitation and password recovery | PASS | Mailpit returned the actual Parent invitation and Student recovery messages. Opening the Student link in ERP saved a new password, and an independent GoTrue sign-in accepted it. External email delivery remains pending. |
| Attendance, homework, result, payment, notices and leave notification delivery | NOT TESTED | Database outboxes and notification authorization have local test coverage. End-user email or FCM delivery and receipt remain unverified. |
| Physical Android cold launch, four role dashboards, navigation, restart, PDF export, camera, file upload, offline recovery, notification permission, crash/ANR observation | BLOCKED | ADB verified the phone and reverse mapping. Two side-by-side APK installation attempts returned `INSTALL_FAILED_USER_RESTRICTED`. Existing packages and their data were preserved. |
| Android cold-start session restoration | NOT TESTED | The current Android Auth client explicitly keeps sessions in memory. A cold start requires school sign-in. Browser session restoration passed on the isolated backend. |
| Razorpay Test Mode order, Standard Checkout, callback and capture | PASS | A real Test Mode order for a synthetic ₹5,000 fee opened in Razorpay Standard Checkout. The provider demo bank Success path completed. The local payment handler verified the callback with the provider, settled one ledger credit and issued one receipt. A later status lookup returned paid with the receipt. Evidence is in ignored `test-results/local-razorpay-checkout.json`. No real money was moved. |
| Payment webhook signature and replay | PASS | A bad signature returned HTTP 400. Two signed local webhook replays fetched the captured payment from Razorpay and returned the same receipt; one receipt row and one ledger credit remained. This was locally generated delivery to the isolated Edge route, not provider-to-localhost delivery. Evidence is in `test-results/local-razorpay-webhook.json`. |
| ERP payment read-back | PASS | The ERP Parent portal showed the ₹5,000 paid fee after a full browser reload. Its receipt notification appeared, but the Online receipts list was initially empty. Migration 46 corrected the linked-child order read policy; the list now shows the actual receipt. Evidence is in `test-results/local-razorpay-erp-readback.json` and the post-migration browser check. |
| Actual Razorpay Test refund | PASS | Principal requested a 100-paise refund. Self-approval was denied; Admin approved using a separate real TOTP-verified session. Razorpay Test Mode returned PROCESSED and the ledger changed from 500000 to 499900 paise. The ERP Parent portal showed the refund transaction, online receipt and ₹1 due after reload. An invalid refund webhook signature was denied and two locally signed replays left one reversal after provider read-back. Evidence is in `test-results/local-razorpay-refund.json`, `test-results/local-razorpay-refund-erp.json` and `test-results/local-razorpay-refund-webhook.json`. |
| Razorpay failure, mismatch and retry safeguards | PASS | Android payment handler suite passed 25 tests with simulated provider responses. ERP database and refund handler suites cover authorization, mismatch, idempotency, independent approval and ledger reversal. Actual provider failure and cancellation were not completed on a device. |
| Native Android checkout, provider webhook delivery and device reopen | BLOCKED | The connected phone refused both side-by-side APK installs, then disconnected from ADB. Razorpay cannot directly deliver a webhook to an unexposed localhost route; no external forwarding was configured. Device reopen was not tested. The reference video is pending for presentation work. |
| Android-to-ERP attendance synchronization | PASS | `LocalSupabaseAttendanceAcceptanceTest` ran the Android Review data adapter against the isolated stack. A Teacher marked the register, the Android Parent adapter read the same entry, and the ERP Parent browser displayed it after reload. Local screenshot evidence is under `.local/acceptance-android-attendance-in-erp.png`. This was JVM adapter and browser evidence. |
| Shared payment and refund in Android | PASS | The Android Review data adapter signed in as Student and Parent independently. Both read the captured ₹5,000 payment, then after the provider Test refund read ₹4,999 paid, ₹1 due and the refund transaction from the same `acceptance_fee` record. Both local adapter tests passed with no skips. This is JVM adapter evidence; the physical app checkout remains untested. |
| Remaining cross-platform scenarios | BLOCKED | ERP-to-Android writes and the remaining module combinations still require app-level verification on a device. |

## GitHub branches

Both repositories use `codex/end-to-end-recovery`. Android recovery and acceptance commits include `4c01b91a`, `5b2896a` and `a265f80`. ERP integration, report and linked-child receipt commits include `88a262c2`, `f57a395a`, `25fcaea`, `8699a27` and `3139cda`. The worktrees retain all original branches, stashes and recovery bundles. Git Credential Manager Device Code authorization selected `Prasanna-cyber77`; repository-specific namespaces and full-path credential lookup keep that token separate from existing personal credentials. GitHub API authenticated reads showed pull and push permission for both configured origins. Fetch and push dry runs passed without remote changes. GitHub API reports both origins as public (`private: false`), contrary to the expected private status. Actual branch pushes await confirmation of the destination.

## Credential and sensitive-data review

No branch was pushed. Gitleaks 8.30.1 scanned both local histories across branches and reflogs. It reported three generic-key matches in historical ERP mock code and one in an Android configuration test; all were eight-character mock/test literals, with none present at either current HEAD. The Android repository's own `scripts/check_secrets.py --history` also passed. Raw scanner reports are stored only in a restricted local directory outside Git.

An exact-value scan covered 437 ERP and 1,721 Android history blobs, with no oversized blobs skipped. None contained the currently configured Razorpay Test keys or webhook secret, local Supabase service/JWT secrets, or six generated acceptance passwords. Historical filenames contained no committed `.env` secrets, `local.properties`, `google-services.json`, private-key files or signing keystores. The tracked `.env.example` has an empty publishable-key field; the historical `secrets.defaults.properties` contains a Test Mode placeholder ID. The active credentials and local evidence are ignored or outside both repositories; the Windows Razorpay file is limited to the current user and SYSTEM, and the WSL Edge env files are root-only mode 600.

The history contains plausible contact emails on real domains and 10-digit phone candidates in synthetic samples, mock fixtures, tests and release documents. Their ownership cannot be established from source alone. Before any public release, review `app/src/main/java/com/example/data/repository/SampleData.kt`, `mock/fixtures.json`, `e2e/auth.spec.ts` and the release handover documents with the data owner; use reserved synthetic domains and numbers wherever those records are demonstrations. A project-shaped Supabase URL in an Android release-preparation test did not match the private operator inventory. Existing public GitHub origins remain a separate publication decision.

## Deployment and rollback

This is a local acceptance candidate. Production readiness remains blocked by physical testing, full cross-platform acceptance, provider delivery and recovery of hosted-only definitions. Do not replay the migration chains on the existing project. First capture fresh read-only catalog definitions and deployment revisions and confirm the source of each hosted wrapper. Reproduce and exercise each approved targeted change on isolated Supabase, including school isolation, AAL2 and existing receipt/mark/attendance invariants.

The onboarding candidate is the existing migration 45. Review and approve the policy and actual catalog gap before applying it independently. Keep the onboarding UI feature gate off until operator acceptance. If the workflow must be withdrawn, disable the feature entry and revoke its execution grants through a reviewed forward change. Preserve schools, audit records and submitted onboarding evidence.

Migration 46 addresses the linked-child online receipt gap. Compare the actual hosted `payment_orders_read` policy to the reviewed source definition before any deployment. Apply this one policy change separately after approval, then check that a linked Parent and Student can see the same receipt while an unlinked, deactivated or cross-school account cannot. The verified rollback is a forward migration restoring the previous reviewed policy definition; do not delete orders or receipts.

For app rollback, redeploy the previous verified commit and compatible Edge artifact. Preserve existing mobile installs and user data. For backend rollback, use a reviewed forward correction with verified backups, preserve the existing ledger and tenant records, and repeat the affected acceptance checks. No production deployment or real financial transaction was performed.

## Overnight verification addendum (30 December 2026)

Re-verified on Android `a265f80` and ERP `b0200d2` (both `codex/end-to-end-recovery`), with Isha's approved UI baseline (`7b6b795`) confirmed as an ancestor of Android `HEAD` and `origin/design/prelogin` having zero commits ahead of `7b6b795`.

- **ERP `oxlint` / build:** PASS (0 errors, 16 warnings; `tsc -b && vite build` 3.86s).
- **ERP Vitest (`--pool=threads --maxWorkers=1`):** PASS (19/19 files, 98/98 tests). Default forks pool timed out under WSL Docker load.
- **ERP Edge Function tests:** PASS (106/106).
- **Android Edge Function tests (Node):** PASS (76/76; `assistant-entrypoint.test.mjs` requires Deno, not installed on Windows host).
- **Android Supabase PGlite SQL:** PASS (`rls.test.mjs`, `razorpay-edge.test.mjs` 25/25, sequential `--test-concurrency=1` 39/39). Parallel execution hit Wasm OOM.
- **Android Python Supabase tests:** PASS (7/7).
- **Android hygiene & APK boundary:** PASS (`check_secrets.py`, `check_docs.py`, `check_apk_boundary.py` on `app-debug.apk`).
- **Android debug unit XML (`a265f80`):** 61 suites, 228 tests, 0 failures, 0 errors, 1 skipped (`HostedShowcaseAcceptanceTest`).
- **Live cross-app sync (`revenex-acceptance-local`, `127.0.0.1:54321`):** 36/37 PASS, 1 FAIL. Verified 6-role Auth/profiles, token refresh, 5-role student roster read, 4-role fee ledger balance (`total=500000, paid=499900, pending=100, txSum=499900`), Accountant mutation denial (0 rows updated), Teacher fee/order isolation, Migration 46 `razorpay_orders` reads (Student & Parent), notice/leave denials (`42501`), `child_transport` RPC, Teacher↔Parent attendance sync & stale-version guard (`23514`), Storage anon denial (HTTP 400), Realtime publication (23 tables), and logout. **New confirmed finding:** `revenex-ai` returned HTTP 500 `WORKER_ERROR` on unauthenticated POST because `/var/tmp/sb-compile-edge-runtime/functions/revenex-ai/prompt.md` is missing from the local Edge Runtime bundle despite `static_files` in `supabase/config.toml`.

See [MORNING_HANDOFF.md](docs/MORNING_HANDOFF.md), [BACKEND_IMPLEMENTATION_STATUS.md](docs/BACKEND_IMPLEMENTATION_STATUS.md), [ANDROID_ERP_INTEGRATION_MATRIX.md](docs/ANDROID_ERP_INTEGRATION_MATRIX.md), [SUPABASE_DEPLOYMENT_CHECKLIST.md](docs/SUPABASE_DEPLOYMENT_CHECKLIST.md), and [PHYSICAL_DEVICE_TEST_CHECKLIST.md](docs/PHYSICAL_DEVICE_TEST_CHECKLIST.md).

## Backend completion session (30 December 2026, afternoon)

- **`revenex-ai` fixed:** Generated `supabase/functions/revenex-ai/prompt.mjs` from `prompt.md`, updated `index.ts` to import `ASSISTANT_PROMPT` (eliminating runtime `Deno.readTextFile` failures in compiled Edge workers), and added a drift-prevention regression test (`assistant-edge.test.mjs` now **19/19 PASS**; Android Node Edge suite **77/77 PASS**). Verified live against `revenex-acceptance-local`: unauth → **HTTP 401**, authenticated (AI disabled) → **HTTP 503**, forged `role` → **HTTP 400**.
- **Live cross-app sync:** Re-ran all 37 checks — **37/37 PASS, 0 FAIL**.
- **Edge 503 root cause confirmed:** `admin-accounts` (`ADMIN_ACCOUNTS_ENABLED !== 'true'`) and `push-dispatch` (`PUSH_DISPATCH_ENABLED !== 'true'` / missing Firebase service account) are intentional fail-closed gates.
- **Physical device prep script:** Added `D:\VS Code\REVENEX-Android-App\scripts\prepare-physical-device.ps1` (non-destructive; checks ADB, APK boundary, local backend health, sets `adb reverse tcp:54321 tcp:54321`, installs with `-r`, launches app). Dry-run verified without phone (exits code 5 with actionable message).
- **Historical QR/card audit:** Confirmed `202611010013_printed_student_cards.sql` and `202611010014_card_lookup.sql` (from `891e326`) predate ERP `deactivated_at` and `erp_private.aal2()` guards. Per `MIGRATION_OWNERSHIP.md`, they were NOT blindly cherry-picked with old `20261101*` timestamps; any future canonical adoption should be a forward ERP migration (`202612300047_*`) reconciled against hosted definitions.

## Physical device acceptance (30 December 2026, evening)

See [PHYSICAL_DEVICE_END_TO_END_REPORT.md](docs/PHYSICAL_DEVICE_END_TO_END_REPORT.md). Executed directly on physical Xiaomi `22111317I` (`f34bbd1222`) using side-by-side `com.revenex.erp.acceptance` over `adb reverse tcp:54321` (existing `com.revenex.erp` v1.1.4 preserved untouched).
- **13/15 physical checks PASS**, **0 crashes / 0 ANRs**, including live Student/Teacher Auth, live Fees (`₹5,000` / `₹4,999` / `₹1`), live `Check payment status` receipt (`pay_UHxPCbaZ1wmHvC`), Inbox, Profile, cold-start session behavior, My classes, and live **Teacher attendance save → PostgreSQL verified** (`4369a901-a31e-4b1c-a552-799cb65ec5f0`).
- **Real defect caught & fixed in source:** `StudentFinance.kt` line 240 filtered out `REFUNDED` transactions from `Payment history`. Fixed to include `REFUNDED` (needs APK rebuild + physical retest).
- **Deno 2.9.10:** `assistant-entrypoint.test.mjs` passed (`1/1`, 58ms).
