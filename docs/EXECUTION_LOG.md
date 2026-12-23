# Backend execution log

## 15 December 2026 — role-specific recovery confirmation

The successful live recovery belonged to the synthetic ACCOUNTANT profile. The account-link page now reads the authenticated user's own profile after saving the password. STUDENT and TEACHER confirmations direct the user to Revenex Android and omit the web sign-in link. ADMIN, PRINCIPAL, ACCOUNTANT and PARENT retain the web sign-in link; server profile/role gates still decide the destination. Added a Student regression test. Focused AccountLink tests 9/9 and current Admin build passed. This is local source only; existing Vercel production remains an older build.

## 15 December 2026 — live recovery accepted

The owner confirmed the newest authorized recovery email opened the corrected local account page, saved a new synthetic password, and signed in to the correct role dashboard. A read-only Auth query independently observed a later sign-in and user update with no recovery token remaining. Live local recovery is PASS. The exact defect was the former refresh-token minimum of 16 characters versus the 12-character token issued by hosted GoTrue. Focused regression 19/19 and build exit 0. Production acceptance still requires a current Vercel deployment with SPA fallback and a separately tested production-domain link. No production deployment was performed.

## 15 December 2026 — recovery callback evidence and browser harness limit

Confirmed actual hosted recovery redirect shape from sanitized local history. Its refresh token length is 12; the earlier client parser minimum was 16. Current source accepts the shape and a local browser at port 3000 displayed the form and scrubbed the fragment. Focused callback tests 19/19 and build passed. Requested one fresh recovery email for owner password-save and new-password login acceptance. Cleaned the two temporary browser-history copies after inspection. Added a Playwright regression for the synthetic hosted shape; separate Vite port 5174 timed out before DOM content on three isolated attempts, including IPv4. This browser harness failure remains open; no claim of full browser suite pass for the new case. Existing production Vercel lacks the current callback route and still requires a separate approved deployment.

## 15 December 2026 — recovery link root cause and final live attempt

Inspected only parameter names and token lengths from the local browser's recovery history. The Supabase verify redirect contained a valid recovery session with a 12-character refresh token. The previous callback parser required at least 16 characters and returned invalid before password entry. Current parser accepts the observed shape; a local browser opened the captured callback, displayed the form and scrubbed its URL without consuming the token. Added a focused 12-character regression test. Targeted Vitest 19/19 and current Admin build passed. Sent one fresh recovery request to the authorized synthetic mailbox, API status 200. Final password-save/new-password-login acceptance is pending owner result. A separate Playwright run timed out during page navigation and is being retried with document-ready navigation; do not claim it passed until exit 0.

## 15 December 2026 — completed local regression and physical Review launch

Full backend regression passed 35/35, zero failed/blocked, exit 0. Original receipt test-results/backend-regression-1797304109525.json. Extended expired-link browser navigation passed after explicit destination/readiness waits, exit 0; unique artifacts .local/playwright-runs/1797303840112-21412. Current Review app opened on the one authorized USB phone and showed welcome without the previously reported permission prompt. No new Review login was exercised. Consolidated sanitized checkpoint .local/codex-resume-20261215/acceptance.json. Fresh Gmail password-save outcome remains pending. Local Vite continues on port 3000 for that test.

## 15 December 2026 — Codex direct implementation resumed

Created docs/EXECUTION_CHECKLIST_2026-12-15.md. Live Vercel root and expected public Supabase origin verified. Direct login/account/admissions/parent/accountant routes returned 404 and deployed bundle lacks the account callback route. Local baseline 91/91 tests passed. Fixed callback exit navigation by using document links for sign-in and a new reset request from invalid links. Targeted callback tests 18/18, current build and lint passed. Extended browser test is pending. Fresh recovery request accepted by Auth; owner outcome pending. Read-only hosted metadata found migration 45 table and migration ledger absent, pg_net absent, vault and pg_cron present. Manifest verifies 61 migrations/22 Edge files. No hosted schema changes or deployments occurred.

## 2026-12-14 — newest recovery attempt and continued execution

The owner reported that the newest recovery link still opened the invalid-link screen. Password completion remains unverified. Both overnight prompts now require implementation and verification across the full queue, continued independent work during blockers, and a return report with results, evidence and remaining dependencies.

## 2026-12-14 23:30 IST — account callback fix and agent transfer

Recovery email delivery to the authorized synthetic mailbox was owner-confirmed. Opening its link immediately showed invalid/expired/used. A read-only Auth query found the recovery token consumed and a sign-in after issue. Fixed the Admin implicit callback parser to accept a valid access/refresh session even when the action type is omitted; Supabase still validates the session before password change. Added two regression cases. Targeted Vitest: 11/11 PASS, exit 0; Admin build: PASS, exit 0; targeted oxlint: PASS, exit 0. Synthetic browser callback smoke: form rendered for OTP and implicit shapes. A fresh Auth recovery request returned 200, but newest email delivery and password completion are pending owner confirmation. Current live recovery status: NOT VERIFIED. Wrote `docs/DEEPSEEK_OVERNIGHT_PROMPT_2026-12-14.md` and `docs/HYDROGEN_OVERNIGHT_PROMPT_2026-12-14.md`; no commit/push/deployment or hosted schema changes.


## Integration acceptance checkpoint — 14 December 2026

Added [integration acceptance report](INTEGRATION_ACCEPTANCE_2026-12-14.md). PostgreSQL read-only connection verified (postgres / PostgreSQL 17.11); four hosted Edge routes returned POST-only HTTP 405 to harmless GET probes. Local handler tests passed: 53 Node tests, 36 Razorpay mocked/security tests, and 14 Admin UI tests. No external provider calls were made. Email delivery is blocked pending test mailbox and independent dashboard verification; Razorpay TEST E2E is blocked because fresh credentials were not verified and previously exposed values cannot be reused. Push follow-up corrected by a read-only synthetic-principal outbox query: registration existed before logout; logout deletes the device row, leaving one pending outbox row with NULL device_id. No FCM delivery/scheduler test has run. Evidence is isolated under .local/integration-acceptance-20261214-205042.

## Latest checkpoint — read before earlier evidence

Fleet migrations 42/43 and proposed manual scholarship migration 44 are hosted-applied. Local inventory is 60 migrations and 22 Edge/support source files. Full backend regression passed 34/34. Fleet passed 30 focused local checks, six hosted API checks and four browser checks. Scholarship passed local security/lifecycle tests, six hosted API checks and four browser checks, including independent approval and authoritative fee updates. These execution results were observed, but original receipts referenced in older sections were removed in the evidence incident below.

Android legacy teacher and minimal exam decoding were fixed. Missing passing criteria remain unset and display Not configured. Three focused compatibility tests and the current Debug build passed. Debug APK SHA-256 27E2ED840C0E6ADB29900AEB9D44DAD45F6A38AF092EDB28B8DE78385F85A76C was installed on the authorized device. Four physical Principal checks passed, covering password/MFA, clean dashboard load and staff-directory navigation. Receipt test-results/showcase-android-principal-1797260136752.json is available. Current-source full Debug/Review regression and lint remain pending after those compatibility changes; earlier final-c lint remains historical evidence for its earlier source.

IMPORTANT evidence incident. A Codex-run targeted Playwright command used the default shared test-results output directory and automatic cleanup removed historical ignored receipts and the original preservation baseline. Originals were not recovered. Fifty referenced paths were missing when inventoried. See docs/EVIDENCE_RECOVERY_2026-12-14.md. Future browser runs now use unique private output directories. Results reconstructed from the execution transcript are labelled in test-results/recovery/execution-summary-20261214.json. A fresh 69-table read-only baseline exists for future comparisons and does not replace historical preservation proof.

Current surviving verification files are test-results/showcase-source-comparison-1797260090971.json (166 body matches, stricter audit/thirteen hosted-only routines preserved), showcase-final-catalog-1797260092668.json, showcase-baseline-1797260127103.json, the physical receipt above and admin-release-candidate-1797260189744.json (twelve assets, configuration scan PASS). The current Git path inventory is docs/CODEX_WORKTREE_STATUS_2026-12-14.json. Files added by this documentation update may increase its counts. Android original/private APKs and Gradle reports remain preserved.

Next work, in order

1. Read the evidence incident and verify surviving files. Keep original missing receipt references as historical citations with missing-file status. Capture fresh affected test evidence into unique output folders. Do not replay one-time admission/recovery/results/scholarship acceptance scripts blindly. The old preservation script needs a reviewed baseline/exclusion update for the new 69-table checkpoint.
2. Complete current-source Debug/Review regression, builds and lint once. Reuse cached dependencies with isolated outputs and persistent logs. Extend physical acceptance to Parent/Teacher, logout, school/account switching, reconnect and the remaining module flows. The device is authorized and Debug installed. Use explicit Android display 0 and bounded retries for transient UI-dump failures. Preserve private screenshots and credentials in ignored directories.
3. Finish public onboarding using the approved proposed operator-activation procedure. Existing operator CLI and provision_school are implemented; authenticated intake/activation client flow remains incomplete. Approval is scoped to a proposed synthetic procedure, not a real school's policy.
4. Extend scholarship self-service visibility, audit UI, reviewed concession-combination rules and wider acceptance. Current office request/review/award is implemented and tested. It deliberately performs no fund disbursement. Existing direct concession edits are blocked while the school enables the proposed reviewed procedure.
5. Verify fresh provider configuration before transactions/delivery. Hosted Razorpay/Resend metadata still showed December 12 update times, and hook/dispatch signing configuration is missing. Owner deferred credential rotation and supplied no designated email mailbox. Email/push/refund execution flags remain false. Controlled TEST authorization exists, and the connected test device is authorized for push; fresh configuration and mailbox selection still block provider acceptance. Never switch to LIVE payments.
6. Complete Parent checkout/Accountant breadth, result-correction approval, policy-approved rollover/transfers, offline/realtime matrix, exports/load/privacy and separately approved restore acceptance. Transport allocation/registry/crew and limited report exports already exist. Do not recreate them.
7. Refresh both READMEs, execution log, manifest and return report after every meaningful batch. Prepare a final candidate with all passed/failed/blocked/untested statuses. Git commit/push and Vercel deployment still require separate owner approval.

No provider transactions, Git commit/push or Vercel deployment occurred in this continuation. Synthetic records created for accepted hosted workflows remain scoped to the existing synthetic school. There are no running verification jobs at this checkpoint. Local Vite preview on 127.0.0.1:5183 may remain available for review.

---


## Final lint acceptance and DeepSeek transfer

Final Android lint verification completed on 14 December 2026 at 18:19:58 IST: lintDebug PASS / exit 0; lintReview PASS / exit 0; controlled execution exit 0. Receipt: test-results/android-lint-final-20261214-c.json. Complete stdout/stderr: test-results/android-lint-final-20261214-c.log. HTML, XML and text reports for both variants are preserved under .local/android-lint-final-build-20261214-c/_app/reports/. Existing Kotlin deprecation, SDK platform-tools location and multiple-daemon warnings remain; a nonfatal AWT diagnostic occurred during Review preparation, and the task subsequently completed successfully. No lint rules or application source were changed to get this result. Earlier pending/failed/interrupted retry checkpoints are historical and superseded by this final result.

