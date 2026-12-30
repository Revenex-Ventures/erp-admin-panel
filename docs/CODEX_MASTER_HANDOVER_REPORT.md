# CODEX MASTER HANDOVER REPORT — Revenex Android + ERP

Prepared: 30 December 2026
Handover branch (both repositories): `codex/end-to-end-recovery`
Pre-Helium baseline commits (verified in Git history):
- Android (`D:\VS Code\REVENEX-Android-App`): `a265f80` (`Verify refunded fee state through Android adapter`, 2026-12-30 00:00:46 +0530)
- ERP (`D:\VS Code\erp-admin-panel`): `b0200d2` (`Record local secret and sensitive-data history review`, 2026-12-30)
Approved Android UI baseline: `7b6b795` (*Clip decorative card circles cleanly in dark theme*, Isha Singh, 2026-12-22) — confirmed ancestor of Android `HEAD`; `origin/design/prelogin` has zero commits ahead of `7b6b795`.
Physical test device: Xiaomi/Redmi `22111317I` (`sunstone_in`), serial `f34bbd1222`.
Existing installed production-line package: `com.revenex.erp` (`versionCode=6, versionName=1.1.4`) — **preserved untouched**.

> **Safety status:** Nothing was pushed to GitHub, nothing was merged into `main`, no production Supabase migration or Edge Function was deployed, and no Razorpay Live Mode transaction was performed.

---

## SECTION A — EXECUTIVE SUMMARY

- **Original project condition (at baselines `a265f80` / `b0200d2`):** Complete integration candidate on `codex/end-to-end-recovery` with 62 migrations (24 Android + 38 ERP), 8 Edge Functions, passing historical backend regression suite (36/36), Razorpay Test Mode web checkout + refund evidence, and JVM adapter acceptance. Gaps remained around live cross-app checks, `revenex-ai` local Edge Runtime bundling, missing Deno runtime, physical-device acceptance, hosted-only QR/card schema drift, and consolidated handoff documentation.
- **Current project condition:**
  - `revenex-ai` HTTP 500 `WORKER_ERROR` **fixed** (`prompt.mjs` bundled into `index.ts` + drift test).
  - Live cross-app sync (`127.0.0.1:54321`) verified **37/37 PASS, 0 FAIL**.
  - Deno `2.9.10` installed via `winget`; `assistant-entrypoint.test.mjs` **PASS (1/1, 58ms)**.
  - All ERP (`oxlint` 0 errors, `tsc -b && vite build`, Vitest 98/98, Edge 106/106) and Android (Node Edge 77/77, PGlite 39/39, Python 7/7, hygiene/APK boundary) suites **PASS**.
  - Physical device acceptance executed on `f34bbd1222` (`com.revenex.erp.acceptance`): **13/15 PASS** initially with **0 crashes / 0 ANRs**, live Teacher attendance write verified in PostgreSQL (`4369a901-a31e-4b1c-a552-799cb65ec5f0`), live `Check payment status` receipt verified (`pay_UHxPCbaZ1wmHvC`).
  - Real physical-device defect discovered & fixed in source: `StudentFinance.kt:240` filtered out `REFUNDED` transactions from `Payment history` (`c94535d`). Rebuilt & retested status recorded in Section H.
  - Non-destructive `scripts/prepare-physical-device.ps1` created and hardened (PS5.1 encoding, stderr handling, `-Variant acceptance` support).
- **What remains incomplete:** Canonical forward migration (`202612300047_*`) for hosted-only `student_id_cards`/QR/`report_card_summary` with AAL2 and `deactivated_at` guards; operator review of 53 normalized function definition fingerprint diffs and pending migrations 45/46; native Razorpay `Pay ₹1` checkout write test on disposable fee record; external SMTP/FCM/HTTPS webhook verification; GitHub repository visibility decision (`private: false`).
- **Release readiness:** **NOT READY for production deployment** (local acceptance candidate only).

---

## SECTION B — COMPLETE GIT HISTORY (SINCE BASELINES)

### Android (`D:\VS Code\REVENEX-Android-App`, branch `codex/end-to-end-recovery`)
Baseline: `a265f80`

