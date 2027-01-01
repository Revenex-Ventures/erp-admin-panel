# Revenex backend, CRUD and sync recovery

**1 January 2027 IST.** Scope: ERP website, isolated Supabase, database compatibility, CRUD, cross-client synchronization and in-app notifications. Existing Helium evidence in `REVENEX_FINAL_RELEASE_CANDIDATE.md` remains the baseline; this report distinguishes new checks from prior results. No APK work, production write, Vercel deployment, Git push or merge occurred.

## New evidence and findings

1. **Live routing FAIL.** `https://erp-admin-panel-tawny.vercel.app/` returns HTTP 200; direct `/login` and `/exams` return HTTP 404. The public route probe found 1/28 direct routes at 200. Its deployed JavaScript lacks the local migration 47/49 UI markers, so the live deployment is older than the reviewed local bundle. Current local `vercel.json` has a SPA rewrite and its contract test passes 2/2 for 38 declared paths and four fallbacks. Local source cannot repair the current deployment until a Vercel preview and approved redeployment occur. No authenticated Vercel CLI project/session was present, so a Vercel-compatible preview could not be run here. Hosted Edge OPTIONS for `admin-accounts`, `payment-refunds` and `login-id` returned HTTP 204 with the production origin allowed; this does not establish authenticated API behavior.
2. **Local schema inventory PASS, hosted comparison BLOCKED.** `validation/revenex_sync_check.sql` is the supplied read-only inventory plus explicit migration 46 policy and migration 48 function fingerprints. It ran against `supabase_db_revenex-acceptance-local`: 16/16 listed relations, 15/15 RPC names, 4/4 triggers, and sampled policies were present; no listed object was missing, and all listed relations had RLS enabled. Local `payment_orders_read` contains both `context_ok` and `own_student`. Local `save_expense(text,jsonb,text)` contains `Asia/Kolkata` and no `current_date`; its body fingerprint is `b774ad44411280d55707a81bbdc0aa35`. The migration 46 `payment_orders_read` predicate fingerprint is `5b3adca83c99c41512006cc78687aa43`. Actual predicate and body comparison against hosted remains required: names and fingerprints from local alone do not prove hosted behavior.
3. **Migration history drift.** The isolated database migration ledger ends at version `202612290046`, although the queried objects from 47–49 are present. This indicates unrecorded local application or ledger drift; it is not evidence that hosted migrations 47–49 are applied. Do not blindly replay them. First compare definitions and dependency order on hosted, then rehearse only the necessary changes on a disposable staging copy.
4. **Local backup prepared.** A schema-only custom-format snapshot of the isolated database is stored at ignored `.local/revenex-local-schema-20270101.dump` (1,151,311 bytes). `pg_restore --list` read 1,837 lines. This is a local rehearsal artifact, not a hosted production backup. For a future hosted change: capture a timestamped operator backup, verify `pg_restore --list` and a restore into disposable staging, record applied versions and function/policy fingerprints, apply only reviewed migrations in order, rerun this SQL and role-specific behavior tests, and keep a separately reviewed inverse migration. Migration 46 rollback must restore the prior policy predicate; migration 48 rollback must restore the prior function body; 47/49 rollback must consider data and dependent clients. No production rollback command was run.
5. **Notification contract PASS locally.** `node validation/communication.test.mjs` passed notice targeting, leave request/decision, recipient-only read state, mark-all-read, cross-school restriction and audit checks against a disposable PostgreSQL harness. `school_onboarding.test.mjs` and `payment_receipt_parent.test.mjs` passed. The isolated database persisted a disposable Guardians notice `notice_mycdzsrk` and produced one corresponding notification per active intended recipient, including the linked Parent; the event key was `notice:notice_mycdzsrk:1`. A Principal browser wrote the notice and the Parent browser observed its title while already open. The test's immediate post-reload count was taken before async loading finished, so that assertion is invalid. A subsequent Parent login attempt returned `Failed to fetch`; direct WSL Kong/Auth health was HTTP 200 while the Windows localhost bridge was unavailable. Thus refresh persistence through the actual Parent UI and a confirmed Postgres Changes delivery event are **not verified**. Database persistence and producer targeting are verified for this one synthetic notice.
6. **Physical Android sync BLOCKED in this pass.** `adb devices -l` showed no device. No new Android↔ERP operation, unread-count check, or cross-school Android observation was claimed. Earlier physical acceptance evidence is unchanged.

