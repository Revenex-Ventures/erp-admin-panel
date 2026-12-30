# Independent Revenex comparison and final audit

Audit scope: `D:\VS Code\REVENEX-Android-App` at `6737e31` and `D:\VS Code\erp-admin-panel` at `6b254c0`, both on `codex/end-to-end-recovery`. Original comparison points are Android `a265f80`, ERP `b0200d2`, and Isha's approved Android UI commit `7b6b795`. This is a review-only report. No app source, migration, phone installation, hosted project, branch, stash, or remote was changed.

Evidence labels used below: **source** means current checked-in implementation; **fresh test** means rerun in this audit; **saved local** means existing records or UI XML from the isolated acceptance work; **handover claim** means reported but not independently rerun. A successful test at one layer does not establish success at another.

## A. Executive summary

The documented original goal was one school-scoped Supabase backend for Android and ERP, full role and tenant isolation, recovery of useful historical features, bidirectional workflows, Test Mode payments, controlled email/push, physical phone acceptance, and preservation of Isha's design. This comes directly from the original complete-backend-recovery request and the repositories' integration documents; exact visual approval criteria beyond commit `7b6b795` are **UNKNOWN**.

The pre-Helium baselines already contained the 62-migration candidate, eight Edge Functions, Test Mode payment/refund work, and broad local regression coverage. Helium's actual code contribution since those baselines is limited to the AI prompt import, one Student Finance status filter, a physical-device preparation script, and a prompt drift assertion. ERP changes in this interval are documentation only. These are useful corrections, but the handover's broad readiness statements are stronger than the evidence supports.

**Independent verdict:** retain the prompt bundling and refunded-transaction display change, improve their build/test and financial presentation contracts, and improve the device script. Do not replace established payment or authorization architecture. Production remains blocked by unreviewed hosted schema drift, incomplete phone workflows, incomplete external delivery, and public GitHub origins.

Key evidence limits discovered in this audit:

- The saved schema comparison contains **137 raw function fingerprint differences**, not definitions or a reproducible list of the claimed **53 after line-ending normalization**. Behavior cannot be classified from MD5 mismatch alone.
- The isolated local Supabase endpoint at `127.0.0.1:54321` refused connection during this audit. The 37/37 integration claim is historical evidence, not a fresh pass.
- Of 14 `.local/phone_*.png` files cited as physical evidence, **13 start with UTF-16 bytes instead of the PNG signature and one is empty**. The corresponding UI XMLs are readable and independently confirm several displayed states.
- The physical report's **17/18** counts the PD-07 retest as another execution of the same scenario. It does not mean 17 distinct workflows passed, and PD-16/17 are API/runtime tests rather than phone workflows.
- Principal's saved UI XML confirms the MFA *challenge* only; it does not show a verified factor or the Principal dashboard.

## B. Codex versus Helium: complete baseline-to-current diff

`git diff --name-status a265f80..6737e31` identifies exactly six Android files: `README.md` (M), `StudentFinance.kt` (M), `scripts/prepare-physical-device.ps1` (A), `revenex-ai/index.ts` (M), `revenex-ai/prompt.mjs` (A), and `assistant-edge.test.mjs` (M). There are no dependency, database migration, data-layer, theme, resource, or navigation changes in that interval. The newer Android commit `6737e31` adds `-Variant acceptance` script support. `git diff --name-status b0200d2..6b254c0` identifies nine ERP files: `README.md`, `REVENEX_END_TO_END_VERIFICATION.md`, and seven added `docs/*.md` reports/checklists/matrices. There are no ERP frontend, backend, test, migration, or dependency changes in the interval. No files were removed in either repo.

| Change | Original behavior and intent | Helium change and reason | Independent judgment, evidence, action |
| --- | --- | --- | --- |
| AI prompt loading | `index.ts` read `prompt.md` at worker startup; server-owned prompt, no client secret. `config.toml` declared `static_files`. | `00183c1` imports generated `prompt.mjs` to survive Edge worker bundling. | **KEEP WITH IMPROVEMENTS, P1.** Source import and fresh Deno anonymous-entrypoint test pass; saved local runtime reported 500→401/503/400. No authorized model response or hosted bundle proved. Add deterministic generation/check command and deploy smoke test. |
| Prompt drift test | Node handler tests did not compare deployed prompt with Markdown source. | One `assistant-edge.test.mjs` assertion checks exact CRLF-normalized equality. | **KEEP, P2.** Fresh test passes. It detects drift but does not generate module or prove paid provider path. |
| Finance history | Invoice filtered to `SUCCESS`/`CAPTURED`; a settled refund reduced the ledger but was hidden in history. | `c94535d` includes `REFUNDED`. | **KEEP WITH IMPROVEMENTS, P1.** One-line source diff; saved `rvx_ui_pd07_retest.xml` independently shows ₹5,000 charge, ₹-1 refund, ₹4,999 paid, ₹1 due. Add a current-head UI regression and improve `₹-1` formatting / receipt context with design approval. |
| Device preparation | Manual ADB commands; side-by-side acceptance package existed from Codex's earlier build work. | `288324a`, `86f6c7b`, `6737e31` add/check a PowerShell helper, PS5.1 error handling and `acceptance` variant. | **KEEP WITH IMPROVEMENTS, P1.** It preserves data by using `adb install -r` and refuses multi-device ambiguity. It does not inspect APK manifest/package, embedded backend URL, public key, installed version, or signing certificate before install. `acceptance` and `review` share `app-review.apk`, so a stale offline build can be selected. Its missing-APK message incorrectly says `assembleDebug` for acceptance. Fix before relying on it as a safety gate. |
| Android README | Earlier release/test notes. | Brief 30 December status. | **KEEP WITH CORRECTIONS, P2.** Link to immutable current-head evidence and remove any implication of complete physical acceptance. |
| ERP README and verification report | Pre-Helium recovery and provider evidence. | Added summary and dated addenda. | **KEEP WITH CORRECTIONS, P2.** Distinguish saved results from fresh reruns; the report's broad `PASS` labels should use layer-specific labels. |
| ERP `docs/ANDROID_ERP_INTEGRATION_MATRIX.md` | Contract evidence lived in older parity/operations docs. | New one-page matrix. | **KEEP WITH CORRECTIONS, P1.** Several `PASS` entries mean unit/API evidence only; `razorpay-payments` order read is not native checkout, publication membership is not a Realtime event, and 401 is not authorized Edge success. Header still names pre-Helium HEADs. |
| ERP `docs/BACKEND_IMPLEMENTATION_STATUS.md` | Older implementation/operations documents. | Test and defect summary. | **KEEP WITH CORRECTIONS, P2.** Its headline HEADs and “physical NOT TESTED” are stale relative to later report. |
| ERP `docs/MORNING_HANDOFF.md` | No corresponding file. | Morning snapshot. | **KEEP AS HISTORICAL, P3.** It is a dated checkpoint, not current instructions. |
| ERP `docs/PHYSICAL_DEVICE_TEST_CHECKLIST.md` | No corresponding file. | 18-item checklist. | **REWORK, P1.** It still says USB installation is blocked and every main test is not tested. It directs installation of a generic debug APK, which is not the isolated acceptance build. Reconcile with actual results and use explicit package/build identity. |
| ERP `docs/PHYSICAL_DEVICE_END_TO_END_REPORT.md` | No corresponding file. | PD-01–22 log and 17/18 claim. | **KEEP WITH CORRECTIONS, P1.** Useful UI XML and DB write references, but count duplicates PD-07, mixes non-device tests, cites invalid PNGs, and gives Principal MFA prompt as if dashboard acceptance were complete. |
| ERP `docs/SUPABASE_DEPLOYMENT_CHECKLIST.md` | Earlier deployment/ownership docs. | New short release checklist. | **KEEP WITH IMPROVEMENTS, P1.** Correctly warns against replaying all migrations; needs exact schema-definition review and tested forward/rollback receipts before use. |
| ERP `docs/CODEX_MASTER_HANDOVER_REPORT.md` | No corresponding file. | Consolidated narrative, committed at `6b254c0`. | **KEEP AS SOURCE CLAIM, P2.** Reconcile with this audit before using release verdicts. Claims “no passwords/secrets in any commit” exceed the prior scoped scan's proof; counts and screenshot evidence need correction. |