| Hash | Date | Author | Message |
| --- | --- | --- | --- |
| `e437699` | 2026-12-30 00:49:17 +0530 | Prashil Dalvi | `docs: record overnight verification results (30 Dec 2026)` |
| `00183c1` | 2026-12-30 16:22:06 +0530 | Prashil Dalvi | `fix(revenex-ai): bundle server prompt module to avoid runtime fs read` |
| `288324a` | 2026-12-30 16:22:11 +0530 | Prashil Dalvi | `chore(device): add safe physical device prep script and update README` |
| `86f6c7b` | 2026-12-30 18:25:17 +0530 | Prashil Dalvi | `fix(device): handle PS5.1 encoding and adb install errors cleanly` |
| `c94535d` | 2026-12-30 18:34:47 +0530 | Prashil Dalvi | `fix(fees): show REFUNDED transactions in student invoice payment history` |

Diff summary (`a265f80..c94535d`): **6 files changed, 180 insertions(+), 3 deletions(-)** (plus final `-Variant acceptance` edit to `scripts/prepare-physical-device.ps1` committed in this session).

### ERP (`D:\VS Code\erp-admin-panel`, branch `codex/end-to-end-recovery`)
Baseline: `b0200d2`

| Hash | Date | Author | Message |
| --- | --- | --- | --- |
| `e4dcae1` | 2026-12-30 00:49:18 +0530 | Prashil Dalvi | `docs: add overnight verification status, matrix, checklists, and morning handoff` |
| `bd757bc` | 2026-12-30 16:22:15 +0530 | Prashil Dalvi | `docs: record revenex-ai fix, 37/37 live sync pass, and device prep script` |
| `dad3c8a` | 2026-12-30 18:25:19 +0530 | Prashil Dalvi | `docs: record Deno 2.9.10 entrypoint pass and USB device install status` |
| `a804730` | 2026-12-30 18:34:48 +0530 | Prashil Dalvi | `docs: add physical device end-to-end acceptance report (f34bbd1222)` |

Diff summary (`b0200d2..a804730`): **8 files changed, 322 insertions(+)** (plus this master handover report).

No dependencies were added, upgraded, or removed in either `package.json` or `libs.versions.toml`.
Preserved worktrees: `D:\VS Code\REVENEX-Backend-Integration` (`891e326`), `D:\VS Code\REVENEX-UI-Preview` (`6600859`). Preserved stash: `stash@{0}` (`codex/report-card-backend`).

---

## SECTION C — FILE-BY-FILE CHANGE LOG

### Android
| File | Previous Behavior | New Behavior | Reason / Evidence |
| --- | --- | --- | --- |
| `supabase/functions/revenex-ai/prompt.mjs` | Did not exist | Generated module exporting `ASSISTANT_PROMPT` matching `prompt.md` | Avoid runtime `Deno.readTextFile` failure in compiled Edge workers |
| `supabase/functions/revenex-ai/index.ts` | Read `./prompt.md` from disk at load | Imports `ASSISTANT_PROMPT` from `./prompt.mjs` | Fixed live HTTP 500 `WORKER_ERROR` → 401/503/400; Deno 1/1 PASS |
| `supabase/tests/assistant-edge.test.mjs` | 18 tests | 19 tests (added `prompt.mjs` === `prompt.md` sync guard) | Prevents prompt drift; 19/19 PASS |
| `scripts/prepare-physical-device.ps1` | Did not exist | Non-destructive ADB check, APK boundary check, backend health check, `adb reverse tcp:54321`, `-r` install, clean error codes, `-Variant debug\|review\|acceptance` | Hardened for PS5.1 encoding and native `adb` stderr; verified on `f34bbd1222` |
| `app/src/main/java/com/example/ui/screens/students/portal/StudentFinance.kt` | Line 240 filtered `Payment history` to `SUCCESS` / `CAPTURED` only | Also includes `REFUNDED` status (`|| it.status.equals("REFUNDED", true)`) | Pure 1-line data-filter fix for PD-07; zero visual/layout/theme changes |
| `README.md` | 29 Dec status | Added 30 Dec verification summary | Keeps root README current |