Created docs/DEEPSEEK_TAKEOVER_PROMPT_2026-12-14.md, docs/DEEPSEEK_HANDOVER_2026-12-14.md and DEEPSEEK_START_HERE.md; updated both README references. No Git commit/push, database change, Vercel deployment, cache deletion or unrelated process termination was performed for this transfer.

## Handover expansion and isolated lint retry — 14 December 2026

The owner prohibited further forced termination of stuck Gradle daemons 6904/10784. Started a fresh Gradle 9.3.1/JDK21 offline lintDebug/lintReview/dependency-check invocation with isolated user/project caches and outputs, one worker, existing lint rules and default engine. No old process was terminated and no existing artifact was overwritten. Current attempt progressed through resource generation into :app:kspDebugKotlin (session 9793); lint remains unverified. Checkpoint: test-results/android-lint-retry-20261214.json.

Expanded MANAGEMENT_HANDOVER_2026-12-14.md with takeover instructions, ten ordered work packages, implementation steps, acceptance gates, product/policy dependencies, artifact locations and resumption commands. Both READMEs link to that continuation section. All 29 referenced JSON receipt paths exist. Manifest verification passed for 57 migrations and 22 Edge/support files; Admin whitespace checks passed. Vercel remains held unchanged.

## Owner-access continuation and Vercel hold — 14 December 2026

This entry supersedes the earlier same-day management-access blocker below. The owner explicitly directed that Vercel production remain unchanged. No Vercel deployment/promotion, Git commit/push/reset or original-account cleanup was performed. Both worktrees and the original Admin candidate remain preserved.

Owner CLI access now works. Downloaded the three original functions before release; preserved the hosted AI provider extension. Eight functions are ACTIVE: admin-accounts 1, login-id 2, auth-email 1, payment-refunds 1, push-dispatch 2, razorpay-payments 20, inspect-document 17 and revenex-ai 14. Downloaded source was compared with the reviewed package. Email/push/refund execution remains disabled pending fresh provider configuration. No provider payment/refund/email/push transaction was run.

After matching payment source and real actor/reservation probes, applied only batch 08's legacy reservation grant cutover (receipt showcase-apply-1797228246629.json). Found and repaired six deliberate PostgREST-retried 40001 application conflicts using canonical migration 202612140041_postgrest_conflicts.sql (receipt showcase-apply-1797238625211.json). Actual stale operations now return bounded 409 responses. Existing feature tables and batches 04/05 were not recreated/replayed.

Added real hosted two-person synthetic Principal MFA recovery, factor replacement/session fencing, Edge account lifecycle, complete configured result publication/replay, notices/leave/catalog/concession saves, hosted-only card/report checks and independent read-back. Fixtures now contain two synthetic schools and ten new Auth identities; original records remain preserved across 64 baseline tables. Hashed Login ID rate-limit counters are explicitly additional operational rows, not original-record changes. Finance simulation was rolled back and is not provider acceptance.

Fresh full database regression: 32 passed, zero failed/blocked (backend-regression-1797241075603.json). Admin: 59 Vitest tests, 93 canonical handler/config tests, prior 34 mock browser tests, 9 actual browser checks, build/lint and 57-migration/22-source manifest verified. The build rejects private browser credentials; twelve original candidate assets remain identical and preserved. Android Debug and cloud Review each passed 220 JVM tests/59 suites. Latest focused document/CORS/payment handlers: 42 passed. Isolated rebuilds produced scanned Debug/offline Review APKs; the latest lint repeat remains unresolved because of stalled Gradle/K2 analysis. No current physical device is attached.

Full evidence, file changes, unresolved product workflows, provider/device blockers and candidate receipts: [consolidated management handover](MANAGEMENT_HANDOVER_2026-12-14.md). Do not present this as complete production acceptance.

## Actual hosted execution and client acceptance — 14 December 2026

Continued after the planning checkpoint under the owner's additive-execution authorization. Preserved both worktrees, existing Auth users and existing database rows. Verified all fourteen feature tables and RLS without recreating tables or replaying batches 04/05. Final read-only metadata records 296 constraints, 167 indexes, 79 triggers, 167 policies, 166 routines and 23 Realtime tables. Source bodies match in 152 cases; retained the stricter audit and thirteen hosted-only compatibility routines. Ledger remains absent.

Created two controlled synthetic tenants/eight new Auth identities and performed actual GoTrue password/TOTP, PostgREST saves, independent PostgreSQL reads, built Admin browser hard-refresh/re-login, Parent/Accountant role checks and foreign-school denials. Verified admissions through final enrollment, assigned attendance/draft-mark restrictions, settings/library, expenses/PTA, transport allocation, idempotent synthetic cash receipt, private Storage and actual Realtime delivery. Android's real data adapter passed Parent sign-in, linked student and the same Admin-written transport route, reconciliation and logout. Payment/refund authorization, capture/refund replay and independent approval passed in a rolled-back hosted transaction with simulated provider confirmation, not Razorpay provider acceptance.

Applied only `showcase_07_document_enforcement.sql` in this pass after 19 local document tests and actual deployed inspector acceptance. Receipt `test-results/showcase-apply-1797225424537.json`, eight statements. Four missing document guards are enabled. Actual inspected assignment save passed; an uninspected reference was rejected with no saved row. No payment permission revocation was performed.

Implemented tested CORS wrappers in Android's document/payment hosts and explicit SDK memory session managers. Added hosted Auth/browser/domain/admissions/finance/Storage/Realtime/document/preservation/catalog tests and Android opt-in hosted adapter coverage. Final Admin local checks: 32 database suites, 53 Vitest tests, 34 mock browser tests, production build/lint and canonical manifest. Final Android checks: 220 JVM tests in 59 suites, zero failures/errors/skips; Debug/offline Review assembly, both lints, dependency guard and both APK boundary scans. Document/CORS/payment handler suites passed 48 checks. Existing warnings remain.

The final preservation receipt `test-results/showcase-preservation-1797226398045.json` confirms all 64 pre-pass table fingerprints unchanged after excluding only the two new synthetic school scopes/eight new identities. Synthetic fixtures remain for repeat acceptance; no cleanup deletion or external payment/email/push transaction occurred. Ignored private files remained ignored.

CLI management access returned HTTP 403. Five required functions remain absent and local CORS fixes are undeployed. No device is attached, no Vercel deployment/push was made, and hosted factor recovery/provider/device acceptance remains open. Full exact evidence, product gaps and manual actions: [management handover](MANAGEMENT_HANDOVER_2026-12-14.md). Current checklist: [SHOWCASE_LIVE_CHECKLIST.md](SHOWCASE_LIVE_CHECKLIST.md).

## Consolidated reconciliation plan — read-only turn

The owner requested a plan before further migrations. No apply or rehearsal command was invoked during this turn. A fresh direct catalog now contains 2,193 entries, 66 application/Storage relations and 23 Realtime publication entries. All 14 previously absent feature tables are present with RLS enabled. Discovered local successful apply receipts for batches 04/05 and recorded them separately from this turn's actions. Those scripts were already in the worktree. Their earlier execution context and whole-record preservation are not established by this planning turn.

Compared all 56 migration source files and generated a per-source marker/body inventory plus the exact table/index/policy/trigger source appendix. The ledger remains absent. Read-only aggregates found no invalid session dates, transport scope duplicates, malformed/overpaid fee totals, duplicate receipt payment IDs or unvalidated application constraints. A full catalog timeout was resolved by disabling JIT for the inspection session only. Credentials remained private.

The [consolidated plan](SHOWCASE_CONSOLIDATED_PLAN.md) replaces the old missing-table execution sequence. Review represented contracts first, then coordinate Edge deployment, legacy payment permission cutover and four outstanding document-inspection enforcement triggers. Existing phase 03/04 creation scripts are ineligible for replay. Hosted application save/read-back, real Auth and provider/device acceptance remain pending.

## Direct read-only hosted inspection succeeded

The ignored `.env.showcase.local` file is present and untracked. Loaded its `SHOWCASE_DB_URL` privately and verified the expected project target. A read-only query returned database `postgres` and PostgreSQL `17.11`. The standard migration ledger is absent. The first catalog query reached the 15-second statement timeout; a read-only retry with a bounded 60-second limit completed with 1,001 catalog entries. Saved the metadata in ignored test results. No credentials or driver error messages were printed.

Fresh direct catalog evidence confirms all three phase 01 fields and phase 02's `school_profile`, three policies and audit trigger. The fourteen other previously listed missing tables remain absent, including expenses, PTA, admissions, billing, refunds, payment events, push and transport allocation. The student-card table remains present. Realtime has 20 entries and the documents bucket is private with a 10 MiB limit. These are schema observations. Authenticated write/read-back, RLS behavior and full workflows are still unverified. This turn executed read-only inspection only, following the owner's instruction to review the migration plan before hosted changes.

## Direct showcase connection handoff

The owner reports a successful PostgreSQL 17.11 connection using `SHOWCASE_DB_URL`. This Codex process found the variable absent from its environment, Windows User/Machine environments and repository environment files. No connection string was printed. Added `validation/showcase_inspect.mjs` to read fresh operator configuration from the ignored `.env.showcase.local` file, validate the canonical direct/session-pooler project target and inspect the live catalog inside read-only transactions. The command writes catalog metadata to ignored test results and reports sanitized status. Hosted inspection and further database execution remain blocked until the connection becomes available to this process.

## Accelerated showcase execution

Prepared a combined expenses/PTA batch for three absent tables with canonical row shapes, active-account school/session policies, AAL2 writes and delete-aware audit history. Added its impact and reversibility review. Authenticated database and management execution access remain unavailable in the current process. Requested fresh secure operator access or continued owner-run SQL execution. Phase 02 and phase 03 hosted execution remain pending. No deployed features or fresh passing workflow tests are claimed for these prepared scripts.

## Showcase phase 01 metadata confirmed; phase 02 prepared

The owner's screenshot shows all three expected phase 01 fields with the correct types and nullability. Recorded this as hosted metadata evidence. Prepared phase 02 to create the absent `school_profile` table with existing Admin API shape, scoped active Admin/Principal reads, AAL2 writes and audit history. The script changes no existing rows and refuses an existing unknown settings implementation. Hosted execution, authenticated RLS tests and a UI save/read-back remain pending. Local static checks and the source manifest check do not establish hosted workflow acceptance.

## Hosted contracts recovered and first showcase batch prepared

Read the owner's hosted source export for seven card/report functions, their allocation trigger and card defaults. PostgreSQL version is 17.11. Prepared `supabase/reconciliation/showcase_01_account_session_fields.sql` with a data-impact review. The transaction adds three nullable fields only, checks existing types and bounds lock waits. Existing rows, grants and routines are preserved. The batch has not been executed on the hosted project. Security review identified direct profile reads in card/report functions that need active-account enforcement in the later security phase.

## Strict showcase directive — 14 December 2026