`package.json`, lockfiles, `libs.versions.toml`, SQL migrations, ERP `src/`, Android `data/` and `repository/`, UI theme/components/resources, and application navigation show no Helium baseline-to-current diff. Thus Helium did not create new backend modules or alter the architecture. No regression is demonstrated by the fresh automated tests; physical gaps remain untested rather than proven regression-free.

## C. Helium changes to retain

Retain the static import of `ASSISTANT_PROMPT`: it removes a fragile runtime filesystem dependency while keeping the prompt server-side. Retain the exact prompt equality assertion. Retain the `REFUNDED` transaction in the Student history; omitting a real refund is a correctness defect. Retain the non-destructive device helper as a convenience, subject to the safeguards in section D. Retain dated evidence documents after relabeling their scope.

## D. Helium changes to improve

1. **AI packaging:** `prompt.md` is described as source of truth but no checked-in generation command rebuilds `prompt.mjs`. Keep equality in CI and add a reproducible generator. The existing `static_files` declaration can remain until both local and hosted packaging are verified. The fresh Deno test checks anonymous rejection after startup, not authorized quota, model, RLS, or provider behavior.
2. **Device script:** Require the expected package ID, version, signing lineage, `LOCAL_ACCEPTANCE`, endpoint and approved public-key fingerprint from the actual APK. Select the requested serial, confirm `adb reverse --list`, and stop on backend-unreachable when cloud acceptance is requested. Do not infer APK flavor from filename alone. Keep installation non-destructive.
3. **Financial display:** A captured ₹5,000 receipt stays valid after a ₹1 refund, but a standalone “₹5,000 Paid · Server confirmed” dialog can imply the invoice remains fully paid. Show captured amount, refunded amount, net credit, and outstanding balance as separate fields from server data. Keep the approved visual design unless the owner approves small display changes.
4. **Reports:** Separate distinct phone workflows, reruns, API tests, and blocked/untested cases. Re-export PNG bytes correctly, attach commit/build identifiers to each capture, and preserve valid UI XML/DB receipts. Replace stale “all 18 not tested” checklist cells with dated results.

## E. Revert or replace recommendations

No Helium application code merits an immediate revert on current evidence. Replace the **documentation claims**, not the implementation, that equate 17/18 phone executions with complete physical acceptance and that present the normalized 53 function differences as already reviewed. A script claiming to ensure safe APK selection should not be relied upon until it inspects the actual APK.

## F. Original requirements still missing or insufficiently verified

The original request explicitly required recoverable QR identity and expiring attendance passes, full Android and ERP bidirectional CRUD, all role journeys, native Test Mode checkout/failure/cancel/retry, external delivery, camera/PDF/device permissions, network interruption and restart, and hosted reconciliation. The current record supports only subsets. In particular: QR/camera and historical attendance/AI/reminders are absent from canonical source; native checkout and provider-originated HTTPS webhook are not evidenced; Principal AAL2 completion, Admin on phone, school-code login on phone, ERP-created/edited records reloaded on phone, document upload, PDF export, push permission/delivery, interruption/recovery, and full synthetic school simulation are not physically shown. Session persistence is intentionally memory-only on Android; whether that meets the product requirement is an owner decision, not a test pass for persistence. The external Razorpay presentation video was never provided, so visual conformance to it is **UNKNOWN**.

## G. UI preservation audit

An ancestor check alone would be insufficient. Actual `git diff 7b6b795..a265f80 -- app/src/main/java/com/example/ui app/src/main/res` shows **nine** Codex-era UI files changed before Helium: `AcademicsScreens.kt`, `ReportCardScreen.kt`, `AuthScreen.kt`, added `PasswordRecoveryScreens.kt`, added `PrincipalMfaScreen.kt`, `StudentDashboardScreen.kt`, added `AuthenticatorSettings.kt`, `ProfileScreen.kt`, `StudentAcademics.kt` (558 insertions, 24 deletions). These are chiefly PDF lifecycle, school-ID/password/MFA UI, and Parent transport bindings, but they visibly add controls/sections and cannot be called “Isha's UI exactly unchanged.” Relevant auth, student, Parent and profile flows therefore require visual/product review against the approved baseline. No later approved screenshot specification was found; approval of those additions is **UNKNOWN**.

Actual `git diff a265f80..6737e31 -- app/src/main/java/com/example/ui app/src/main/res` changes **only** `StudentFinance.kt`: the `REFUNDED` predicate. There are **zero Helium diffs** in login, Teacher/Principal/Parent layout, theme, resources, navigation, animations, colors, or typography. This filter changes what history displays, which is a functional UI correction. Actual `git diff b0200d2..6b254c0 -- src public index.html` is empty; ERP UI was not changed by Helium. Existing ERP `src/modules.ts` comments still describe attendance as visual/mock-only, despite current RPC-backed attendance; this is stale documentation, not evidence that the screen is disconnected. ERP `App.tsx` routes Admin/Principal, Parent, and Accountant portals; it gates onboarding behind `SCHOOL_ONBOARDING_ENABLED`. `Exams`, `Assignments`, `Timetable`, and `Materials` are read-only or limited by product scope; the mock server and sample fixture remain development conveniences, not proof of live behavior. A visual pixel comparison was not run; no valid phone PNGs were available to support one.

## H. Backend architecture and database reconciliation

**Actual client paths.** Android Compose screens observe `ErpDataRepository` flows and call `SupabaseDataSource` / payment adapters; a distinct ViewModel layer was not found in the current app. The data source uses GoTrue, PostgREST/RPC (`save_roll_call`, `write_notice`, `decide_leave`, fee reads), Storage, Realtime and Edge Functions against one configured Supabase URL. ERP pages call `src/api.ts` through `src/supabase.ts`; Admin/Principal actions reach the same tables/RPCs, with Parent and Accountant routed separately. Android-to-ERP and reverse compatibility depends on shared school/session IDs, student/section IDs, payment receipt/order references, `record_date`/`session_slot`/`version`, RLS, and published-result state. The `cross-app-sync-check.mjs` script uses two Supabase clients, not both UIs, so its PASS count does not establish two-interface synchronization.