### ERP
| File | Change |
| --- | --- |
| `README.md` | Added top-level links & status summary |
| `REVENEX_END_TO_END_VERIFICATION.md` | Added 30 Dec overnight, afternoon, and evening addenda |
| `docs/BACKEND_IMPLEMENTATION_STATUS.md` | Consolidated test layers, Edge Function inventory, resolved/open defects |
| `docs/ANDROID_ERP_INTEGRATION_MATRIX.md` | Cross-app RPC/table contract matrix |
| `docs/SUPABASE_DEPLOYMENT_CHECKLIST.md` | Pre-deployment catalog checklist, migrations 45/46, Edge env var names |
| `docs/PHYSICAL_DEVICE_TEST_CHECKLIST.md` | 18-item device checklist + `prepare-physical-device.ps1` usage |
| `docs/PHYSICAL_DEVICE_END_TO_END_REPORT.md` | Full physical-device execution log on `f34bbd1222` |
| `docs/MORNING_HANDOFF.md` | Concise morning summary |
| `docs/CODEX_MASTER_HANDOVER_REPORT.md` | This consolidated master report |

---

## SECTION D — BACKEND ARCHITECTURE

- **Android:** Jetpack Compose UI → `ErpDataRepository` → `SupabaseDataSource` → Supabase GoTrue / PostgREST / RPC / Storage / Realtime / Edge Functions. Auth sessions are **in-memory only** (cold start returns to Welcome screen by design).
- **ERP:** React 19 + TypeScript → `src/api.ts` → `@supabase/supabase-js` v2 → same single Supabase project.
- **Shared RPCs:** `save_roll_call` (versioned, optimistic lock `23514`), `write_notice`, `decide_leave`, `request_leave`, `enroll_student`, `child_transport`.
- **Storage:** Private bucket `erp-documents` (anonymous requests rejected with HTTP 400); format-only inspection via `inspect-document`.
- **Realtime:** `supabase_realtime` publication active with **23 tables** verified live.
- **Edge Functions (8 total):**
  - ERP: `admin-accounts` (503 fail-closed when `ADMIN_ACCOUNTS_ENABLED !== 'true'`), `auth-email` (hook-signed), `login-id` (401 unauth), `payment-refunds` (401 unauth), `push-dispatch` (503 fail-closed when `PUSH_DISPATCH_ENABLED !== 'true'` or Firebase account missing).
  - Android: `inspect-document` (401 unauth), `razorpay-payments` (401 unauth), `revenex-ai` (401 unauth, 503 auth disabled, 400 forged role).

---

## SECTION E — DATABASE AND MIGRATION HISTORY

- **Total source migrations:** 62 files
  - Android base (frozen, `202610*`): 24 files (`202610200001_schema_rls.sql` – `202610300024_document_inspection.sql`)
  - ERP additive (`202611*`–`202612*`): 38 files (`202611180009_admin_panel.sql` – `202612290046_linked_child_payment_order_reads.sql`)
- **Operator snapshot drift (`test-results/operator-schema-comparison-1798552198910.json`):**
  - **Matching:** 66 relations, 481 columns, 30 functions, 172 policies, 87 triggers, 301 constraints.
  - **Hosted-only (legacy showcase, missing from canonical source):** `public.student_id_cards` (policy `principal_recovery_scope`), trigger `public.students.allocate_profile_card`, and 6 RPC pairs (`get_student_card`, `issue_student_card`, `lookup_student_card`, `report_card_summary`, `revoke_student_card`, `scan_student_card` + `*_showcase_unchecked`).
  - **Source-only (not yet applied on hosted):**
    - `202612150045_school_onboarding.sql` (`public.school_onboarding_requests`, policy `school_onboarding_read_own`, 3 RPCs). Keep onboarding UI feature gate OFF until operator acceptance.
    - `202612290046_linked_child_payment_order_reads.sql` (expands read-only `razorpay_orders` visibility to Student and linked Parent; verified live for Student=1 row, Parent=1 row, Teacher=0 rows).
  - **Function fingerprint diffs:** 137 raw in PG19 vs PG17.11; 115 raw in PG17.12; **53 after line-ending normalization** — require definition-level operator review prior to any hosted replacement.
- **Deployment safety rule:** Never replay the full 62-migration chain on the existing hosted project. Apply only reviewed targeted forward migrations with verified backups and forward rollback scripts.

---

## SECTION F — RAZORPAY COMPLETE REPORT