The isolated Docker containers and database are intact. Fresh WSL shells now have Docker group access. Kong and Auth answered health checks from inside WSL, but Windows `127.0.0.1:54321` was intermittent. An alternate WSL TCP proxy answered the Auth health check on Windows port 54325; the ERP deliberately requires the exact 54321 endpoint for isolated demo authentication, so changing its configured port would invalidate this acceptance test. The temporary proxy was stopped. Resolve the localhost bridge before another browser acceptance cycle; avoid repeating login while it returns `Failed to fetch`.

## Module matrix — new interface acceptance in this pass

`P` = PASS, `F` = FAIL, `B` = BLOCKED, `T` = NOT TESTED, `—` = NOT APPLICABLE. A schema name check is not counted as CRUD or synchronization. Prior verified workflows remain documented in the release candidate report.

| Module | Create | Read | Update | Delete / archive | Android→ERP | ERP→Android | In-app notification | Realtime | DB persistence | New defect or blocker |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: | --- |
| Students, admissions | T | T | T | T | B | B | T | T | T | Phone unavailable; two-client run pending |
| Teachers, parents, accounts | T | T | T | T | B | B | T | T | T | Phone unavailable |
| Classes, sections | T | T | T | T | B | B | — | T | T | Two-client run pending |
| Attendance | T | T | T | T | B | B | T | T | T | Phone unavailable |
| Homework, submissions | T | T | T | T | B | B | T | T | T | Phone unavailable |
| Examination results | T | T | T | T | B | B | T | T | T | Phone unavailable |
| Leave | T | T | T | T | B | B | P* | T | T | Disposable DB contract passed; interface run pending |
| Notices | P | P | T | T | B | B | P* | T | P | Parent UI reload blocked by intermittent Windows bridge |
| Fees, invoices, receipts | T | T | T | T | B | B | T | T | T | Provider and phone gates remain |
| Expenses | T | T | T | T | B | B | — | T | T | Local IST function inspected; hosted body pending |
| Scholarships | T | T | T | T | B | B | — | T | T | Two-client run pending |
| Library, inventory | T | T | T | T | B | B | — | T | T | Local RPC/schema present; interface run pending |
| Transport | T | T | T | T | B | B | T | T | T | Phone unavailable |
| Timetable, calendar | T | T | T | T | B | B | T | T | T | Two-client run pending |
| PTA | T | T | T | T | — | — | T | T | T | ERP run pending |
| Documents | T | T | T | T | B | B | T | T | T | Phone unavailable |
| Settings | T | T | T | T | — | — | — | T | T | ERP run pending |
| Reports, exports | — | T | — | — | B | B | — | T | T | Hosted compatibility pending |
| School onboarding | T | T | T | — | B | B | T | T | T | Disposable DB contract passed; live interface run pending |

*`P*` covers the local notice/leave notification producer contract. It is not full Android delivery or unread-count acceptance. The Notice row's UI read was observed before reload; later reload remains unverified.

## Remaining exact actions

1. **Owner access:** Provide an authorized read-only hosted operator connection or run `validation/revenex_sync_check.sql` there and supply a secure local result file. Compare migration 46 **actual** policy expressions, role/grant combinations and linked-parent behavior privately; compare migration 48 **actual** function body and timezone boundary behavior. Inspect migration 45, 47 and 49 dependencies, grants, RLS and applied ledger before drafting any targeted staging migration.
2. **Vercel preview:** Provide the project link/authenticated CLI session. Preview the current branch without production promotion; direct-navigate and refresh every declared route, then verify signed-in auth, hosted API, CORS and static assets. Production remains at 404 until an approved deployment.
3. **Local browser bridge:** Stabilize Windows-to-WSL localhost forwarding or use a controlled loopback proxy. Retest Parent announcement and inbox after reload, unread/read persistence and subscription event attribution; then repeat two independently authenticated clients for each applicable module.
4. **Android:** Reconnect and authorize the physical phone. Run actual Android↔ERP acceptance, refresh recovery, correct recipient and school/session checks. No API-only or DB-only result substitutes for this gate.
5. **Notifications:** Inspect published `supabase_realtime` membership only for tables the clients subscribe to via Postgres Changes. Capture subscription status and event delivery for notice, homework, leave, attendance and result publication. Verify unread counts and idempotency in both interfaces.

**Readiness:** Website functional recovery **NO** (live 404); hosted parity **BLOCKED** (operator access); local notification producer contract **PASS** with incomplete interface delivery; full CRUD and Android↔ERP synchronization **NOT TESTED/BLOCKED** this pass. No production modification or deployment is authorized by this report.