**Migration inventory:** checked directly: 24 Android SQL files and 38 ERP SQL files, **62 total**. The Android base is frozen per `docs/MIGRATION_OWNERSHIP.md`; ERP migrations follow in filename order. Migration 45 creates a requester-owned onboarding request and service-only independent operator review/activation; it is a proposed school policy, locally tested, and not established as hosted. Migration 46 replaces `payment_orders_read` with school/session-scoped Student/linked-Parent order reads and no write grant; the saved local 37-check script tests reads but the hosted policy/receipt dependency needs definition-level review. Applying either to the hosted database without backup, exact diff, and rollback rehearsal is not justified by the current snapshot.

**Saved catalog comparison** (`test-results/operator-schema-comparison-1798552198910.json`): 66 matching relations, 1 source-only relation (`school_onboarding_requests`), 1 hosted-only (`student_id_cards`); 481 matching columns, 17 source-only, 8 hosted-only; 30 matching functions, 3 source-only onboarding functions, 13 hosted-only card/report functions, **137 raw fingerprint differences**; 172 matching policies, 1 source-only, 1 hosted-only, 3 fingerprint differences on `school_profile` staff policies; 87 matching triggers plus hosted-only `students.allocate_profile_card`; 301 matching constraints, 434 source-only and 5 hosted-only catalog identities. The large constraint identity count should not be interpreted as 434 unsafe constraint changes without reviewing PostgreSQL-generated names and versions.

The comparison snapshot lists function *keys* and `definition_md5` mismatch markers, not original/hosted/current bodies or normalization output. I also located the underlying ignored operator inventory at `D:\VS Code\REVENEX-Android-App\app\build\release\operator-inventory-20261229T132022Z.json`. Its 180 function records include identity, ACL, security-definer flag, configuration and definition **hashes**, but still no function bodies. It records eight hosted Edge deployments as ACTIVE at the time of capture; metadata proves presence, not code equivalence or successful authorized calls. Therefore the asserted “53 normalized differences” cannot be independently reconstructed or classified as formatting versus behavioral changes from available saved files. The 137 raw names are enumerated in Appendix 1 for operator triage; **none is certified equivalent or safe to replace**. Required next step is a fresh read-only hosted export of `pg_get_functiondef`, ACLs, search paths and dependency catalog, paired with same-version disposable source DB definitions and line-ending normalization. Review signature, authorization, tenant checks, AAL2 and deactivation for every changed function, then approve only targeted forward changes. In particular inspect `erp_private.context_ok`, `has_role`, `own_student`, `aal2`, `public.save_roll_call`, payment/refund functions and fee publication before rollout.

Hosted-only `student_id_cards`, `erp_private.allocate_profile_card`, the six card/report RPCs and six `_showcase_unchecked` wrappers exist in the snapshot. Their definitions and grants are unavailable here. Legacy branch `891e326` contains card migrations 13–15, but they predate ERP `deactivated_at` and AAL2 hardening. A new **ERP-owned forward migration 47 is a reasonable candidate**, not an automatic copy: capture hosted contracts, decide whether printed identity cards and expiring attendance passes are separate products, specify revocation/expiry/scan semantics, gate issuance/scanning appropriately, retain tenant and inactive-account guards, and test on an isolated fresh stack plus a hosted-schema replica. If the owner does not approve QR attendance, do not migrate dormant scan capability merely to erase a diff. `report_card_summary` may instead remain a read-only compatibility wrapper over the current authorized marks/results flow; its required product contract is still unknown.

**Historical recovery classification, from commit/file inspection and current source:**

| Commit / saved work | Feature and current classification | Recommendation |
| --- | --- | --- |
| `891e326` | Combined school operations/QR integration; selectively integrated, while QR cards, attendance passes, summary RPC and reminder SQL remain noncanonical. | Do not merge wholesale; compare individual contracts with current ERP migration ownership. |
| `83e3788`, `4abfdc8`, `57302ce` | Printed card setup, lookup/identity preview and reusable card issuance; **hosted-only / missing canonical source**. | Resolve card product rules and hosted definitions; guarded forward migration if approved. |
| `1595ee5` | Expiring QR attendance pass and scan API; **missing canonical source**, distinct from printed student identity. | Treat as separate attendance write design; integrate only with versioned `save_roll_call` and anti-replay rules. |
| `a4ed057` | PDF close/render correction; **equivalent newer approach already integrated** in `ReportCardScreen.kt`. | Retain current guarded renderer; no legacy cherry-pick. |
| `7001e5d`, `f834e19` | Verified `report_card_summary` data adapter/RPC; **hosted-only contract / pending canonical decision**. | Compare with current authorized marks/result reads; wrapper only if product needs it. |
| `78f7eef` | Monthly attendance summary and AI read tool; **partially superseded** by `attendance_summaries`, but tool/contract not canonical. | Specify period/role semantics and port only missing behavior. |
| `e374c71` | Offline collection and scheduled reminders; collection **superseded** by ERP counter-billing RPCs, reminder schedule **missing**. | Keep current ledger; define and test reminder scheduler separately. |
| `stash@{0}` | Saved attendance/date/UI work on `codex/report-card-backend`; **preserved, not applied**. Current India-date helper and versioned attendance RPC supersede its direct upsert. | Keep stash intact; do not reintroduce old write path or UI. |

## I. Razorpay and financial correctness

The pre-Helium architecture calculates orders and credits server-side, keeps secrets out of the client, checks verified capture/signature, uses event/receipt idempotency, and requires independent authorized approval for refunds. Helium did **not** alter payment server code or migrations. Saved local evidence reports a real Razorpay Test Mode web checkout and partial refund, with local signed webhook replay and ERP/Android adapter readback; these are separate layers. No native Android checkout settlement, provider-originated HTTPS webhook, cancellation/failure/retry, full refund, or Live Mode path was independently evidenced in this audit. Live Mode should remain disabled.

For the documented example, `500000` paise original fee, `500000` captured, `100` refunded implies `499900` net paid and `100` outstanding. The saved UI XML shows exactly those ledger totals and both transaction rows. Helium's filter fixes history visibility but does not reconcile the per-order “Paid” dialog with the later refund. A paid original receipt is still a historical fact; the invoice's **current** balance is not paid in full. The source formats the refund as `₹-1`, which is comprehensible but less conventional than `-₹1`. Financial acceptance needs one disposable invoice on the phone, native success/cancel/fail/retry, provider status recovery after restart/network loss, one receipt per capture, no duplicate credit on replay, a partial and full refund, and ERP/Student/Parent readback of net amounts.

## J. Physical device and test coverage audit

`adb devices -l` freshly reports authorized `f34bbd1222` (`22111317I`). This audit made no installation, launch or phone settings change. The saved physical report references Android `86f6c7b` / ERP `dad3c8a` for its first session and later retests after `c94535d`; current HEADs are newer. The PDF/checklist's 18 rows are not 18 executed distinct product workflows: PD-01–15 and PD-21–22 are 17 IDs, PD-07 was retested and counted again, PD-03 remained blocked, PD-16/17 were non-phone checks, and PD-18–20 were not run. Correct characterization is **16 distinct reported phone scenarios passed, 1 blocked, plus a successful PD-07 retest**; some “scenarios” are installation/log inspection rather than school workflows.