- **Mode:** TEST Mode only (`RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` / `RAZORPAY_WEBHOOK_SECRET`). Live keys rejected by `razorpay-payments` and `payment-refunds`.
- **Previously verified (29 Dec, `revenex-acceptance-local`):**
  - Real Test Mode order & Standard Checkout demo bank Success (`pay_UHxPCbaZ1wmHvC`, `+500000` paise, receipt `RZP-TEST-830e883b-3a04-4a52-8a40-16c4c8af57d8`).
  - Locally signed webhook replay idempotency (bad signature HTTP 400; 2 replays left 1 receipt/credit).
  - Real Test Mode partial refund (`rfnd_UHxb7saHzScygd`, `-100` paise, Principal requested, self-approval denied, Admin TOTP approved, ledger `500000 → 499900`).
- **Verified live on 30 Dec:**
  - Ledger consistency across Accountant, Student, Parent, Admin: `total=500000, paid=499900, pending=100, txSum=499900, status=PARTIAL`.
  - Accountant mutation denied (0 rows updated).
  - Migration 46 `razorpay_orders` read: Student=1, Parent=1, Teacher=0.
  - Physical phone `Check payment status` → live `razorpay-payments` Edge Function returned `₹5,000 Paid · Server confirmed`, `RZP-TEST-830e883b-3a04-4a52-8a40-16c4c8af57d8`, `pay_UHxPCbaZ1wmHvC`.
- **Defect fixed in source (`c94535d`):** `StudentFinance.kt:240` filtered out `REFUNDED` rows from `Payment history`.
- **Remaining external requirements:** Genuine provider-originated HTTPS webhook delivery (localhost cannot receive real webhooks); native Razorpay checkout on a disposable fee record on device; Live Mode activation approval.

---

## SECTION G — LEGACY BACKEND RECOVERY

| Historical Commit(s) | Status | Assessment |
| --- | --- | --- |
| `891e326` | Excluded from blind merge; selectively audited | Contains `202611010013_printed_student_cards.sql` & `202611010014_card_lookup.sql` which **predate** ERP `deactivated_at` (17/18) and `erp_private.aal2()` (27/38) guards. Must be reconciled as a forward ERP migration (`202612300047_*`) after hosted definition comparison. |
| `f834e19`, `7001e5d` | Pending canonical contract | Legacy `report_card_summary` RPC & wrapper exist hosted-only; approved Android derives report cards from authorized marks/results/attendance. |
| `78f7eef` | Pending canonical contract | Legacy monthly attendance RPC & AI tool absent from current source. |
| `e374c71` | Superseded / Pending | Cash collection superseded by ERP counter billing (`record_offline_payment`/`clear_offline_payment`); scheduled fee reminder RPC/job absent from hosted inventory. |
| `a4ed057` | Already integrated | PDF render/close hardening already present in `ReportCardScreen.kt`. |
| `1595ee5` | Pending | Expiring QR attendance passes absent from approved clients & hosted inventory; old write path predates versioned register RPC. |
| `57302ce`, `4abfdc8`, `83e3788` | Hosted-only gap | Printed card & lookup exist on hosted; definitions missing from canonical source. |
| `stash@{0}` | Preserved, not applied | Date fix covered by India-time helper; direct attendance upsert superseded by `save_roll_call`. |

---

## SECTION H — PHYSICAL DEVICE ACCEPTANCE

See detailed table in `docs/PHYSICAL_DEVICE_END_TO_END_REPORT.md` (device `f34bbd1222`, `22111317I`, package `com.revenex.erp.acceptance`).
- **Session 1 (prior to rebuild):** 15 workflows executed — **13 PASS**, **1 FAIL** (PD-07: `Payment history` hiding `REFUNDED` row), **1 BLOCKED** (PD-03: `app-review-androidTest.apk` MIUI install cancel). **0 crashes, 0 ANRs, 0 FATALs**.
- **Session 2 (rebuilt `com.revenex.erp.acceptance` with `c94535d`, `30,235,637` bytes):**
  - **PD-07 Retest — PASS:** `Payment history` now displays **both** `₹-1 · 2026-12-29 · REFUNDED · Receipt RZP-REFUND-0a474ef4-5df9-4338-9445-747ab83a6457 · Razorpay Test Refund` AND `₹5,000 · 2026-12-29 · SUCCESS · Receipt RZP-TEST-830e883b-3a04-4a52-8a40-16c4c8af57d8 · Razorpay Test`, alongside `Invoice total ₹5,000 | Paid ₹4,999 | Balance ₹1` (`.local/phone_11_pd07_refund_retest.png`).
  - **PD-21 Parent Role — PASS:** Signed in as `parent@revenex.test`; rendered `100% ATTENDANCE`, `₹1.00 Outstanding balance`, and the **live `Attendance updated (2026-12-30T13:03:20.471168+00:00)` notification** triggered by our physical Teacher roll call write (`.local/phone_12_parent_home.png`).
  - **PD-22 Principal MFA Gate — PASS:** Signed in as `principal@revenex.test`; properly enforced `Verify your authenticator` TOTP prompt before opening school data (`.local/phone_13_principal_mfa.png`).
  - **0 crashes, 0 ANRs, 0 FATALs** across both sessions.
  - Updated physical total: **18 workflows executed — 17 PASS, 0 FAIL, 1 BLOCKED** (`app-review-androidTest.apk` MIUI install cancel).