Read the owner's attached directive and both repository instructions. Preserved all worktrees. The canonical project is `revenex-erp-demo`; backup setup and separate hosted staging are excluded. Added the current showcase execution guide and a read-only query to recover hosted-only card/report routine definitions needed for compatibility review. Current environment discovery found no authenticated database or Supabase management execution connection. Existing public client configuration supplies no operator access. No hosted writes or deployments occurred. The card/report source and operator access remain dependencies for a reviewed incremental repair. Earlier local test counts remain historical evidence.

## Production metadata follow-up — 14 December 2026 (India time)

The operator's production ledger query returned `42P01` for `supabase_migrations.schema_migrations`. The standard ledger is unavailable on that connection and applied migration versions remain unknown. Updated the read-only export to check existence first and added a ledger presence flag to the catalog snapshot. The next evidence needed is the hosted schema snapshot and Edge Function inventory. Production changes remain unauthorized.

The supplied catalog confirmed 980 hosted entries and no standard ledger. Compared it with 2,466 entries from a clean 56-migration replay. Confirmed all 15 unresolved table names and the account deactivation column are physically absent, identified the older Admin write grants and payment RPCs, and found a hosted-only student card table, trigger and routines that must be preserved during reconciliation. Hosted Edge versions and staging acceptance remain pending. See the [hosted catalog comparison](PRODUCTION_RECONCILIATION_2026-12-13.md#hosted-catalog-comparison--14-december-2026).

The owner's 14 December production dashboard screenshot confirms exactly three deployed Edge Functions: `inspect-document`, `razorpay-payments` and `revenex-ai`. All five Admin-owned Edge Functions are absent. Deployment counts were recorded separately from active version and JWT settings. No function was deployed or invoked using this evidence.

Prepared the local staging package at `D:\CodexData\revenex-staging-package-2026-12-14` and verified 56 migrations and eight function entries. Added Windows CLI login and staging dry-run instructions to the [staging runbook](STAGING_RUNBOOK.md). A separate project reference and operator access are still needed for hosted setup.

## Production reconciliation checkpoint — 13 December 2026 (India time)

- Confirmed the production alias uses Vercel deployment `dpl_CmjGYWfMD91a4BBxnrpXJKycJqMi` from Admin `main` at `322f9a1`, 21 commits behind local HEAD plus WIP. The GitHub status agrees with the owner's Vercel metadata. The promoted commit has no SPA fallback. Public rechecks returned 200 at `/` and 404 at the five sampled direct paths. Five Admin Edge preflights returned 404. The three Android-owned endpoints returned 405. No authenticated production workflow was exercised.
- Added a Vercel extensionless SPA rewrite and build-asset regression. Added migration 40 for operator school provisioning with an already confirmed Auth identity. Local PostgreSQL verified one persisted school/session/Principal/school profile and a single audit event under concurrent retries, tenant isolation, authenticated/anonymous denial, and rollback after a conflicting session. Accounts handler now verifies a student link's affected row and scopes rollback to its own profile. The tested race returns 409.
- Checked the manifest against 24 Android migrations, 32 Admin migrations and 20 Edge files. Built a clean local staging pack with all eight function hosts, verified 2,466 catalog entries and added the read-only production migration ledger query. The staging smoke rejects missing settings, the existing hosted project and secret keys before connecting.
- Verified 32 Admin database/handler suites, 53 Vitest tests, 34 Playwright tests against the mock, the Admin build on Node 26.15.0, two local rewrite/build-asset checks and Deno checks for all eight Edge hosts. Android's 25 Razorpay handler tests passed. Gradle originally failed to serialize the Firebase guard task. After fixing its task inputs, Debug and offline Review built with the configuration cache, Debug/Review lint passed, and 219 Debug JVM tests passed across 58 suites. Both APKs passed the private-configuration scan. Offline Review excluded `INTERNET` and the existing hosted project. Review has no dedicated JVM test task configured. Admin lint and Vite reported warnings.
- Production writes, migrations, deployment and provider operations were zero. There is no confirmed separate staging project. The actual production ledger and Edge versions remain pending. See the [reconciliation report and export commands](PRODUCTION_RECONCILIATION_2026-12-13.md) and [manual acceptance guide](MANUAL_STAGING_ACCEPTANCE.md).

## Recovery checkpoint — 2026-12-13 (Asia/Kolkata)

Scope: backend implementation and verification; preserve both frontends and all existing WIP. No commits, pushes, hosted writes or deployments authorized by this checkpoint.

- Admin branch `wip/reconciliation`; Android branch `codex/project-review-2026-10-29`. Both have tracked and untracked WIP; no staged changes and no index locks found. Existing work is preserved.
- Read the supplied Master Execution Directive, both AGENTS files, P0 baseline, migration ownership, integration readiness and staging runbook. The supplied directive supersedes the old P0 instruction to stop until credentials arrive. No separate approved master-plan file was found under Admin docs.
- Backup `D:/revenex-wip-backup/20261212-162122`: 18 Admin untracked files identical, four newer in current checkout; five Android files identical. No implementation exists only in the backup; environment files excluded from comparison. Nothing restored.
- Saved but not yet reverified: migrations 26 (payment school opt-in and Accountant denial), 27 (AAL2 and parent IDs), 28 (push registry/outbox), web MFA, Android push/recovery code. Full migration chain currently comprises 24 Android and 20 Admin files.
- Interrupted/incomplete: refunds/event ledger/reconciliation, hosted dispatch scheduling, invitations/Resend, complete Android MFA and staging acceptance. Existing module matrix remains `SCREEN_BACKEND_MATRIX.md`; its source status is not hosted acceptance.
- Initial defects found: push content exposes inbox text; queue claim does not revalidate active recipient/school; abandoned claims exceed retry limit; no claim fencing; completion exceptions swallowed; broad FCM INVALID_ARGUMENT revokes valid tokens. Payment service calls need original privileged actor assurance checked.
- Baseline tests launched: Admin lint/component/build and complete DB/function suites. Results follow below; historical counts in P0 are not current evidence.
- Exact next task: repair push privacy, authorization, claim lifecycle and observable dispatcher errors with SQL and handler regression tests; then validate payment/MFA paths and remaining independent backend work.

## Blocker register

| ID | Phase | Dependency and reason | User/operator action | Independent work | Closure evidence |
| --- | --- | --- | --- | --- | --- |
| B01 | P0/P4/P7 | Six previously exposed server credentials; rotation unconfirmed | Rotate in provider dashboards and store privately in server secret stores; never paste into chat | Local implementation and fake-provider tests | Operator confirms rotation; controlled integration acceptance |
| B02 | P7 | Separate staging project and authorized connection unavailable | Configure isolated synthetic staging and restricted access locally | Disposable PostgreSQL, handler and client tests; runbook | Full hosted rehearsal evidence |
| B03 | P0/P8 | Production migration/function/Auth inventory not verified | Restricted read-only inventory access through secure local configuration | Source inspection and release preparation | Definition/history comparison |
| B04 | P3 | No connected test device or verified FCM server credentials | Connect controlled device; configure Firebase server credentials | Queue and dispatcher integration tests | Foreground/background/logout delivery acceptance |
| B05 | P8 | Production changes require immediate explicit approval under supplied directive section 5 | Review concrete staging-verified release before approving | All local and authorized staging work | Approval immediately before each production operation |
| B06 | P5/P7 | Complete private Realtime delivery and client subscription parity are not verified; new Admin tables are not all published/subscribed | Review per-table publication and private-channel/deletion behavior during staging; frontend integration scope needed for new subscriptions | Existing SQL/RLS/browser regression and release documentation | Two authenticated clients in separate schools prove insert/update/delete routing without cross-tenant event leakage |
| B07 | P5 | School-specific promotion, transfers, session/account rollover and award rules remain unspecified; the separate approved master-plan document was not found | Supply the approved school policy/configuration decisions described in ROLLOVER_POLICY_DECISIONS.md and any missing authoritative plan | Security/financial/email/push work and existing module validation | Approved policy contracts plus implementation and acceptance evidence |

No hosted integration, production readiness or zero-error guarantee is claimed.

## Implementation checkpoint — 2026-12-13, approximately 16:30 IST

Implemented without frontend edits:

- Migration 29 and dispatcher changes: generic push content, active recipient/tenant revalidation, five-attempt lifecycle, lease fencing, attempt history, bounded/concurrent transports and visible persistence failures. Dead-token classification now distinguishes FCM evidence from payload errors.
- Migration 30 and Android payment server: missing MFA claim returns false; original actor role/AAL checked for every mutation-capable payment action. Accountant read paths remain available; legacy service reservation closed.
- Migration 31 and admin-accounts: serialized same-school access transitions, active actor recheck, push revocation, atomic audit, 100-actor/500-school hourly quotas; scoped account list no longer enumerates global Auth users. MFA bypass setting removed. Incomplete provisioning compensation returns a reconciliation error.
- Migration 32: atomic capture/failure event ledger and bounded read-only reconciliation exceptions.
- Migration 33 and payment-refunds: request/idempotency/capacity checks, independent approval, TEST-only provider calls with stable X-Refund-Idempotency, signed refund webhooks, authoritative provider confirmation and atomic partial/full payment-credit reversals. Disabled by default; no provider call has been made.
- Signed Supabase Auth email hook using Resend, exact callback allowlist, bounded requests, signature age/tampering tests and provider idempotency; invitation action retains manual provisioning alternatives. Delivery unverified.
- Reviewed pg_cron/pg_net/Vault push installer prepared separately from migrations; not installed. Environment templates split into public browser and server-only names. CI runs all new tests/checks; Android deployment now requires workflow_dispatch.
- Operations, rollout, ownership, README and Android compatibility docs updated. Module inventory and explicit remaining workflows: BACKEND_PARITY.md.

### Verification evidence so far (13 December 2026)

| Command | Result | Details |
| --- | --- | --- |
| `npm run lint` | PASS with warnings | Initially 0 errors, 20 warnings; backend unused-variable cleanup followed. Frontend warnings preserved. |
| `npm test` | PASS | 45 tests, 10 files, zero failures/skips; rerun at 16:26 IST also passed |
| `npm run build` | PASS | TypeScript + Vite; existing >500 kB bundle warning remains |
| `npm run test:e2e` | PASS | 31/31 mock browser tests, including previously failing timetable flow; no hosted acceptance inferred |
| `node validation/concurrency.test.mjs` | PASS | Real PostgreSQL: concurrent admissions, counter billing, online reservation/capture, partial refunds, push claims, mutual admin deactivation and quota bursts; eight refund confirmations reverse once |
| `node validation/run_full_test.mjs` | PASS | 85 checks, zero failed/statement errors; embedded-server exit-hook notice recorded |
| `node validation/payment_authorization.test.mjs` | PASS | Multi-school opt-in, Accountant denials, original actor/MFA, event ledger and reconciliation |
| `node validation/refunds.test.mjs` | PASS | 20 checks: partial/full, idempotency, approval, over-refund/forgery denials |
| `node --test ...admin-accounts/core.test.mjs` | PASS | 26/26 after compensation failure regression |
| `node --test ...push-dispatch/core.test.mjs` | PASS | 19/19 |
| `node --test ...auth-email/core.test.mjs` | PASS | 8/8 |
| `node --test ...payment-refunds/core.test.mjs` | PASS | 10/10 |
| `node --test ..._shared/http.test.mjs` | PASS | 4/4, including stalled-stream and timeout cancellation |
| Deno 2.9.9 `deno check` | PASS | Five Admin and three Android Edge Function hosts |
| Android `npm test --prefix supabase/tests` | PASS | 142 SQL/RLS checks + 22 then-current payment tests + 74 other checks; updated payment handler separately passes 24/24 |
| Android JBR21 `gradlew ... testDebugUnitTest assembleDebug assembleReview lintDebug lintReview verifyNoFirebaseDependencies` | PASS | 57 suites, 212 tests, zero failures/errors/skips; both APKs built; each lint report has 78 warnings, zero errors |
| `uv run --python 3.12 python scripts/check_apk_boundary.py <APK>` | PASS | Both debug and review APKs passed actual server-prompt/private-config scanner |
| `scripts/check_secrets.py --history` | PASS | Both repositories, working source plus Git history; values never printed |
| `npm audit --json` and `npm audit --omit=dev --json` | PASS | Zero reported vulnerabilities in all severity categories |
| `node validation/staging_smoke.mjs` | BLOCKED | Required staging environment configuration absent; script exits 2 before network work |

Failures encountered and fixed: initial push query used an ambiguous output-column name; refund review CASE needed parentheses; old test doubles lacked new quota/attempt contracts; all corrected without weakening security assertions. An initial full run overlapped source edits and was superseded. A later run passed 25/27 suites but two real-PG suites could not import `pg` after a clean-install attempt removed dependencies while Windows locked a native executable. Dependency installation/reverification is in progress. One completed synthetic test process was stopped after lingering; no hosted process was touched. Old generated dependencies were moved into ignored `.local/dependency-recovery-20261213/node_modules` to preserve them while reinstalling. Final clean-install/full-run results follow in the next checkpoint.

Current blockers B01–B07 remain open. Hosted SMTP/Resend delivery/bounces, pg_cron execution, actual TEST payments/refunds, cross-client device/MFA/recovery, production inventory and restore rehearsal remain unverified. Remaining non-provider work includes unfinished P5 workflows in BACKEND_PARITY.md; do not claim P0–P8 complete.

## Final verification checkpoint — 13 December 2026, 16:41 IST

- Clean `npm ci` completed: 287 packages installed, zero audit vulnerabilities. Dependencies were recovered without changing package versions/lockfile, discarding WIP or deleting the saved generated dependency folder.
- First complete run after recovery: **27/27 backend/database suites passed**, zero failed/blocked. The earlier 25/27 run is superseded; its missing-module failure and cause remain documented above.
- Final transport review added tested exact-origin browser CORS/preflight handling to account/refund hosts. Four new CORS tests pass, and both updated hosts pass Deno. The final expanded `npm run test:db` run completed: **28 passed, 0 failed, 0 blocked**.
- Final Admin lint: zero errors, **16 frontend warnings**, zero backend warnings. Component tests 45/45 and TypeScript/Vite build pass after clean installation; bundle-size warning remains.
- Android backend suites rerun after payment server changes: **142 schema/RLS checks, 24 payment handler tests and 74 other tests pass**, zero failures/skips reported. Both APK boundary scans pass. Android JVM test result XML confirms 57 suites / 212 tests / zero errors/failures/skips.
- Release source manifest verifies **49 migration hashes and 20 server/support hashes**. No hosted history is inferred from this manifest.
- After all tests finished, stopped one orphaned disposable-test PostgreSQL fork child after verifying its exact executable/command. No user/server database process was targeted. Windows native process cleanup should be checked before future dependency reinstalls; the generated recovery folder remains ignored and preserved.

### Files changed in this backend session

Admin implementation: `supabase/migrations/202612130029_*` through `202612130033_*`; `supabase/functions/admin-accounts/{core.mjs,index.ts,core.test.mjs}`; `supabase/functions/push-dispatch/{core.mjs,index.ts,core.test.mjs}`; new `supabase/functions/{auth-email,payment-refunds}/`; new `supabase/functions/_shared/{http.mjs,http.test.mjs,cors.mjs,cors.test.mjs}`; `supabase/config.toml`; `supabase/schedules/push_dispatch.sql`; root `.env.example` and new server `supabase/functions/.env.example`; `.github/workflows/ci.yml`.

Admin verification/docs: `validation/{run-all.mjs,concurrency.test.mjs,payment_authorization.test.mjs,mfa_aal2.test.mjs,push_delivery.test.mjs,account_lifecycle.test.mjs,refunds.test.mjs}`; unused-variable cleanup in `validation/{login_ids.test.mjs,records_faculty.test.mjs,multitenant_negative.test.mjs}`; `README.md`, `validation/README.md`, `docs/{EXECUTION_LOG.md,BACKEND_OPERATIONS.md,BACKEND_PARITY.md,BACKEND_RELEASE_MANIFEST.json,MIGRATION_OWNERSHIP.md,STAGING_RUNBOOK.md}`.

Android: `supabase/functions/razorpay-payments/core.mjs`, `supabase/tests/razorpay-edge.test.mjs`, `.github/workflows/ci.yml`, `README.md`, `supabase/README.md`, `docs/README.md`, new `docs/BACKEND_EXECUTION_2026-12-13.md`.

No frontend source was edited by this session. All pre-existing frontend/configuration WIP is retained. No commits, pushes, actual provider sends/transactions, Auth configuration changes, production SQL or deployments occurred.

### Handover state

Locally verified: shared SQL/RLS/workflow suites, original caller MFA/payment authorization, approved TEST refunds and replay/concurrency safety, account lifecycle, push queue/dispatcher, signed email hook, CORS, builds and documented scans. Staging verified: none. Implemented but externally unverified: managed Auth/Storage/Realtime, provider delivery, scheduler, invitations/recovery and actual TEST payment/refund calls. Not completed: workflow/client gaps in BACKEND_PARITY.md, including full Android MFA lifecycle, new client invitation/refund flows, transport allocation, separate scholarship awards and academic rollover/transfer policy. Production requires immediate approval after staging/backup/acceptance requirements are met.

Exact next action: obtain staging/rotation status through the pending chat question, configure access privately, reconcile the isolated staging schema against BACKEND_RELEASE_MANIFEST.json, and rehearse the coordinated migration/function rollout from BACKEND_OPERATIONS.md. Do not use previously exposed credentials or apply this release to production from the general access authorization. No zero-warning, zero-error-forever or complete P0–P8 claim is made.

## Continuation — 13 December 2026

Both worktrees were inspected before editing. The prior manifest matched 24 Android migrations, 25 Admin migrations and 20 server files. The base chain precedes the Admin chain, with migrations 26–33 depending on the existing Auth, role, payment, inbox and school tables. The two added Admin migrations bring the combined total to 51.

Admin Receipts now connects the user to the existing TEST refund request, independent review, execution and provider refresh contracts. The dialog shows scoped history and retains the same request UUID when the response is uncertain and the dialog remains open. A separate reconciliation dialog displays and exports up to 100 scoped exceptions. It leaves operator resolution and provider lookup for payment orders to a later workflow.

Web push notification clicks now open the current origin's inbox regardless of payload addresses. Android delivery and navigation still require device acceptance.

Continuation verification: the 48-test web suite passed with two workers, after a Faculty test hit the five-second timeout during a concurrent run. The Admin production build and one new Playwright refund flow passed against local mocks. The refund SQL suite passed all 22 checks, including read-only status inspection, and the updated refund handler passed 11 tests and Deno type checking. The targeted MFA SQL suite passed, including denial of AAL1 session-date changes. The targeted UI/worker rerun passed five tests, including both new browser navigation checks.

The backend runner finished with 28 suites passed, zero failed and zero blocked. The run began during the handover and was supplemented with fresh targeted checks on the new contracts, so it is not a single immutable-checkout acceptance run. The final worker checks use `node --test validation/push_navigation.test.mjs` and passed 2/2. They run outside Vite's browser TypeScript inputs. The final Admin build passed with the existing bundle-size warning.

Migration 34 and the refund handler separate status inspection from claiming an approved refund. Migration 35 requires administrator AAL2 for academic-session date writes. The previous database policy checked role and session scope without checking assurance.

The P0–P8 audit also found that Android Principals still sign in without a TOTP flow, so the shared release would deny existing privileged actions until mobile verification is available. Android's recovery screens and both push clients exist, but linked email consumption, device delivery and notification routing need connected acceptance. ADB listed no emulator or physical device. The staging smoke command exited 2 for missing configuration. Older hosted SQL/read records remain historical evidence. No hosted changes or provider calls were made.

Remaining local implementation includes Android MFA and account lifecycle, Admin invitation/recovery and role portals, transport allocations and vehicle/driver lifecycle, scholarship awards, an approved attendance and results correction flow, full finance reconciliation, broader reporting, and synchronization. Rollover, promotions and transfers still need the specific school decisions in ROLLOVER_POLICY_DECISIONS.md. The next compatibility task is Android Principal TOTP enrollment and challenge using the existing Supabase Auth client, with tests for password-only denial and a verified session completing a principal write.

| Directive | Current evidence | Remaining |
| --- | --- | --- |
| P0 | Worktrees and source manifest reconciled. Prior backup and secret scans recorded | Credential rotation confirmation and authorized hosted definition inventory |
| P1 | Local tenant, payment, refund, account and push contracts. Refund approval and submission now have Admin UI | Close remaining privileged-write coverage gaps, reconcile aged payments and prove provider behavior |
| P2 | Web password and Google entry, TOTP enrollment/challenge, Android email sign-in and recovery source | Android TOTP, verified-factor management, account activation and invitation/recovery consumption across variants, mobile School ID and Google entry where approved |
| P3 | Web/Android registration source, outbox retries and scheduler installer | Hosted scheduler, device token lifecycle and authorized message destinations, real device delivery and logout |
| P4 | Signed Resend hook and server invite action | Admin invitation and recovery screens, expiry/retry/delivery/bounce handling, school sender configuration and acceptance |
| P5 | Existing admissions, attendance, academic oversight, finance, operations, notices and documents. Refunds and reconciliation view added | Transport and awards lifecycle, rollover and transfers, teacher/historical attendance, controlled result corrections, remaining role and workflow gaps in BACKEND_PARITY.md |
| P6 | Local SQL, handler, browser and APK baselines | Connected tests for the missing flows, Android MFA and notification/deep-link regressions, restore and performance evidence |
| P7 | Smoke test and operational instructions exist | Isolated configured staging with synthetic users, provider verification, paired-client checks and restore rehearsal |
| P8 | Source manifest and operating notes exist | Release artifacts, alerts, documented operator recovery, staged evidence and explicit production authorization |

## Shutdown recovery and Android Principal MFA — 13 December 2026

Both worktrees retained their saved tracked and untracked changes. Neither had a Git index lock. Continued from the Android MFA compatibility task without changing the migration chain or hosted projects.

The Android school sign-in screen now enrolls a first TOTP factor with QR and manual setup and challenges one of the account's verified authenticators on a returning sign-in. The app verifies the active account at AAL2 before loading or publishing its school snapshot and starting live updates. It retains the pending enrollment in memory, tries to clear unverified enrollment on cancellation, and prevents password recovery links from replacing the Auth session mid-verification. Teacher, Student, Parent and Local Demo retain their entry flows.

Admin verification ran `node --liftoff-only validation/mfa_aal2.test.mjs`. It passed, including denial of the Android Principal notice RPC at AAL1 and success at AAL2. ADB showed no connected device. The Android README and [verification guide](<../../Revenex Android/docs/ANDROID_PRINCIPAL_MFA.md>) carry staging/device acceptance steps.

Android verification ran `gradlew.bat :app:testDebugUnitTest :app:assembleDebug :app:assembleReview --max-workers=2 --console=plain`. All 215 JVM tests passed in 58 suites, with zero failures, errors or skips. The Debug and Review APKs both passed `scripts/check_apk_boundary.py`. Existing Android SDK-location and deprecation warnings remain. The first source edit script stopped before writing due to interpolation, and the subsequent edits compiled. Both Git whitespace checks passed.

Code lives in Android `PrincipalMfa.kt`, `PrincipalMfaScreen.kt`, `SupabaseDataSource.kt`, `SupabaseSignInDiagnostics.kt`, `ErpDataRepository.kt`, `AuthScreen.kt`, `MainActivity.kt`, and `app/build.gradle.kts`. Android tests are in `PrincipalMfaTest.kt`. The Admin SQL test extends `validation/mfa_aal2.test.mjs`.

Remaining P2 work includes verified-factor management and lost-device recovery. Hosted Auth with a real authenticator still needs device and staging acceptance. Signed email invitation consumption and the web recovery flow remain separate open tasks.

## Synthetic Principal recovery and account onboarding — 13 December 2026

The operator authorized synthetic-only recovery development. The configured hosted project is the existing demo/production deployment. The staging smoke check exited before connecting because `STAGING_URL`, `STAGING_ANON_KEY` and `STAGING_PASSWORD` were not configured for separate staging. ADB listed no device and the configured SDK had no emulator binary. Newly disclosed server credentials were excluded from source, configuration and tests. Operator rotation and separate staging configuration remain open. No hosted Auth, payment, database or provider operation was performed.

### Work completed locally

- Added canonical migration 36. Two named, same-school active Admins have separate verifier and approver assignments. The verifier records an opaque identity case reference and an independent AAL2 approver approves or rejects within 30 minutes. The service-only workflow uses a single active case, per-target rate limit, fenced Factor API execution, push revocation and an audited retry path. Existing school RLS and privileged payment/account paths honor the recovery status and fresh TOTP requirement.
- Added **Accounts → Principal MFA recovery**. Routine school account administration cannot reset an authority holder's credentials or deactivate that account. Removed Principal single-step reset from the account list. The policy remains a proposed configurable procedure. Actual identity verification belongs to the school operator.
- Android **Settings → Authenticators** adds, verifies and removes same-account TOTP factors, retaining a backup before removal. Cancellation cleanup checks whether a factor has already verified. Android native password recovery now has an isolated PKCE Auth client and stricter callback parsing. New Principal MFA messaging identifies the supported backup and operator routes.
- Account invitation now provisions the new unconfirmed Auth identity and school relationships before sending. Failed delivery keeps the school record eligible for scoped resend. Web invitation and password recovery links are consumed on `/auth/account` with an isolated, ephemeral Auth client. Hook allowlists remain exact. Google OAuth retains its original callback. Android invite recipients complete first-time password setup in the browser.
- Verified 52 migration hashes in canonical order and 20 server/support file hashes. Migration 36 and revised account, payment and refund handlers require a coordinated rollout. No historical Android migration was edited.
- During regression testing, missing assurance in migration 36 initially propagated SQL NULL. The check now returns false for missing claims, and the focused RLS write-denial regression passes. The browser admission suite initially selected a section during the transition to Under review. Disabled the section input during the write and synchronized the browser test to the next state.

### Evidence and blockers

The recovery suite uses disposable PostgreSQL with a synthetic school, a second isolated school, a Principal, an unassigned Admin and two designated Admins. It covers expired and rejected cases, cross-school and role denial, concurrent starts and claims, partial deletion and interrupted responses, replay prevention, old JWT denial after refresh, required fresh verification, and audit. Auth deletion transport is simulated. Browser tests use the local mock. Neither source constitutes a live client or provider acceptance pass.

Android passed 219 JVM tests in 58 suites. Debug and Review assembled and both passed APK private-configuration checks. Gradle reported existing SDK/deprecation warnings and a nonfatal Kotlin Symbol Processing AWT exception during compilation. The task exit was successful. Managed Auth revocation, recovery email delivery and both physical-device workflows remain unverified.

Pending external prerequisites remain separate synthetic staging, rotation confirmation, privileged staging access, allowed callback settings, a verified Resend sender and a test device. Remaining ERP implementation includes role portals, transport lifecycle, scholarships, academic policy and correction workflows, live synchronization, storage, providers, reports and operations acceptance as listed in BACKEND_PARITY.md.

### Final local verification for this continuation

| Check | Result |
| --- | --- |
| `npm run test:db` | 29 suites passed, zero failed or blocked. The separate Principal recovery suite passed 31 checks against disposable PostgreSQL and the simulated Auth transport. |
| Admin component and browser | 52 Vitest tests and 33 Playwright mock browser tests passed. The final browser regression includes the admissions review fix. |
| Auth and payments | 55 focused account, email and refund handler tests passed. Android Razorpay passed 25 handler tests, including stale Principal verification denial. |
| Admin build, lint and both Git whitespace checks | Passed. Existing bundle-size and lint warnings remain. |
| Android | 219 JVM tests across 58 suites, zero failures, errors or skipped tests. Both Debug and Review APK builds and private-configuration boundary scans passed. |
| Release manifest | 52 migrations and 20 server/support file hashes verified. |
| Disposal | Temporary synthetic PostgreSQL instances and the Playwright mock-state file were removed. No test fixture accounts were created on a hosted project. |

The first recovery SQL draft referenced a helper unavailable in the local PostgreSQL shim. The follow-up used the project's existing JWT claim-setting contract and the final suite passed. An earlier Windows test wrapper remained active after printing a passing recovery run and was terminated after the database had been disposed. The standalone suite and final full runner both exited successfully. Managed Auth, device and real provider acceptance remain pending.

## Role portals, transport allocation and physical Redmi review — 13 December 2026

Both instructed branch names were present. Existing tracked and untracked implementation was preserved. The current manifest contains 24 Android base and 31 Admin migrations. No hosted Supabase, production Auth, payments, emails or push deliveries were performed.

### Changes

- **B06 Realtime.** The two clients now use school-filtered insert/update hints and read through their authenticated row scope to reconcile deletion, foreground return and missed transport. The Admin debounce coalesces events and does not replace an in-flight foreground read. Migration 37 adds missing tables for parent links and receipts to the publication, and migration 39 adds transport allocations. Hosted Realtime transport, including any future Private Broadcast authorization and two-school event acceptance, remains open.
- **Role portals.** The Admin router enforces separate Parent, Accountant and school administration route groups. Parent views resolve the signed-in account's linked children, read class/child records and request short-lived document links through Storage. The school-scoped Accountant view includes balances, due dates, online receipts, reconciliation and displayed-row export with no collection or refund actions. Migration 37 moves financial totals through the same row policies used by the tables.
- **Recovery guard.** Migration 38 fixes an alternate staff mutation path. The former trigger used a helper that could return false for a Principal in recovery and skip the intended write guard. The new trigger checks the stored staff role and requires a valid assurance level. The shared staff RPC guard separately rejects access during recovery. The real PostgreSQL test drives a catalog RPC with a suspended Principal.
- **Transport.** Migration 39 and the Admin allocation panel support per-student assignments, moves and removals. It protects capacity with deterministic route locks, retains existing reserved counts and records revisions. Both parent clients use the `child_transport` read contract. The vehicle/driver/attendant lifecycle and transport billing remain open.
- **Physical Review.** Created a build option that clears Supabase public configuration and removes internet permission from the Review APK. The Redmi initially required owner approval for USB installation. The verified offline package then installed and passed cold launch, Local Demo role navigation, parent child switching, attendance and sample receipts, Teacher timetable, Student assignments, notifications, restart, rotation, keyboard and invalid recovery-link checks. See the Android device record for exact artifact lineage.

### Known limits and external blockers

B01 remains operator credential rotation. B02 remains separate synthetic staging, with the smoke check refusing the excluded production/demo project before network access. B03 remains authorized read-only production inventory. B04 now has verified access to a device, with FCM staging credentials, scheduler and delivery acceptance still outstanding. B06 local publication and row-scope work progressed, with the actual authenticated hosted transport still pending. B07 remains operator decisions for promotion, rollover, transfers, retention and arrears.

Parent live checkout, complete Accountant counter/financial workflows, driver and vehicle lifecycle, scholarship applications and disbursement, historical attendance corrections, published-result corrections and broader exports remain incomplete. Provider tests, physical cloud sessions/MFA, live Realtime, Storage, backup/restore and deployment acceptance require the environments and permissions already tracked. The Android device was exercised with a network-disabled APK and synthetic Local Demo only.

### File map for this continuation

- **Admin routes and access:** `src/App.tsx`, `src/auth.tsx`, `src/pages/Login.tsx`, `src/components/RolePortalLayout.tsx`, `src/pages/ParentPortal.tsx`, `src/pages/Fees.tsx` and `src/pages/Receipts.tsx`.
- **Admin transport and client synchronization:** `src/pages/Transport.tsx`, `src/components/TransportAllocations.tsx`, `src/api.ts`, `src/types.ts`, `src/theme.css`, `src/components/ui.tsx` and `mock/supabase.mjs`.
- **Schema and regression:** Admin migrations `202612130037_role_portal_reports.sql`, `202612130038_recovery_staff_write_guard.sql`, `202612130039_student_transport_allocation.sql`, plus `validation/{role_portals,transport_allocations,principal_recovery}.test.mjs`, `validation/run-all.mjs`, `validation/staging_smoke.mjs`, `src/lib/liveSync.test.ts` and `e2e/{auth,role-portals,transport-allocations}.spec.ts`.
- **Android source:** `app/build.gradle.kts`, `app/src/offlineReview/AndroidManifest.xml`, `SupabaseDataSource.kt` and `StudentDashboardScreen.kt`. Documentation across both worktrees records the release baseline and tests.

### Verified outcomes

| Check | Result |
| --- | --- |
| `npm run test:db` | 31 suites passed, 0 failed, 0 blocked. Transport allocation passed 14 checks including last-seat concurrency. Role portals and publication passed 10 checks. Principal recovery passed 32 checks including direct catalog RPC denial. |
| `npm test -- --maxWorkers=2` | 53 tests in 13 files passed. Includes the scoped Realtime listener and cleanup test. |
| `npm run test:e2e` | 34 Playwright mock browser tests passed. Covers both role gates, switch to a linked child, scoped reads, export access and allocating/releasing transport. |
| Admin build and lint | Both exited successfully. Bundle-size and existing React lint warnings remain. |
| Android | 219 JVM tests in 58 suites passed, with no failures, errors or skips. 25 Razorpay handler tests passed. Debug and offline Review built and passed APK boundary checks. |
| Release source | Hash verification found no mismatch across 55 migrations and 20 server/support files. |
| Staging smoke | Missing staging exited 2. The excluded hosted project guard exited 1 before connecting, using synthetic placeholders. |
| Redmi | Final Review APK installed and cold-launched in 3,693 ms. The installed package hash matches `7BF3553B7206F91676B77FFA254AD552D6605C495EE643FDF1A734EF48A330B2`. Latest APK passed repeated offline Parent child switching. |
| Disposable state | The local mock browser fixture and the temporary PostgreSQL test directories created for this work were removed. |

An interrupted browser run exposed a route race during initial session restoration. The route now waits for the current session lookup, and admissions passed on the final 34-test run. The Kotlin proxy started with a nullable SDK decoding type that failed compilation. Decode the generic JSON response and then handle null explicitly. The corrected builds passed. Android KSP emitted a nonfatal AWT diagnostic and existing SDK/library warnings. No raw device logs or real school data were retained. The existing Gradle instrumentation smoke test was not installed because it targets the Debug package by default. The Review app's package identity and real UI flows were checked directly through ADB.

Reproduce from the Admin repository with `npm run test:db`, `npm test -- --maxWorkers=2`, `npm run test:e2e`, `npm run build` and `npm run lint`. From Android with JDK 21 use `gradlew.bat :app:testDebugUnitTest :app:assembleDebug :app:assembleReview -PrevenexOfflineReview=true --max-workers=2 --console=plain`. Run `node --test supabase/tests/razorpay-edge.test.mjs` in Android for the isolated payment handler. The verified device procedure and artifact paths are in the Android device report.


## Report completeness fix — continuation after DeepSeek package

Implemented complete bounded reads for the existing Reports page. Previously attendance/marks/fees and related datasets used single capped requests; the hosted row cap could silently truncate totals and exports. New src/lib/reportRows.ts pages using actual returned lengths and exact counts, rejects missing counts, unexpected empty pages, changing counts and datasets above 50,000 rows. src/api.ts adds loadReportData with explicit school/session filters, deterministic ID ordering and existing caller RLS. src/pages/Reports.tsx now uses that API. Existing other list APIs are unchanged.

Files: src/lib/reportRows.ts; src/lib/reportRows.test.ts (five cases); src/api.ts; src/pages/Reports.tsx; validation/showcase_report_reads.mjs. No migrations, grants, policies or hosted application rows were changed. Actual GoTrue/TOTP and PostgREST reads for eight report datasets matched independent read-only SQL ID sets, including multi-page marks; a second-school Principal could not read the first school's fees. Receipt: test-results/showcase-report-reads-1797253011558.json (nine checks). Tests used existing synthetic fixtures only.

Results: 64 Vitest tests / 15 files passed; Admin build passed; lint passed with existing warnings; whitespace check passed. Private-configuration scan passed for twelve current build assets: test-results/admin-release-candidate-1797253035472.json. This new local candidate differs from the earlier candidate; the earlier preserved candidate remains under .local/admin-release-preserved-1797239805027/. Neither was deployed. Android lint was not rerun.

Limits: report reads are not a transactional snapshot; same-count concurrent edits can change row contents between pages. Large reports require filtered server aggregation/export, not increasing the browser cap. New Reports browser workflow, export accuracy under concurrent edits and hosted load acceptance remain pending; API read evidence is not browser acceptance.

Next: add a focused Reports browser acceptance using existing synthetic fixtures, then inspect existing school provisioning/account contracts and complete the highest unblocked onboarding path. Provider acceptance remains blocked until fresh credentials and controlled external-test authorization; do not reuse exposed secrets. Rollover/scholarship financial policy remains undecided.


## Reports browser acceptance and operator onboarding continuation

Reports browser acceptance passed five checks against the built Admin and real hosted backend, with zero console errors: test-results/showcase-reports-browser-1797253361534.json. Attendance CSV row counts and fee CSV billed/paid sums matched independent SQL reads. Refresh/re-login and second-school empty fee visibility passed. The earlier failed attempt is preserved in showcase-reports-browser-1797253315445.json; its sign-out/login timing issue was fixed with explicit login-form readiness and bounded waits. Script: validation/showcase_reports_browser.mjs. No application data was written.

Added scripts/provision-school.mjs: operator-only CLI with default read-only confirmed-identity preflight and explicit --apply. It accepts an ignored .local JSON file with exactly school_id, school_name, session_id, session_name, principal_id, principal_name and principal_email. It loads SHOWCASE_DB_URL privately, checks confirmed identity/profile scope, delegates creation/collisions/idempotency to existing provision_school RPC, and verifies linked school/session/profile/settings before commit. No Auth password or creation API is involved. Errors expose only stage/code. Usage: node scripts/provision-school.mjs .local/INPUT.json [--apply]. Apply is a hosted write operation and must stay within owner-approved tenant scope; public self-registration remains incomplete.

Actual existing synthetic tenant: read-only preflight PASS; explicit idempotent apply with read-back PASS; mismatched identity rejected PASS. Receipt: test-results/operator-onboarding-cli-1797253426337.json. New tenant creation through this CLI has NOT been tested; existing canonical RPC creation/security/concurrency tests remain separate evidence. No migration or Edge deployment was required; canonical provision_school is unchanged. Neither provider transactions nor school policies were invented.

Still pending: public onboarding activation/ownership policy and client flow; transaction-snapshot/filter/export and load acceptance for reports; full transport vehicle/driver/attendant registry; scholarship lifecycle; approved rollover/transfers and result corrections; Parent checkout/Accountant breadth; provider/device/reconnect acceptance. Fresh provider configuration and external-test authorization are required before transactions/delivery.

Post-batch preservation: test-results/showcase-preservation-1797253439478.json confirms no baseline-row changes across 64 tables after excluding the recorded synthetic scopes; the eight previously recorded Login ID limiter rows remain separately accounted for.

## DeepSeek ownership and return protocol

Updated DEEPSEEK_START_HERE.md and docs/DEEPSEEK_HANDOVER_2026-12-14.md; created docs/DEEPSEEK_RETURN_TO_CODEX.md. Both READMEs reference the ownership transfer. Fresh inspection found the manifest now lists 58 migrations including local migration 42 transport fleet registry; its execution/tests/hosted state are explicitly unverified by this documentation transfer. No application, hosted, Git or deployment action occurred. DeepSeek must inspect existing fleet work before creating replacements. Codex resumption requires saved on-disk updates and the return report, not automatic access to Antigravity chat.

## Transport fleet registry completed and verified — 14 December 2026

Implemented and verified the transport vehicle/driver/attendant registry. Migration `202612140042_transport_fleet_registry.sql` adds three additive tables (`transport_vehicles`, `transport_staff`, `transport_route_crew`) with staff/transport-manager read RLS and RPC-only writes. `save_transport_vehicle`, `delete_transport_vehicle`, `save_transport_staff`, `delete_transport_staff` and `set_route_crew` require an active ADMIN/PRINCIPAL profile, an AAL2 session and reasons for removals/assignments; every change is audited through `record_revisions`. Assigning a crew refreshes the legacy route payload snapshot (`vehicleNumber`, `driverName`, `driverPhone`, `attendantName`) that `child_transport()` exposes to the Android Parent client. Capacity is refused below the seats already in use, and an assigned vehicle/person cannot be retired, re-roled or removed. No existing row is changed; there is no billing.

Admin: `src/pages/Transport.tsx` gains Vehicles and Drivers & attendants cards (add/edit/remove with history) and a per-route Crew dialog; `src/api.ts` and `src/types.ts` wrap the new RPCs. The mock mirrors the wire contract and `mock/fixtures.json` carries synthetic fleet rows. Also corrected double-encoded characters already present in `Transport.tsx`.

Validation: `validation/transport_fleet.test.mjs` (21 checks) covers create/update/delete, role and lifecycle guards, capacity below seats in use (at assignment and on later vehicle edits), foreign-school denial, parent/AAL1 denial, snapshot refresh, parent read consistency and revision audit; it is registered in `validation/run-all.mjs`. Full database regression: 33 passed, zero failed/blocked (`test-results/backend-regression-1797254525191.json`). Vitest 64 tests / 15 files passed. `npm run build` passed with the existing chunk-size warning; `npm run lint` reported zero errors (existing warnings). `validation/deployment_reconcile.mjs` verified 58 ordered migrations and 22 Edge source files.

A read-only hosted drift probe (`validation/showcase_transport_fleet_probe.mjs`, SELECT-only, read-only transaction) found the showcase clean: none of the three tables, five functions or `erp_private.transport_date` exist, while 1 route and 1 allocation row remain untouched (counts only). Receipt: `test-results/showcase-transport-fleet-probe-1797254623242.json`. Migration 42 remains local only: not applied to the hosted showcase and not deployed. No Git commit/push, provider transaction, device run or Vercel change was performed.


## Codex review of DeepSeek fleet return — 14 December 2026

Read the return report and actual fleet migration, test, UI and API source. Verified migration SHA-256 07c202cd5058cc618f35dd805d3b43ea9536da8373bca7d6fec7344f13cbef31 matches the report. Manifest verification passed for 58 migrations and 22 Edge files. Inspected the recorded 33-suite regression receipt; these are DeepSeek's local results, not newly rerun tests. Fresh read-only hosted probe passed: test-results/showcase-transport-fleet-probe-1797257142826.json. No fleet tables, public functions or helper exist hosted; one route and one allocation remain. No hosted writes were performed.

Review follow-up before hosted acceptance:

1. Registry edits update only vehicle/staff payloads. set_route_crew copies vehicle number and driver contact details to the legacy route payload only at assignment time. Editing an already assigned vehicle/driver can therefore leave child_transport's Parent-visible snapshot stale. Add propagation or authoritative read composition and a regression test.
2. Vehicle capacity is checked against current assigned seats at crew assignment and vehicle edits. The existing student allocation path must also enforce the assigned vehicle capacity on subsequent allocations and route-capacity edits. Add a test where route capacity exceeds assigned vehicle capacity, then another student is allocated. Current sequential fleet checks do not establish this invariant.
3. set_route_crew reads vehicle/staff without row locks while status/capacity edits lock their registry rows. Test concurrent assignment versus retirement/role/capacity changes, and concurrent duplicate vehicle numbers. Vehicle-number uniqueness is checked by SELECT EXISTS rather than a unique constraint. Verify and enforce those invariants consistently before hosted rollout.

These follow-ups come from source inspection and require targeted regression evidence. Existing green tests remain valid for their covered cases. Fleet browser and actual hosted/device acceptance remain pending. No hosted apply is authorized by the pasted return report.


## Fleet consistency implementation — current execution checkpoint

Added canonical migration 202612140043_transport_fleet_consistency.sql after the unapplied fleet registry migration 42. It adds a unique vehicle-number index, transaction serialization before transport/catalog/allocation mutations, route capacity/snapshot guards and registry-edit snapshot propagation. The original migration 42 is preserved. A conservative shared transaction advisory lock also serializes existing catalog write RPCs; load acceptance must assess contention. Existing route/financial policies remain the source of authority.

Expanded validation/transport_fleet.test.mjs from 21 to 30 checks. All 30 passed locally, covering snapshot updates visible through child_transport, later allocation and route edits exceeding vehicle capacity, rollback of a rejected allocation, duplicate creation races and assignment-versus-retirement races. An initial new synthetic test student reused an admission number and was corrected to a unique test admission number; that was test fixture failure. Manifest now verifies 59 migrations and 22 Edge files.

Fresh hosted body comparison confirmed save_catalog_record, delete_catalog_record and assign_student_transport match canonical pre-fleet definitions: test-results/fleet-preapply-source-1797257463692.json. Combined 42/43 rehearsal (66 statements) passed and rolled back: test-results/showcase-rehearse-1797257491866.json. Prepared supabase/reconciliation/showcase_09_transport_fleet.sql. Full 33-suite local regression is running; no committed hosted fleet apply at this checkpoint.

Prepared validation/showcase_fleet_acceptance.mjs and validation/showcase_fleet_browser.mjs for authenticated synthetic-only acceptance after successful regression/application. They have not yet run. Policy/provider questions were sent to the owner; pending answers do not establish authorization.


## Hosted fleet completion and physical Android findings

Applied combined reviewed migrations 42/43 after full 33-suite regression passed (test-results/backend-regression-1797257753397.json), fresh canonical body comparison and rollback rehearsal. Apply receipt test-results/showcase-apply-1797257789412.json confirms 66 statements with SHA-256 7b2ed4e80d482d14099a0bffde450fd5dbcc9736487267b2b5a0fe790b9eab99. The owner instructed completion of remaining work including the returned fleet task. No earlier batch was replayed.

Hosted fleet API acceptance passed six checks: test-results/showcase-fleet-acceptance-1797257810487.json. Actual Principal Auth/MFA, vehicle/person creation, crew assignment, Parent read-back, edit propagation, assigned retirement denial and cross-school/role denial passed. Actual built Admin browser passed four checks with zero console errors: test-results/showcase-fleet-browser-1797258016418.json, covering vehicle save/SQL read-back, refresh, crew save/SQL read-back and logout/re-login. Earlier failing browser receipts remain; corrected test selectors for composite table-cell text and awaited dialog closure instead of the submit-button label changing. Synthetic rows remain scoped and preserved. Preservation receipt test-results/showcase-preservation-1797258093341.json confirms original records across 64 baseline tables preserved, with the separately documented eight operational limiter rows.

An authorized USB device is connected. Installed the verified cloud Debug APK (SHA B3B22CE914A11C1A090A0008FC142413FA83C917CAB5E62592302D6FE057FC96), separate com.revenex.erp package. Actual synthetic Principal password login and TOTP challenge reached the school dashboard. The device exposed a real compatibility error: required dob absent in the synthetic legacy teacher payload. Read-only scoped inspection confirmed two student payloads have dob and the one teacher payload lacks optional teacher details. Added backward-compatible defaults for descriptive/metric fields in Teacher in Android Models.kt and two LegacyTeacherPayloadTest cases; required teacher identity/name remain required. Focused JVM test and replacement Debug build are currently running in isolated output .local/android-cloud-fix-build-20261214. This fix is not yet verified on-device. Prior final-c lint PASS applies to the pre-fix source; rerun appropriate checks after this model change before final release. UI dumps containing synthetic/private session details are ignored under .local and must not be published wholesale.

Owner approved a proposed configurable synthetic procedure: operator-approved school activation and manual scholarship review with an independent award approver, no automatic eligibility or disbursement. This procedure is proposed, not a real school's policy. Provider TEST authorization was granted, but subsequent clarification defers credential rotation, forbids known compromised keys for transactions/delivery, and provides no email mailbox yet. Hosted provider metadata still shows December 12 timestamps for Razorpay/Resend; email-hook and push-dispatch signing configuration is absent. Keep external transactions/delivery pending fresh secure configuration and the designated test mailbox. The connected test device is authorized for future push testing.


## Proposed manual scholarship workflow and Android compatibility continuation

Owner approved a proposed configurable synthetic procedure. Added migration 202612140044_manual_scholarship_awards.sql with scholarship_procedures and scholarship_applications, tenant/session RLS, four AAL2 administrator RPCs, explicit opt-in, independent review/award, idempotent request and award, audit revisions and authoritative fee updates. Awards preserve paidAmount/transactions, reject existing concessions pending a combination decision, refuse pending online payments, and never disburse funds. A direct-write guard prevents bypassing independent review while the school procedure is enabled. This is a proposed showcase procedure rather than an approved real-school policy.

Added src/components/ScholarshipWorkflow.tsx and API wrappers, integrated the Scholarship page, and added synthetic mock wire handlers. Existing direct concession buttons are disabled when the school opts into the reviewed workflow. Source manifest now lists 60 migrations and 22 Edge/support files. Dedicated validation/scholarship_workflow.test.mjs passed. Full backend regression passed 34/34, zero failed/blocked: test-results/backend-regression-1797259178328.json. Admin unit 64/64, build and lint passed, existing warnings retained. Corrected an initial SQL quoting mistake and two TypeScript integration errors before those passing results.

Hosted rehearsal passed and rolled back: test-results/showcase-rehearse-1797258849154.json. Applied 18 statements: test-results/showcase-apply-1797259213153.json, SHA-256 d2f937767cb483b322d30b019f0b2395a6093a1f3cc9e1794cf0bec0a61689d3. Hosted acceptance passed six checks: test-results/showcase-scholarship-acceptance-1797259488092.json. Actual new synthetic admission/enrollment created the fee through canonical RPCs, then application replay, independent approval, award replay, SQL billing read-back, direct-edit denial and role isolation passed. A prior test tried a direct fee INSERT and received the intended 42501 permission denial; fixed the test to use admissions rather than broadening grants. This acceptance script creates controlled synthetic records and must not be rerun blindly.

Actual Admin scholarship browser lifecycle passed four checks with zero console errors: test-results/showcase-scholarship-browser-1797259583736.json. Principal created an application, could not approve it, a different Admin approved/applied the award, SQL verified billing/paid fields, and refresh retained AWARDED state. Later UI changes to disable legacy direct edits and additional mock wire support are under targeted regression; do not mistake the earlier candidate hash for the newest source.

Physical Android cloud Debug sign-in/MFA succeeded but exposed legacy/minimal payload decoding gaps. Teacher optional descriptive fields now have empty/default values; two Teacher regression tests and the first Debug rebuild passed. Preserved that APK at .local/android-cloud-debug-preserved-a24f94574a718644.apk, SHA A24F94574A718644B69E12A34C06DA5695C0813FD3BFA22225F94586A1665447. Device retest moved past missing teacher DOB and exposed missing exam subject date. Added exam schedule aliases (name/title and examDate dates), optional schedule metadata and nullable passing criteria rendered as Not configured. A third regression case is added. This second build/test is running; device reacceptance and fresh current-source lint remain pending. The automation requires explicit Android display 0 and bounded retries for transient null UI roots. Private UI dumps stay ignored under .local.

Files include Android Models.kt, SupabaseDataSource.kt, LegacyTeacherPayloadTest.kt and the two academic display sites; no database personal records were patched to hide decoder errors. Raw-source compatibility changes preserve required identity/name/subject/maximum fields. Scholarship disbursement, self-service parent applications, existing-concession combinations, public onboarding completion, provider delivery, rollover/transfers, result amendments and broad performance/recovery acceptance remain pending.

## Latest Gmail invitation and Hydrogen test update — 14 December 2026

Owner authorized the designated synthetic Gmail mailbox. The Admin account-invite request returned `invited: true`, DB read-back found one synthetic Accountant Auth/profile, owner screenshot confirms Inbox receipt, and a read-only check after click shows Auth email confirmation true. The actual callback in the screenshot was `localhost:3000/`, not the earlier assumed port 5173 route. Browser reported connection refused because no local server was listening. The Admin callback page currently expects `/auth/account` + `token_hash`, while the email returned a root `access_token` fragment. No password setup was completed; recovery email was not sent. The screenshot exposed a bearer token; it was not saved or reused. Owner must revoke/sign out that synthetic session without deleting the user. See the updated integration acceptance report for sanitized read-backs.

Hydrogen's `PushRegistrar.kt` now has sanitized state/error classification and `PushRegistrarTest.kt` was added. First Gradle attempt exited 1 because `:app:compileDebugKotlin` could not delete a shared classes directory in use; a later log is incomplete at that task. Do not call the Android focused test passed. Admin Edge handler tests show 75/75; Admin Vitest latest rerun 48/50 with two Faculty failures/timeouts plus worker errors. Admin lint has 17 warnings/0 errors but no captured exit code; build log has a built marker without reliable process exit. Inspect logs before claims.

Immediate next: revoke the exposed synthetic session; fix and test the callback locally for the actual root/implicit-token link without hosted configuration changes; then run a fresh password recovery test to the authorized synthetic mailbox. Keep a local server on the matching callback only after the app flow is ready. Continue other work while Gradle/provider blocks remain.

## Account-link hardening, guardian onboarding and operator-reviewed school onboarding — 15 December 2026

Hardened the account-link callback (`src/lib/accountCallback.ts`, `src/supabase.ts`, `src/App.tsx`, `src/pages/AccountLink.tsx`): query and fragment parameters are merged, conflicting duplicates are rejected, GoTrue error/PKCE callbacks are classified, and token hashes match without a fixed alphabet. Parser and page tests pass (18); real-browser Playwright E2E passed 3/3 with isolated output `.local/playwright-runs/1797272705754-34916`. Hosted recovery remains unverified until the fixed client is deployed and a fresh owner-coordinated password save is completed.

Added guardian onboarding to admitted applications in `src/components/AdmissionApplications.tsx`: for ENROLLED applications, a `GuardianAccess` panel lists linked parents, links an existing active parent, or invites a new guardian through the `admin-accounts` Edge Function. Duplicate guardian emails are refused with an existing-account hint; failures and unconfirmed deliveries are surfaced. `src/api.ts` gained scoped `listStudentParentLinks`. Component tests 13/13. No database change.

Implemented the operator-reviewed school onboarding procedure in migration `202612150045_school_onboarding.sql`: authenticated intake table with own-row RLS, idempotent submission and rejected-request reopen with ownership evidence, independent confirmed operator review, approved-only activation through canonical `provision_school`, and an `OPERATOR_ACTIVATED_SCHOOL_ONBOARDING` audit row. Extended `scripts/provision-school.mjs` with read-only-by-default `--review` and `--activate` modes requiring `--apply` for writes, input confined to `.local`, confirmed/independent operator checks, state/version checks, sanitized failures and read-back verification; the existing PROVISION path is preserved. Added flag-gated client intake (`VITE_SCHOOL_ONBOARDING`, default false) with `/onboarding`, `needsOnboarding` handling in auth, `src/pages/Onboarding.tsx`, API wrappers and mock mirroring. UI exposure awaits frontend-owner approval; the procedure remains proposed, not a real school's policy. Manifest updated to 61 migrations / 22 Edge files.

Verification: `validation/school_onboarding.test.mjs` PASS including the operator-CLI end-to-end checks; full backend `validation/run-all.mjs` 35/35 passed, 0 failed/blocked (`test-results/backend-regression-1797274302673.json`); Admin Vitest 89/89 across 17 files; build exit 0; lint exit 0 (pre-existing warnings only); `validation/reconcile_test.mjs` 10/10. No hosted migration, Edge deploy, provider call, Vercel action or Git commit occurred. The CLI end-to-end ran only against the disposable embedded PostgreSQL. Sanitized receipt: `.local/deepseek-batch-20261215-000300/receipt.json`.

### 15 December 2026 — Recovery and payment checks
- Created and linked one synthetic Student profile for the designated mobile test account. Corrected its missing Android student payload fields and verified database read-back.
- Android recovery link unit tests passed (Gradle exit 0). Web recovery regression passed 20/20. The Student sign-in reached the mobile interface. Full Student dashboard acceptance after the payload correction awaits owner confirmation.
- Synthetic school has active Principal, Admin, Accountant, Teacher, Parent and Student profiles. Recovery uses shared Supabase Auth; live recovery for each role remains untested.
- Local payment authorization, refund and webhook tests passed (exit 0). Razorpay hosted TEST checkout, webhook delivery and refund remain untested. Fresh TEST credential provenance and provider setup must be verified before transactions.

### School ID sign-in and invitations — 15 December 2026
- Android now offers email or school code plus Student/Teacher login ID. Both paths use Supabase Auth and the existing role/MFA checks.
- Local admin-accounts provisioning now assigns a school-scoped login ID to new Student/Teacher accounts and displays it to the administrator. Account setup defaults to email invitation. Passwords are chosen through the invitation link.
- Local Edge handler tests: 49/49 passed. Admin production build passed. Android compilation is being verified.
- Hosted deployment and live ID sign-in remain pending. The existing synthetic Student has no assigned login ID. Verify LOGIN_ID_ENABLED, school code, deployment versions and invitation delivery before acceptance. Admin and Principal continue to sign in by email with MFA. No hosted changes or deployment were made for this batch.

### Verification update
Android Debug Kotlin compilation passed with exit 0. Admin build and 49 account and login ID handler tests passed. Hosted deployment and live ID sign-in remain pending.

### Hosted school ID rollout — 15 December 2026
- Downloaded and compared hosted sources in .local/id-review-5c14b261150944da88b0c933a197b7e5. login-id v2 matched local source. admin-accounts differed only by ID allocation and response fields. Shared dependencies matched.
- Deployed admin-accounts only to the existing Supabase project. Inventory confirmed version 2 ACTIVE with JWT verification enabled. Vercel was unchanged.
- Added two missing login IDs to active Student/Teacher profiles in the synthetic showcase school. Existing IDs were preserved. A live synthetic Student login through login-id returned a session and Auth verified the user.
- Debug APK built and installed successfully. Device sign-in through the new UI and live invitation acceptance remain unconfirmed. No invitation emails were sent in this rollout.

### Showcase credentials and release review — 15 December 2026
- Simplified the synthetic showcase school code and three synthetic account emails/passwords. Student and Teacher IDs are S001 and T001. Passwords are shared separately with the owner. Principal MFA remains enforced.
- All three accounts authenticated against hosted Auth. Student and Teacher ID sign-in returned valid sessions. Principal and Student could read the same student fee through RLS. Teacher fee access was denied.
- Admin unit tests passed 93/93 and lint exited 0 with existing warnings. Database regression is recorded separately when complete.
- Live Vercel root returned 200 with no browser page errors. Direct /login and /auth/account returned 404. The local SPA fallback needs an approved deployment.
- Hosted writes in both directions require a controlled AAL2 staff session and device acceptance. Local tests cover the RPC contracts. Full browser/device acceptance remains open.
- No Git commit, push or Vercel deployment was performed. Do not use showcase passwords for real schools. Rotate or deactivate these accounts before onboarding real users.

### Final local regression result
Database regression completed with 35 passed, 0 failed and 0 blocked. Evidence is test-results/backend-regression-1797317649541.json. Admin unit tests passed 93/93. Browser checks confirmed the deployed root loads and direct /login and /auth/account return 404. Hosted cross-client writes and complete device acceptance remain open. Both repositories retain uncommitted changes.

### Web MFA role scope — 17 December 2026
- Changed the local web gate in `src/auth.tsx` to request TOTP for ADMIN, PRINCIPAL and ACCOUNTANT. PARENT remains role restricted but proceeds after password sign-in without MFA enrollment. Android source inspection confirmed its existing TOTP branch applies only to PRINCIPAL. No hosted Auth factors, backend AAL2 guards or database records changed.
- Final focused web MFA/Login tests: 5/5 passed (exit 0). Admin build exited 0 after the helper refactor, with a bundle-size warning. Lint exited 0 with pre-existing warnings. No Vercel deployment, commit or push occurred.
- Owner subsequently requested Accountant MFA as well. Updated `src/lib/webMfa.ts` and its role test; focused web MFA/Login tests passed 5/5 (exit 0), and the Admin build exited 0. Live Accountant authenticator enrollment/challenge still requires manual browser acceptance. No backend or hosted Auth factor was changed.
- The Vite development server printed ready but did not respond to HTTP within 20 seconds. Stopped only that newly started server and launched the already-built Vite preview on port 3000; a local GET `/login` returned HTTP 200. The preview remains local and does not alter Vercel. Owner was asked to complete the Accountant TOTP browser step without sharing codes or setup secrets.

### Owner-authorized synthetic role conversion — 17 December 2026
- Read-only inspection found the designated Gmail identity was one active ACCOUNTANT profile in the showcase school, with one Auth user, one active session and one verified TOTP factor. The owner explicitly chose conversion to ADMIN instead of a separate alias account.
- In one guarded database transaction, updated only that profile from ACCOUNTANT to ADMIN and inserted one `audit_logs` row. Independent read-back confirmed active ADMIN, one matching audit entry and the verified factor preserved. No password, Auth user, factor, other role or school record was changed. The previously posted password was not installed.
- Existing sessions were not revoked; the owner should sign out and sign in again before acceptance. The current password is not retrievable from Supabase. If forgotten, request recovery from the same browser used to open the email. Browser Admin MFA and dashboard acceptance are pending; Vercel production remains unchanged.
- Owner reported the converted account's previously verified authenticator is lost. Password recovery alone cannot clear TOTP. The existing `admin-accounts` `reset_mfa` path requires a different AAL2 Admin/Principal actor, refuses self-reset, and audits factor removal. Availability of such an actor is being checked; no factor or session was removed through SQL.
- Owner then reported a generic password-save failure on the local recovery page. The precise GoTrue error code is not yet captured, so its cause is unverified. Updated `AccountLink.tsx` to show safe, specific guidance for weak/same-password and expired-session errors and a sanitized code for other failures. The page retains its verified in-memory recovery session after policy rejection, allowing a stronger-password retry without reusing the one-time link. Added a regression for reject-then-retry; AccountLink suite passed 10/10 and Admin build exited 0. Browser/provider acceptance for this exact recovery attempt remains pending.
- Corrected recovery guidance to the existing eight-character client minimum at the owner's request; no hosted Auth password policy was changed. AccountLink tests again passed 10/10 and Admin build exited 0. An eight-character password may still be rejected by Supabase's independently configured policy; live acceptance is pending.
- Added independent show/hide eye controls to both recovery password fields. A new interaction test confirms each field toggles without changing the other. AccountLink tests passed 11/11, Admin build and lint exited 0 (existing lint and bundle-size warnings). The hosted Auth password policy was not weakened; the reported weak-password rejection remains pending a user retry with a unique policy-compliant password.
- Follow-up investigation found the account has a verified MFA factor and Supabase Auth's user-update path rejects password changes from AAL1 when MFA is enabled (after password-strength validation). The old UI incorrectly mapped every HTTP 401 to an expired recovery session. Removed that broad mapping, added `insufficient_aal` handling and a recovery-page TOTP challenge for users who still possess their authenticator. The lost-device case explicitly points to a different verified school administrator; another email does not bypass MFA. Focused AccountLink tests passed 12/12 and Admin build exited 0. The exact hosted error code from the owner's failed attempt was not captured, so live recovery remains unaccepted. No hosted factor, user, session or Auth setting was changed.
- Owner confirmed a different verified Admin/Principal is available. Read-only database check confirmed the converted target is not a protected Principal recovery authority. The existing `admin-accounts` reset-MFA handler tests passed 35/35, including self/cross-school denial and audit behavior. Owner was directed to execute only that account's **Accounts → Reset sign-in security** action from the other verified account. Awaiting its hosted result; no reset was executed by Codex.
- Owner clarified no enrolled authenticator is available and explicitly requested a new QR. The authenticated project-owner CLI could retrieve the project's Auth admin key directly into process memory; no key was printed or saved. The Auth Admin API read-only check confirmed exactly one verified TOTP factor for the designated synthetic Admin account. An operator recovery removed only that factor through the Auth Admin API, with started/completed `audit_logs` entries. Auth API verification and separate PostgreSQL read-back both confirmed zero remaining factors, active ADMIN role and one completion audit. Password and Auth user were untouched; five historical session records remain. No other factors/users or Vercel production changed. A new password reset (if old password unknown), fresh QR enrollment, AAL2 sign-in and Admin dashboard acceptance are still pending owner browser action.
- Owner later reported a Supabase Dashboard user-delete failure. Read-only FK reference counts for the designated synthetic Admin showed one `public.notifications.recipient_id` row with a NO ACTION FK to `profiles`, plus one Auth identity and five Auth sessions with CASCADE; deleting Auth would cascade to the profile but be blocked by the notification. This is the likely cause for that account, pending the dashboard's exact error text. No delete or notification change was performed. Account deletion is unnecessary for QR re-enrollment because the factor count is already zero.

### Account deletion investigation — 17 December 2026

Read-only inspection found 15 Auth users, one protected student and 14 accounts without verified synthetic provenance. The incoming FK catalog and trigger inventory are in `ACCOUNT_DELETION_CATALOG_2026-12-17.json`. Auth logs were queried, but no matching deletion event with a constraint name was recovered. The Postgres log query failed. Shared ID-card issuer attribution blocks a safe blanket deletion. Added conservative review and server-side Auth Admin deletion scripts with an explicit approval manifest and a zero-ERP-reference requirement. Policy tests passed 2/2 and the hosted read-only review completed. The Auth deletion path has not been tested against a disposable Auth service. No hosted deletion occurred. See `ACCOUNT_DELETION_REVIEW_2026-12-17.md`.
### Named showcase account cleanup — 17 December 2026

The owner named three accounts for deletion. Read-only inspection confirmed all three belonged to the synthetic showcase school. The Teacher and Admin each had one blocking notification and no push delivery references. Their notifications were removed and the Auth Admin API deleted the two users, with start and completion audit entries. Independent read-back confirmed both absent and the protected student still present. The recovery Principal remains because three historical recovery cases reference it. Those audit records were preserved. No other accounts were deleted.