The saved UI XML independently confirms Student fee/refund display, Parent outstanding balance and notification text, Teacher attendance success toast, and Principal MFA challenge. The report additionally cites a PostgreSQL attendance row, but the isolated stack was down and its current database row could not be re-queried. Principal dashboard after TOTP, Admin dashboard, native payment, QR, PDF, document upload, network recovery, push, and ERP-to-phone edits are unproven. No fresh logcat or crash-duration capture was made here; “0 crashes/ANRs” is a handover claim limited to observed sessions. All 14 phone PNGs cited for visual proof are unusable (13 UTF-16-corrupted, one zero bytes); preserve the valid XMLs and regenerate future captures with binary-safe ADB redirection. `app-review-androidTest.apk` installation was blocked by MIUI user restriction, so instrumentation did not run.

Fresh non-destructive tests in this audit: ERP lint passed (0 errors, warnings), ERP production build passed (140 modules), ERP Vitest **98/98**, ERP Edge **106/106**, and the disposable PostgreSQL backend regression **36 passed, 0 failed, 0 blocked** (`test-results/backend-regression-1798637817650.json`). Android Edge **77/77**, Android PGlite selected suite **39/39**, Android Python **7/7**, and Deno entrypoint **1/1** with explicit local net/read/env permission passed. The current-head Android `:app:testDebugUnitTest` build completed successfully; parsing its 62 XML suite files gives **230 tests, 0 failures, 0 errors, 3 skipped**. The skipped cases are `HostedShowcaseAcceptanceTest.parentReadsAdminWrittenRecordsThroughTheAndroidAdapter` and two `LocalSupabaseAttendanceAcceptanceTest` cases for Teacher→Parent roll call and provider-settled fee; the local backend was offline. The first Deno invocation without `--allow-net` failed with `NotCapable`, then passed with the required permission; that was test invocation configuration, not an application failure. The earlier 228 Debug JVM result was from `a265f80`; the fresh 230-result supersedes it for current HEAD.

Test semantics matter: the 37-check local script's forbidden operations count **any error** as a denial; Storage counts HTTP 404 as a secure denial; Edge boundaries accept HTTP 404/503 as safe; attendance with no rows counts as PASS; and logout gets an unconditional “all 6” PASS even if an individual logout failed. These checks are useful smoke tests but cannot certify exact SQLSTATE, deployed Edge presence, real-time delivery, or cross-client UI behavior. All eight Edge handlers have Node unit coverage, but the saved live check has seven anonymous boundary calls and no `auth-email` call; successful authorized runtime paths for all eight are not established. The local stack was offline during this audit, so 37/37 could not be freshly reproduced. The `.local` script and credentials are ignored local artifacts, not reproducible from a fresh checkout without a documented fixture/provisioning process.

## K. Module-by-module requirement traceability and readiness

This matrix groups closely related requirements but explicitly names each original scope item. “Codex” denotes the pre-Helium candidate; Helium changed only AI loading, refund display, device prep and docs. Unless a row says otherwise, the original requirement is documented by the complete-backend-recovery request, while fine product behavior is inferred from source and may require owner review.

| Original scope | Current source / evidence | Gap and recommendation | Priority / status |
| --- | --- | --- | --- |
| Administrator and Principal auth, dashboards, MFA | GoTrue, ERP `Gate`, Android repository; saved ERP browser and phone Principal MFA prompt | Complete Principal TOTP to dashboard on phone; Admin phone journey; deactivation during session | P1 · PARTIALLY VERIFIED |
| Teacher, Student, Parent auth and dashboards | Role-scoped source; saved phone XML for all three and local Auth work | Verify full role CRUD/navigation, Parent child switching, restart | P1 · PARTIALLY VERIFIED |
| Accountant auth and finance read-only | ERP `/accountant` route, fee/receipt reads, saved local RLS | Android Accountant not supported; `AGENTS.md` says rejected but current ERP route allows it—correct documentation and verify hosted | P1 · PARTIALLY VERIFIED |
| School code, Login ID, recovery, temporary passwords | `login-id`, `admin-accounts`, account-link/Android recovery source and units | Physical school-ID sign-in, external recovery mail, full invitation lifecycle | P1 · PARTIALLY VERIFIED |
| Session persistence, logout, immediate deactivation | Android memory-only auth, ERP Supabase session, guarded RLS helpers | Owner decision on Android restart UX; fresh cut-off acceptance on all clients | P1 · PARTIALLY VERIFIED |
| School onboarding/provisioning | Operator `provision_school`; migration 45 is local proposed intake | Confirm real-school policy and hosted acceptance before enablement | P1 · BLOCKED |
| Admissions, student/faculty, class/section, links, assignments | ERP RPCs/pages, Android scoped reads; DB/browser local tests | Complete two-interface create/edit, tenant and refresh acceptance | P1 · PARTIALLY VERIFIED |
| Attendance and correction | Shared `save_roll_call`, version checks; saved Teacher phone write, Parent phone read; PGlite/DB tests | ERP edit→phone reload and exact conflict behavior not physically verified | P1 · PARTIALLY VERIFIED |
| QR cards, scan, expiring pass, identity preview | Historical branch/hosted-only card objects | Approved canonical contract, migration and camera acceptance missing | P1 · BLOCKED |
| Timetable, homework/assignments/submissions/materials | Android teacher/student flows, ERP oversight; SQL and unit tests | Full physical authoring/submission and ERP readback not done | P1 · PARTIALLY VERIFIED |
| Marks, exams, publication, report cards, PDF | Atomic publication SQL, Android rendering/export source, ERP oversight | Physical configured result/PDF and hosted summary contract unverified | P1 · PARTIALLY VERIFIED |
| Calendar, events, library, inventory, transport | ERP catalog/transport RPCs and Android role reads; local regression | Real phone/backend write/read matrix incomplete; historical QR unrelated | P2 · PARTIALLY VERIFIED |
| Fee structure, assignment, scholarships, balance | Protected fee ledger, ERP structure/concession RPCs; saved local DB/phone totals | Full ERP→Android edit/refresh and new-school invoice cases | P1 · PARTIALLY VERIFIED |
| Razorpay, receipt, refund, exceptions | Test Mode web checkout/refund saved; handlers and ledgers tested; refund phone read | Native settlement, failure/cancel/retry, provider webhook, full refund and disclosure | P0 · PARTIALLY VERIFIED |
| Counter payment, cheque, expenses, financial reports | ERP RPCs, local DB/browser tests; Android fee reads | Cross-client counter ledger and report reconciliation on fresh stack | P1 · PARTIALLY VERIFIED |
| Leave, notices/circulars, PTA, settings, rollover | Shared leave/notice RPCs, ERP forms, local tests; rollover policy docs | Physical and two-interface writes incomplete; rollover needs policy decision | P1 · PARTIALLY VERIFIED |
| Documents, private Storage, inspection | Format-only inspector, grants, ERP upload path, Android reads; negative boundary test | Physical upload/download, malware policy and same-file visibility not proved | P1 · PARTIALLY VERIFIED |
| Invitations, reset, notifications, reminders, receipts | Auth/email hooks, Mailpit and local outbox; in-app phone inbox | External SMTP, scheduled fee reminder, delivery templates/receipts across full lifecycle | P1 · PARTIALLY VERIFIED |
| FCM foreground/background and token lifecycle | Android Firebase code, server outbox and mocked dispatch tests | Real device registration, permission, scheduled dispatch and receipt absent | P1 · NOT TESTED |
| AI prompt, read-only role tools, quota/provider | Bundled prompt, tests; local disabled/unauth boundary | Authorized scoped runtime, quota, provider responses and privacy review absent | P1 · PARTIALLY VERIFIED |
| Realtime, restart, offline recovery | Realtime publication and client source; memory-only Android session | Actual change delivery, reconnect and conflict recovery not shown | P1 · PARTIALLY VERIFIED |