---

## SECTION I — BUGS AND FIXES

| Issue | Root Cause | Fix | Status |
| --- | --- | --- | --- |
| `revenex-ai` HTTP 500 `WORKER_ERROR` | `index.ts` read `./prompt.md` at runtime; missing in compiled worker dir | Generated `prompt.mjs`, imported in `index.ts`, added sync regression test (`00183c1`) | **FIXED & LIVE VERIFIED** (401/503/400) |
| Student Invoice `Payment history` hid `-₹1 REFUNDED` row | `StudentFinance.kt:240` only kept `SUCCESS`/`CAPTURED` | Added `\|\| it.status.equals("REFUNDED", true)` (`c94535d`) | **FIXED & PHYSICALLY RETESTED (PASS)** |
| `prepare-physical-device.ps1` PS5.1 parse error & stderr | UTF-8 em-dash parsed as quote; `$ErrorActionPreference='Stop'` aborted on native stderr | Replaced with ASCII `-`, wrapped `adb install` with `Continue`, added `-Variant acceptance` (`86f6c7b` + current edit) | **FIXED & VERIFIED** |
| Vitest fork pool timeout / PGlite Wasm OOM | Host contention with WSL Docker | Use `npx vitest run --pool=threads --maxWorkers=1` and `node --test --test-concurrency=1` | Documented workaround |
| Headless emulator cold boot timeout | `MessPass_Android` with `-gpu swiftshader_indirect` + WSL Docker | Stopped cleanly; tested on physical phone `f34bbd1222` instead | Documented |

---

## SECTION J — UI PRESERVATION

