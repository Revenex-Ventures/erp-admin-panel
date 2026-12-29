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

Migration 45 is the identified source-only onboarding change. The hosted-only card table, allocation trigger and associated wrappers are a source recovery gap. School-profile policy checks and function definitions/grants need operator comparison against the actual definitions. The raw comparison used PostgreSQL 19 locally and 17.11 in the hosted snapshot. The local catalog includes 417 additional named not-null constraints for columns already compared separately. Of 137 shared function differences, 117 include a definition fingerprint difference and 20 are ACL-only. A second read-only comparison using local PostgreSQL 17.12 found 115 raw definition differences and 53 after normalizing source line endings. The remaining fingerprints require definition-level review.

The local `revenex-acceptance-local` project applied all 61 migrations with Supabase CLI and Docker. Six synthetic school accounts, three school-scoped login IDs, a teacher assignment and a parent-student link were created. Actual Auth went through GoTrue and School Code sign-in ran through the local Edge Function. The school payment setting was enabled for Test Mode in this isolated database only. No hosted DB, storage, users or production resources were written.

The backend regression runner passed 33 of 35 suites in its last concurrent run; its concurrency and full RLS suites timed out during host contention. Both were rerun individually and passed. Concurrency covered simultaneous enrollments, payment settlement, refund recording, push claims, account deactivation and quotas. The full SQL suite reported 85 PASS, zero FAIL and zero statement errors. Android `assembleDebug`, `testDebugUnitTest`, `lintDebug`, `lintReview` and `verifyNoFirebaseDependencies` completed successfully; the debug unit XML reports 228 tests, zero failures, zero errors and one skipped.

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
| ERP payment read-back | PASS | The ERP Parent portal showed the Test Mode online receipt and ₹5,000 paid fee after a full browser reload. Evidence is in `test-results/local-razorpay-erp-readback.json`. |
| Razorpay failure, mismatch and Test refund authorization | PASS | Android payment handler suite passed 25 tests with simulated provider responses. ERP database and refund handler suites cover authorization, mismatch, idempotency, independent approval and ledger reversal. |
| Native Android checkout, provider webhook delivery, actual refund and device reopen | BLOCKED | The connected phone refused both side-by-side APK installs, then disconnected from ADB. Razorpay cannot directly deliver a webhook to an unexposed localhost route; no external forwarding was configured. An actual provider Test refund and device reopen were not performed. The reference video is pending for presentation work. |
| Android-to-ERP attendance synchronization | PASS | `LocalSupabaseAttendanceAcceptanceTest` ran the Android Review data adapter against the isolated stack. A Teacher marked the register, the Android Parent adapter read the same entry, and the ERP Parent browser displayed it after reload. Local screenshot evidence is under `.local/acceptance-android-attendance-in-erp.png`. This was JVM adapter and browser evidence. |
| Shared paid fee in Android | PASS | The Android Review data adapter signed in as Student and Parent independently and read the captured ₹5,000 payment and zero due from the same `acceptance_fee` record. Both local adapter tests passed with no skips. This is JVM adapter evidence; the physical app checkout remains untested. |
| Remaining cross-platform scenarios | BLOCKED | ERP-to-Android writes and the remaining module combinations still require app-level verification on a device. |

## Deployment and rollback

This is a local acceptance candidate. Production readiness remains blocked by physical testing, full cross-platform acceptance, provider delivery and recovery of hosted-only definitions. Do not replay the migration chains on the existing project. First capture fresh read-only catalog definitions and deployment revisions and confirm the source of each hosted wrapper. Reproduce and exercise each approved targeted change on isolated Supabase, including school isolation, AAL2 and existing receipt/mark/attendance invariants.

The onboarding candidate is the existing migration 45. Review and approve the policy and actual catalog gap before applying it independently. Keep the onboarding UI feature gate off until operator acceptance. If the workflow must be withdrawn, disable the feature entry and revoke its execution grants through a reviewed forward change. Preserve schools, audit records and submitted onboarding evidence.

For app rollback, redeploy the previous verified commit and compatible Edge artifact. Preserve existing mobile installs and user data. For backend rollback, use a reviewed forward correction with verified backups, preserve the existing ledger and tenant records, and repeat the affected acceptance checks. No production deployment or real financial transaction was performed.