## L. Verified bugs and unresolved risks

Verified defect fixed by Helium: refunded entries were filtered from Student history; source diff and saved XML agree on correction. Verified defect fixed by Helium: AI worker startup relied on a filesystem prompt absent in saved local compiled worker; fresh import test and saved local 401/503/400 show the static import removes that startup failure. The original Codex plan was incomplete on both points. Verified audit/documentation defects: invalid phone PNGs, stale device checklist and several stale HEAD/readiness labels, duplicated physical count, and 137-vs-53 unreconstructable fingerprint claim. Unresolved product risks: QR/card semantics, Principal MFA completion, external provider delivery, native checkout, Android memory-only session expectation, and hosted migration drift. No fresh evidence proves a newly introduced Helium runtime regression.

## M. Production and GitHub readiness

Both current branches are local and clean at audit start. Android preserves worktrees `REVENEX-Backend-Integration` (`891e326`) and `REVENEX-UI-Preview` (`6600859`), branches and `stash@{0}`; none was applied. The configured origins are `Revenex-Ventures/REVENEX-Android-App.git` and `Revenex-Ventures/erp-admin-panel.git`. Prior authenticated inspection reported both repositories as **public** (`private:false`); this audit did not recheck changing remote visibility. No push was made. User direction is to wait for confirmed private URLs. Prior Gitleaks/history scans and ignored local secret configuration are useful but not a proof that every commit/log/doc is credential-free; realistic-looking fixture contacts still need owner review. Production needs reviewed definitions/backups, staged forward and rollback rehearsals, provider configuration and controlled end-to-end evidence. `docs/MIGRATION_OWNERSHIP.md`, ERP `AGENTS.md`, the physical checklist, and some matrices contain stale scope/status statements and must be reconciled before a release handoff.

## N. Recommended implementation plan (do not execute in this review session)

Effort is a rough engineering estimate excluding external approvals and provider delays. Each item has a concrete acceptance gate.

| Priority / effort | Problem and root cause; paths | Proposed solution and reason | Dependencies; acceptance and regression gate |
| --- | --- | --- | --- |
| P0 · 2–4 days | Hosted schema/function drift, 137 raw mismatches; sanitized hash-only snapshot. `test-results/operator-schema-comparison-1798552198910.json`, `validation/compare-operator-inventory.mjs`, migrations. | Capture fresh read-only function/policy definitions and grants; compare on same PG version; classify exact behavior, then author targeted forward changes only. Prevents accidental overwrite of hosted authorization/payment logic. | Operator read-only inventory and backup. Every claimed 53 difference gets a definition-level disposition; migration/rollback rehearsed and tenant/AAL2/deactivation/payment tests pass. |
| P0 · 1–2 days | Native finance path and refund presentation incomplete. Android `RazorpayPayments.kt`, `StudentFinance.kt`; ERP refund/receipt paths. | Run disposable Test Mode phone success/cancel/fail/retry, status recovery, partial/full refund; display historical capture and current net separately. Protects money truth. | Authorized Test credentials, phone permission, isolated stack, design review for text. One receipt per capture, replay idempotent, exact net ledger in ERP/Student/Parent; component, Edge, SQL and phone regression. |
| P1 · 2–4 days | Hosted-only card schema; historical migrations predate current guards. Android historical `202611010013`–`015`, ERP proposed `202612300047_*`. | Define product contract first; add an ERP-owned guarded forward migration or decline unused feature. Preserve QR revocation, tenant, AAL2 and inactive-user rules. | Owner QR decision; hosted definitions. Fresh and replica migrations, camera scan and negative role tests pass. |
| P1 · 1–2 days | Physical acceptance incomplete and screenshots corrupted. `docs/PHYSICAL_DEVICE_*`, ignored local artifacts. | Execute every actual checklist scenario on acceptance build, include Admin/Principal AAL2, ERP→phone CRUD, school-ID login, PDF, documents, network recovery; capture binary-safe evidence. | Isolated stack and MIUI install approval. Distinct scenario table with build hash, valid PNG/XML, DB readback, logcat; instrumentation passes or documented block. |
| P1 · 0.5–1 day | Device helper trusts filename and can select stale Review APK. `scripts/prepare-physical-device.ps1`. | Inspect manifest/package/version/signature and embedded local config; fail closed for mismatch; select build explicitly. | Build tools. Tests with offline-vs-acceptance APK and older installed version; no data loss. |
| P1 · 1–2 days | AI startup fixed, authorized workflow not proved. `revenex-ai/index.ts`, `prompt.mjs`, `prompt.md`, tests. | Add reproducible prompt generation and local/hosted runtime smoke test for authorized context/quota/model, with provider opt-in only. | Approved AI provider config. Startup, denied cross-tenant, quota, and one scoped response pass; prompt equality remains in CI. |
| P1 · 1–3 days | External email/FCM/webhook evidence absent; local Mailpit/replays do not establish delivery. ERP `auth-email`, `push-dispatch`; Android messaging; payment handlers. | Use controlled external inbox/device and provider-originated HTTPS Test webhook; verify receipt and idempotency. | Owner's external test destination/provider setup. Delivery recorded at recipient/device; no real users or Live transactions. |
| P1 · 1 day | Migration 45 is a proposed onboarding policy; 46 changes order visibility. ERP migration files and `src/lib/featureFlags.ts`. | Review each against live definitions, product rules and rollback separately; retain onboarding gate until accepted. | Operator/owner decision and catalog. Local and hosted-schema replica tests for requester, linked Parent, Teacher denial and deactivation. |
| P2 · 0.5–1 day | Reports overstate pass scope and stale docs confuse release. All Helium-added ERP docs, `AGENTS.md`, `modules.ts`. | Reconcile dates/HEADs, distinct test layers and current scope. | Verified receipts. Each PASS links to exact command/build/fixture; no stale checklist contradictions. |
| P2 · 1–2 days | Historical monthly attendance AI and scheduled reminders remain noncanonical. Historical `202611010010`/`011`, current reporting and notification SQL. | Decide if current aggregation and outbox satisfy the requirement; port only missing semantics into modern contracts. | Product cadence/consent decision. RLS, replay, timezone and due-date tests; no duplicate reminders. |
| P3 · <1 day | Minor raw timestamps, grammar and money format. Android inbox/Teacher dashboard/finance screens. | Small copy/format changes after Isha's visual approval. | Golden UI/screenshot checks in light/dark and accessibility labels. |