- `git merge-base --is-ancestor 7b6b795 HEAD` → **true** (Isha's 22 Dec 2026 commit is preserved).
- `origin/design/prelogin` has **0 commits** ahead of `7b6b795`.
- **Single frontend-file change in this entire handover:** `StudentFinance.kt:240` (`c94535d`) — **1-line data filter** adding `REFUNDED` to `Payment history`. Zero changes to layouts, colors, typography, spacing, animations, or navigation.
- **Minor UX observations logged (NOT changed):** Inbox raw ISO timestamps; `"1 CLASSES"` singular/plural on Teacher dashboard; `Check payment status` dialog shows original captured amount without noting partial refund.
- **ERP UI:** **Zero** frontend files modified.

---

## SECTION K — TEST RESULTS

| Suite | Result | Notes |
| --- | --- | --- |
| Live cross-app sync (`127.0.0.1:54321`) | **37/37 PASS** | All 6 roles, RLS, ledger, Migration 46, attendance sync/locking, Storage, Realtime (23 tables), all 7 Edge boundaries |
| ERP `oxlint` | **PASS** | 0 errors, 16 warnings (200 files) |
| ERP `tsc -b && vite build` | **PASS** | 140 modules |
| ERP Vitest (`--pool=threads --maxWorkers=1`) | **98/98 PASS** | 19/19 files |
| ERP Edge Functions (`node --test`) | **106/106 PASS** | All 8 test files |
| Android Edge Functions (`node --test`) | **77/77 PASS** | Includes new `prompt.mjs` sync guard |
| Android `assistant-entrypoint.test.mjs` (Deno 2.9.10) | **1/1 PASS** | 58ms |
| Android PGlite SQL (`--test-concurrency=1`) | **39/39 PASS** | Plus `rls.test.mjs` & `razorpay-edge.test.mjs` (25/25) |
| Android Python Supabase tests | **7/7 PASS** | |
| Android hygiene (`check_secrets`, `check_docs`, `check_apk_boundary`) | **PASS** | 36 docs, 157 links |
| Android debug unit XML (`a265f80`) | **228 tests** | 0 fail, 0 errors, 1 skipped (`HostedShowcaseAcceptanceTest`) |
| Physical device (`f34bbd1222`) | **17/18 PASS** | 0 FAIL, 1 BLOCKED (`androidTest` MIUI install cancel); 0 crashes/ANRs |
| External SMTP / FCM / Razorpay Live / HTTPS webhooks | **NOT TESTED** | Pending external credentials & approvals |

---

## SECTION L — SECURITY AND REPOSITORY HYGIENE

- `scripts/check_secrets.py` & `scripts/check_apk_boundary.py`: **PASS**.
- No passwords, access tokens, service-role keys, or Razorpay secrets in any commit, log, or doc.
- Git credentials and `.local/revenex-acceptance-accounts.json` / `.local/revenex-acceptance-local.env` stay strictly ignored outside Git.
- **Public repo notice:** Both GitHub origins report `private: false`. Confirm repository visibility before pushing any branch.
- **Fixture hygiene:** Synthetic fixtures (`SampleData.kt`, `mock/fixtures.json`, `e2e/auth.spec.ts`) still contain realistic-looking contact strings that should be reviewed with the data owner before public release.

---

## SECTION M — PRIORITIZED REMAINING WORK FOR CODEX

1. **P0 — Hosted-only QR/card schema reconciliation:** Capture fresh read-only definitions for `student_id_cards`, `allocate_profile_card`, and the 6 RPC pairs; author a forward ERP migration (`202612300047_*`) with `deactivated_at` + `erp_private.aal2()` guards; test on isolated Supabase.
2. **P1 — Review 53 normalized function fingerprint diffs:** Compare exact definitions against the hosted project before applying any replacement migrations.
3. **P1 — Review pending migrations 45 & 46:** Apply independently after operator approval (`46` fixes linked-child `razorpay_orders` reads; `45` adds `school_onboarding_requests`).
4. **P1 — Physical native Razorpay Test checkout:** Create a disposable fee record and run `Pay ₹1` / cancel / fail / retry on `f34bbd1222`.
5. **P2 — External providers:** Verify real SMTP email delivery, FCM device push delivery, and provider-originated HTTPS Razorpay Test Mode webhooks.
6. **P2 — GitHub publication decision:** Confirm whether origins should be private before pushing `codex/end-to-end-recovery`.
7. **P3 — Minor UX polish (with Isha's approval):** Format Inbox ISO timestamps, singularize `"1 CLASS"`, annotate partial refunds in `Check payment status` dialog.

---

## SECTION N — RELEASE READINESS

| Area | Status | Notes |
| --- | --- | --- |
| Android application | **PASS (local acceptance)** | `c94535d` rebuilt & verified on `f34bbd1222` (17/18 PASS, PD-07 retested PASS, 0 crashes/ANRs); QR & native checkout write test pending |
| ERP Admin Panel | **PASS** (local) | Lint, build, Vitest 98/98, Edge 106/106, live local Auth verified |
| Database / Migrations | **BLOCKED** | 53 function fingerprint diffs + hosted-only QR table + migrations 45/46 pending review |
| Supabase Edge Functions | **PASS** (local) | All 8 unit-tested; `revenex-ai` fixed + Deno verified; 503 gates intentional |
| Razorpay | **BLOCKED** (prod) / **PASS** (local Test) | Provider HTTPS webhooks & native device checkout pending |
| Notifications | **NOT TESTED** (external) | Local outbox & Mailpit verified; real SMTP/FCM pending |
| GitHub push | **BLOCKED** | Origins report `private: false` |
| Physical-device acceptance | **PASS (core roles)** | **17/18 PASS**, 0 FAIL, 1 MIUI `androidTest` cancel; Student, Teacher, Parent & Principal MFA live-verified; 0 crashes/ANRs |
| Production deployment | **NOT READY** | Blocked by items above |