## O. Decisions required from the project owner

1. Confirm whether reusable printed QR identity cards and expiring QR attendance passes are active product requirements, and who may issue/revoke/scan them. Do not assume hosted legacy behavior is approved merely because it exists.
2. Confirm desired Android cold-start session behavior: sign in every process start versus secure restoration.
3. Approve or reject the real-school onboarding intake policy before exposing migration 45/UI, including evidence and operator-review rules.
4. Supply the correct **private** GitHub origins or approve changing repository visibility; public origins must not receive integration branches under current direction.
5. Provide controlled external email destination and FCM/provider configuration when ready, and approve any small UI copy/visual change to Isha's baseline. No credentials should be pasted into the report.

## P. Final verdict

| Area | Verdict | Evidence limit |
| --- | --- | --- |
| Android application | **PARTIALLY VERIFIED** | Source and fresh Edge/PGlite/Python plus 230 Debug JVM tests (3 skipped); selected saved phone XML. Full device matrix incomplete. |
| ERP Admin Panel | **PARTIALLY VERIFIED** | Fresh lint/build, 98 Vitest, 106 Edge; hosted/browser full-workflow acceptance not rerun. |
| Backend integration | **PARTIALLY VERIFIED** | Shared contracts and saved local 37/37, but stack offline today and script is API-level smoke coverage. |
| Supabase deployment | **BLOCKED** | Definition drift, legacy card objects, migrations 45/46 and rollback review. |
| Razorpay | **PARTIALLY VERIFIED** | Saved real Test Mode web capture/refund and ledger readback; native and provider HTTPS paths untested. |
| Notification delivery | **PARTIALLY VERIFIED** | Local Mailpit/outbox and phone inbox; external SMTP/FCM not tested. |
| Physical testing | **PARTIALLY VERIFIED** | Authorized device and saved UI XML; incomplete workflows, blocked instrumentation and unusable PNGs. |
| GitHub push | **BLOCKED** | Public origins; explicit user instruction to wait for private URLs. |
| Production release | **BLOCKED** | Hosted schema, payments, external delivery and full two-client acceptance outstanding. |

## Appendix 1: available function-difference inventory

The saved artifact has 137 raw `definition_md5` mismatch keys. It does **not** contain the 53 normalized-key list or either side's function body, so a per-function behavioral judgment would be invented. The following raw keys are preserved for triage; the exact source signature can be found in the migration chain, but the hosted definition must be captured read-only before comparison. All entries below have classification **INSUFFICIENT EVIDENCE** and action **compare exact definitions; do not replace based on fingerprint**.

| # | Function identity in raw snapshot | Compared field | Disposition |
| --- | --- | --- | --- |
| 1 | erp_private.aal2. | definition_md5 | Exact hosted/source definitions required |
| 2 | erp_private.admission_event.app admission_applications, from_s text, to_s text, actor uuid, note text | definition_md5 | Exact hosted/source definitions required |
| 3 | erp_private.admission_lock.a profiles, p_id uuid, p_expected integer | definition_md5 | Exact hosted/source definitions required |
| 4 | erp_private.admission_policy.p_school text | definition_md5 | Exact hosted/source definitions required |
| 5 | erp_private.admission_text.p jsonb, k text, maxlen integer, req boolean | definition_md5 | Exact hosted/source definitions required |
| 6 | erp_private.admissions_actor. | definition_md5 | Exact hosted/source definitions required |
| 7 | erp_private.allocate_section.a profiles, app admission_applications, p_section text | definition_md5 | Exact hosted/source definitions required |
| 8 | erp_private.audit_school_profile. | acl, definition_md5 | Exact hosted/source definitions required |
| 9 | erp_private.check_keys.p jsonb, allowed text[], label text | definition_md5 | Exact hosted/source definitions required |
| 10 | erp_private.clean_admission.a profiles, p jsonb | definition_md5 | Exact hosted/source definitions required |
| 11 | erp_private.clean_catalog.t text, p jsonb, old jsonb | definition_md5 | Exact hosted/source definitions required |
| 12 | erp_private.context_ok.s text, a text | definition_md5 | Exact hosted/source definitions required |
| 13 | erp_private.enqueue_push_deliveries. | definition_md5 | Exact hosted/source definitions required |
| 14 | erp_private.fleet_refresh_routes. | definition_md5 | Exact hosted/source definitions required |
| 15 | erp_private.fleet_route_guard. | definition_md5 | Exact hosted/source definitions required |
| 16 | erp_private.fleet_write_lock. | definition_md5 | Exact hosted/source definitions required |
| 17 | erp_private.guard_result_scope. | definition_md5 | Exact hosted/source definitions required |
| 18 | erp_private.has_role.roles erp_role[] | definition_md5 | Exact hosted/source definitions required |
| 19 | erp_private.log_payment_event. | definition_md5 | Exact hosted/source definitions required |
| 20 | erp_private.need_reason.why text, label text | definition_md5 | Exact hosted/source definitions required |
| 21 | erp_private.notify_published_result. | definition_md5 | Exact hosted/source definitions required |
| 22 | erp_private.online_test_payments.s text | definition_md5 | Exact hosted/source definitions required |
| 23 | erp_private.own_student.st text | definition_md5 | Exact hosted/source definitions required |
| 24 | erp_private.owns_unlinked_file.path text | definition_md5 | Exact hosted/source definitions required |
| 25 | erp_private.principal_recovery_access. | definition_md5 | Exact hosted/source definitions required |
| 26 | erp_private.principal_recovery_allowed.p_user uuid, p_aal text, p_verified text | definition_md5 | Exact hosted/source definitions required |
| 27 | erp_private.relabel.a profiles, sec_ids text[], new_grade text, new_div text | definition_md5 | Exact hosted/source definitions required |
| 28 | erp_private.require_staff_aal2. | definition_md5 | Exact hosted/source definitions required |
| 29 | erp_private.require_stored_documents. | definition_md5 | Exact hosted/source definitions required |
| 30 | erp_private.revise.a profiles, t text, rid text, act text, b jsonb, f jsonb, why text | definition_md5 | Exact hosted/source definitions required |
| 31 | erp_private.scholarship_concession_guard. | definition_md5 | Exact hosted/source definitions required |
| 32 | erp_private.school_member.s text | definition_md5 | Exact hosted/source definitions required |
| 33 | erp_private.staff_write. | definition_md5 | Exact hosted/source definitions required |
| 34 | erp_private.teacher_labels.a profiles, p_profile uuid | definition_md5 | Exact hosted/source definitions required |
| 35 | erp_private.teaches.sec text | definition_md5 | Exact hosted/source definitions required |
| 36 | erp_private.transport_date.p jsonb, k text | definition_md5 | Exact hosted/source definitions required |
| 37 | erp_private.transport_route_seat_floor. | definition_md5 | Exact hosted/source definitions required |
| 38 | erp_private.whole_number.p jsonb, k text, lo bigint, hi bigint, req boolean | definition_md5 | Exact hosted/source definitions required |
| 39 | public.adjust_fee_draft.p_draft uuid, p_patch jsonb | acl, definition_md5 | Exact hosted/source definitions required |
| 40 | public.adjust_fee_draft_unchecked.p_draft uuid, p_patch jsonb | acl | Exact hosted/source definitions required |
| 41 | public.allocate_admission_section.p_id uuid, p_section_id text, p_expected_version integer | acl, definition_md5 | Exact hosted/source definitions required |
| 42 | public.approve_fee_publication.p_session text, p_note text | acl, definition_md5 | Exact hosted/source definitions required |
| 43 | public.assign_login_id.p_user uuid, p_login_id text | acl, definition_md5 | Exact hosted/source definitions required |
| 44 | public.assign_student_transport.p_student text, p_route text, p_expected_route text, p_reason text | acl, definition_md5 | Exact hosted/source definitions required |
| 45 | public.attach_admission_document.p_application uuid, p_file uuid, p_category text | acl, definition_md5 | Exact hosted/source definitions required |
| 46 | public.attach_mark_document.p_id text, p_field text, p_ref text, p_expected_version integer | acl | Exact hosted/source definitions required |
| 47 | public.authorize_payment_actor.p_actor_id uuid, p_action text, p_aal text | definition_md5 | Exact hosted/source definitions required |
| 48 | public.award_scholarship.p_request uuid, p_reason text | acl, definition_md5 | Exact hosted/source definitions required |
| 49 | public.child_transport.p_student text | acl, definition_md5 | Exact hosted/source definitions required |
| 50 | public.claim_fee_refund.p_refund_id uuid, p_actor_id uuid, p_aal text | definition_md5 | Exact hosted/source definitions required |
| 51 | public.claim_push_deliveries.p_limit integer | definition_md5 | Exact hosted/source definitions required |
| 52 | public.clear_offline_payment.p_receipt uuid, p_outcome text | acl, definition_md5 | Exact hosted/source definitions required |
| 53 | public.clear_offline_payment_unchecked.p_receipt uuid, p_outcome text | acl | Exact hosted/source definitions required |
| 54 | public.complete_push_delivery.p_id uuid, p_status text, p_provider_id text, p_error text, p_retry_after integer | definition_md5 | Exact hosted/source definitions required |
| 55 | public.complete_push_delivery_attempt.p_id uuid, p_attempt integer, p_status text, p_provider_id text, p_error text, p_retry_after integer | definition_md5 | Exact hosted/source definitions required |
| 56 | public.configure_scholarship_procedure.p_enabled boolean, p_reason text | acl, definition_md5 | Exact hosted/source definitions required |
| 57 | public.copy_fee_structure.p_target_session text | acl, definition_md5 | Exact hosted/source definitions required |
| 58 | public.copy_fee_structure_unchecked.p_target_session text | acl | Exact hosted/source definitions required |
| 59 | public.create_admission_application.p_payload jsonb | acl, definition_md5 | Exact hosted/source definitions required |
| 60 | public.decide_leave.p_id text, p_status text, p_remark text | acl | Exact hosted/source definitions required |
| 61 | public.delete_admission_draft.p_id uuid, p_expected_version integer | acl, definition_md5 | Exact hosted/source definitions required |
| 62 | public.delete_catalog_record.p_table text, p_id text, p_reason text | acl, definition_md5 | Exact hosted/source definitions required |
| 63 | public.delete_transport_staff.p_id text, p_reason text | acl, definition_md5 | Exact hosted/source definitions required |
| 64 | public.delete_transport_vehicle.p_id text, p_reason text | acl, definition_md5 | Exact hosted/source definitions required |
| 65 | public.detach_admission_document.p_document uuid | acl, definition_md5 | Exact hosted/source definitions required |
| 66 | public.enroll_student.p_id text, p_section text, p_payload jsonb, p_fee_amount bigint | acl | Exact hosted/source definitions required |
| 67 | public.erp_capabilities. | acl, definition_md5 | Exact hosted/source definitions required |
| 68 | public.expense_totals. | acl, definition_md5 | Exact hosted/source definitions required |
| 69 | public.fee_draft_preview.p_session text | acl, definition_md5 | Exact hosted/source definitions required |
| 70 | public.fee_draft_preview_unchecked.p_session text | acl | Exact hosted/source definitions required |
| 71 | public.fee_publication_status.p_session text | acl, definition_md5 | Exact hosted/source definitions required |
| 72 | public.fee_totals. | acl, definition_md5 | Exact hosted/source definitions required |
| 73 | public.finalize_admission.p_id uuid, p_fee_amount bigint, p_parent_ids uuid[], p_expected_version integer | acl, definition_md5 | Exact hosted/source definitions required |
| 74 | public.find_admission_duplicates.p_name text, p_dob text, p_phone text | acl, definition_md5 | Exact hosted/source definitions required |
| 75 | public.link_parent_student.p_parent uuid, p_student text | acl, definition_md5 | Exact hosted/source definitions required |
| 76 | public.list_fee_drafts.p_session text | acl, definition_md5 | Exact hosted/source definitions required |
| 77 | public.list_fee_drafts_unchecked.p_session text | acl | Exact hosted/source definitions required |
| 78 | public.lookup_fee_refund.p_refund_id uuid, p_actor_id uuid, p_aal text | definition_md5 | Exact hosted/source definitions required |
| 79 | public.payment_reconciliation_report.p_limit integer | acl, definition_md5 | Exact hosted/source definitions required |
| 80 | public.principal_recovery_actor_allowed.p_actor uuid, p_aal text, p_verified text | definition_md5 | Exact hosted/source definitions required |
| 81 | public.principal_recovery_is_authority.p_user uuid | definition_md5 | Exact hosted/source definitions required |
| 82 | public.principal_recovery_manage.p_actor uuid, p_aal text, p_action text, p_target uuid, p_case uuid, p_evidence text, p_lease uuid | definition_md5 | Exact hosted/source definitions required |
| 83 | public.provision_school.p_school_id text, p_school_name text, p_session_id text, p_session_name text, p_principal_id uuid, p_principal_name text, p_principal_email text | definition_md5 | Exact hosted/source definitions required |
| 84 | public.publish_fee_structure.p_session text | acl, definition_md5 | Exact hosted/source definitions required |
| 85 | public.publish_fee_structure_unchecked.p_session text | acl | Exact hosted/source definitions required |
| 86 | public.publish_result_batch.p_scope text, p_expected_scope_version integer, p_expected_marks jsonb | acl, definition_md5 | Exact hosted/source definitions required |
| 87 | public.receipt_totals. | acl, definition_md5 | Exact hosted/source definitions required |
| 88 | public.record_fee_refund.p_refund_id uuid, p_provider_id text, p_payment_id text, p_amount bigint, p_currency text, p_status text | definition_md5 | Exact hosted/source definitions required |
| 89 | public.record_offline_payment.p_fee_id text, p_amount bigint, p_method text, p_cheque jsonb, p_note text, p_client_id uuid | acl, definition_md5 | Exact hosted/source definitions required |
| 90 | public.record_offline_payment_unchecked.p_fee_id text, p_amount bigint, p_method text, p_cheque jsonb, p_note text, p_client_id uuid | acl | Exact hosted/source definitions required |
| 91 | public.record_razorpay_failure.p_reference uuid, p_payment_id text, p_amount bigint, p_currency text, p_status text, p_captured boolean | definition_md5 | Exact hosted/source definitions required |
| 92 | public.register_push_device.p_device_id text, p_platform text, p_app text, p_token text, p_label text | acl, definition_md5 | Exact hosted/source definitions required |
| 93 | public.release_login_id.p_user uuid | acl, definition_md5 | Exact hosted/source definitions required |
| 94 | public.rename_class.p_class text, p_grade text, p_reason text | acl, definition_md5 | Exact hosted/source definitions required |
| 95 | public.rename_section.p_section text, p_division text, p_reason text | acl, definition_md5 | Exact hosted/source definitions required |
| 96 | public.request_fee_refund.p_receipt_id uuid, p_amount bigint, p_reason text, p_request_id uuid | acl, definition_md5 | Exact hosted/source definitions required |
| 97 | public.request_leave.p_id text, p_type text, p_start date, p_end date, p_reason text | acl | Exact hosted/source definitions required |
| 98 | public.request_scholarship.p_request uuid, p_fee text, p_name text, p_amount bigint, p_reason text | acl, definition_md5 | Exact hosted/source definitions required |
| 99 | public.reserve_account_request.p_actor_id uuid | definition_md5 | Exact hosted/source definitions required |
| 100 | public.reserve_assistant_request. | acl | Exact hosted/source definitions required |
| 101 | public.reserve_backend_request.p_actor_id uuid, p_operation text | definition_md5 | Exact hosted/source definitions required |
| 102 | public.reserve_razorpay_order.p_fee_id text, p_actor_id uuid, p_key_id text | definition_md5 | Exact hosted/source definitions required |
| 103 | public.reserve_razorpay_order_authorized.p_fee_id text, p_actor_id uuid, p_key_id text, p_aal text | definition_md5 | Exact hosted/source definitions required |
| 104 | public.resolve_login_id.p_school_code text, p_login_id text, p_client_key text | definition_md5 | Exact hosted/source definitions required |
| 105 | public.review_admission_application.p_id uuid, p_status text, p_remark text, p_section_id text, p_expected_version integer | acl, definition_md5 | Exact hosted/source definitions required |
| 106 | public.review_fee_refund.p_refund_id uuid, p_approve boolean | acl, definition_md5 | Exact hosted/source definitions required |
| 107 | public.review_leave.p_leave text, p_status text, p_remark text | acl, definition_md5 | Exact hosted/source definitions required |
| 108 | public.review_scholarship.p_request uuid, p_approve boolean, p_reason text | acl, definition_md5 | Exact hosted/source definitions required |
| 109 | public.review_submission.p_submission text, p_feedback text, p_expected_version integer | acl | Exact hosted/source definitions required |
| 110 | public.revoke_fee_publication.p_session text | acl, definition_md5 | Exact hosted/source definitions required |
| 111 | public.revoke_push_device.p_token text, p_reason text | definition_md5 | Exact hosted/source definitions required |
| 112 | public.save_catalog_record.p_table text, p_id text, p_payload jsonb, p_reason text | acl, definition_md5 | Exact hosted/source definitions required |
| 113 | public.save_draft_mark.p_student text, p_term text, p_subject text, p_obtained integer, p_maximum integer | acl | Exact hosted/source definitions required |
| 114 | public.save_draft_mark.p_student text, p_term text, p_subject text, p_obtained integer, p_maximum integer, p_expected_version integer | acl | Exact hosted/source definitions required |
| 115 | public.save_expense.p_id text, p_payload jsonb, p_reason text | acl, definition_md5 | Exact hosted/source definitions required |
| 116 | public.save_faculty_profile.p_id text, p_patch jsonb, p_reason text | acl, definition_md5 | Exact hosted/source definitions required |
| 117 | public.save_roll_call.p_section text, p_date date, p_slot text, p_entries jsonb | acl | Exact hosted/source definitions required |
| 118 | public.save_school_policy.p_policy jsonb | acl, definition_md5 | Exact hosted/source definitions required |
| 119 | public.save_transport_staff.p_id text, p_payload jsonb, p_reason text | acl, definition_md5 | Exact hosted/source definitions required |
| 120 | public.save_transport_vehicle.p_id text, p_payload jsonb, p_reason text | acl, definition_md5 | Exact hosted/source definitions required |
| 121 | public.set_account_access.p_actor_id uuid, p_user_id uuid, p_active boolean, p_aal text | definition_md5 | Exact hosted/source definitions required |
| 122 | public.set_assistant_language.p_language text | acl | Exact hosted/source definitions required |
| 123 | public.set_result_publication.p_student text, p_term text, p_published boolean | acl, definition_md5 | Exact hosted/source definitions required |
| 124 | public.set_route_crew.p_route text, p_vehicle text, p_driver text, p_attendant text, p_reason text | acl, definition_md5 | Exact hosted/source definitions required |
| 125 | public.set_school_login_code.p_code text | acl, definition_md5 | Exact hosted/source definitions required |
| 126 | public.set_teacher_archived.p_id text, p_archived boolean, p_reason text | acl, definition_md5 | Exact hosted/source definitions required |
| 127 | public.set_teacher_sections.p_id text, p_sections text[], p_reason text | acl, definition_md5 | Exact hosted/source definitions required |
| 128 | public.settle_razorpay_payment.p_reference uuid, p_payment_id text, p_amount bigint, p_currency text, p_status text, p_captured boolean | definition_md5 | Exact hosted/source definitions required |
| 129 | public.submit_admission_application.p_id uuid, p_expected_version integer | acl, definition_md5 | Exact hosted/source definitions required |
| 130 | public.submit_assignment.p_assignment text, p_attachment text, p_note text, p_expected_version integer | acl | Exact hosted/source definitions required |
| 131 | public.submit_mark_review.p_student text, p_term text, p_subject text, p_expected_version integer | acl, definition_md5 | Exact hosted/source definitions required |
| 132 | public.unlink_parent_student.p_link text | acl, definition_md5 | Exact hosted/source definitions required |
| 133 | public.unregister_push_device.p_device_id text | acl, definition_md5 | Exact hosted/source definitions required |
| 134 | public.update_admission_application.p_id uuid, p_payload jsonb, p_expected_version integer | acl, definition_md5 | Exact hosted/source definitions required |
| 135 | public.void_expense.p_id text, p_reason text | acl, definition_md5 | Exact hosted/source definitions required |
| 136 | public.write_assignment.p_id text, p_section text, p_payload jsonb, p_due_date date, p_publish boolean, p_expected_version integer | acl | Exact hosted/source definitions required |
| 137 | public.write_notice.p_id text, p_payload jsonb, p_audience text, p_section text, p_expected_version integer | acl | Exact hosted/source definitions required |
