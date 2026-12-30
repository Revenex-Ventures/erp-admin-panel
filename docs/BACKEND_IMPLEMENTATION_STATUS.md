# Backend Implementation Status — Revenex ERP + Android

Last updated: 30 December 2026 (overnight recovery verification)
Android HEAD: `a265f80` (`codex/end-to-end-recovery`)
ERP HEAD: `b0200d2` (`codex/end-to-end-recovery`)
Approved UI Baseline: `7b6b795` (Isha Singh, 22 Dec 2026) — preserved intact; no visual redesigns performed.

## Summary of Test Layers

| Component | Layer | Result | Evidence / Notes |
| --- | --- | --- | --- |
| ERP `oxlint` | Static analysis | PASS | 0 errors, 16 warnings (200 files, 116 rules) |
| ERP `tsc -b && vite build` | Type-check + build | PASS | Built in 3.86s, 140 modules |
| ERP Vitest (`--pool=threads --maxWorkers=1`) | Unit / Component | PASS | 19/19 files, 98/98 tests (63.49s) |
| ERP Edge Functions (`node --test`) | Unit | PASS | 106/106 tests (`admin-accounts`, `auth-email`, `login-id`, `payment-refunds`, `push-dispatch`, `_shared/cors`, `_shared/http`) |
| Android Edge Functions (`node --test` + Deno) | Unit / Entrypoint | PASS | 77/77 Node tests (`assistant-edge` 19/19 incl. `prompt.mjs` sync guard, `cors`, `document-inspection`, `razorpay-edge`, `request-body-security`, `upstream-security`) + **`assistant-entrypoint.test.mjs` PASS (1/1, Deno 2.9.10, 58ms)**. |
| Android Supabase PGlite SQL | Local DB | PASS | `rls.test.mjs` + `razorpay-edge.test.mjs` (25/25) + sequential `--test-concurrency=1`: 39/39 (`attendance-reporting`, `backend-remediation`, `result-batch`, `security-controls`, `release-preflight`) |
| Android Python Supabase tests | Unit | PASS | 7/7 (`test_release_preparation.py`, `test_verify_hosted.py`) |
| Android repo hygiene & APK boundary | Security / Docs | PASS | `check_secrets.py`, `check_docs.py` (36 docs, 157 links), `check_apk_boundary.py` (`app-debug.apk`) |
| Android debug unit test XML | Unit (prior build at `a265f80`) | PASS | 61 suites, 228 tests, 0 failures, 0 errors, 1 skipped (`HostedShowcaseAcceptanceTest` — hosted fixture not requested) |
| Android emulator (`MessPass_Android`, API 34) | Emulator-tested | BLOCKED | WHPX usable, but headless cold boot with `swiftshader_indirect` alongside WSL Docker timed out before `sys.boot_completed=1` / `package` service. |
| Cross-app live sync (`revenex-acceptance-local`) | Locally integrated | PASS (37/37) | 6-role GoTrue Auth, token refresh, student roster, fee ledger consistency (`500000 = 499900 + 100`), Accountant mutation denial, Migration 46 `razorpay_orders` reads, notice/leave denials, `child_transport`, attendance Teacher↔Parent sync & stale-version guard, Storage anon denial, Realtime (23 tables), logout, and all 7 Edge unauth boundaries including **`revenex-ai` (HTTP 401 unauth, HTTP 503 auth unconfigured, HTTP 400 forged role)** all PASS. |
| Physical Android device | Physical-device verified | NOT TESTED | No USB device connected overnight. |
| External email / FCM push delivery | External provider verified | NOT TESTED | Mailpit verified locally; real SMTP/FCM delivery remains pending. |
| Razorpay Live Mode | Production | NOT TESTED | Intentionally excluded; Test Mode only. |

## Resolved & Confirmed Defects

1. **RESOLVED — `revenex-ai` Edge Runtime bundling (`WORKER_ERROR` HTTP 500 → HTTP 401/503/400):**
   - Root cause: `supabase/functions/revenex-ai/index.ts` read `./prompt.md` via `Deno.readTextFile`, which was missing inside the compiled `/var/tmp/sb-compile-edge-runtime/functions/revenex-ai/` worker directory.
   - Fix: Generated `supabase/functions/revenex-ai/prompt.mjs` (`export const ASSISTANT_PROMPT = ...;`) from `prompt.md` (keeping `prompt.md` intact as the readable source), updated `index.ts` to import `ASSISTANT_PROMPT`, and added a drift-prevention regression test in `supabase/tests/assistant-edge.test.mjs`.
   - Verified live against `revenex-acceptance-local`: unauth → HTTP 401, authenticated (AI disabled) → HTTP 503, forged `role` field → HTTP 400. Full live sync suite: **37/37 PASS**.
2. **CONFIRMED INTENTIONAL — `admin-accounts` & `push-dispatch` HTTP 503 in local runtime:**
   - `admin-accounts` fails closed with HTTP 503 when `ADMIN_ACCOUNTS_ENABLED !== 'true'`.
   - `push-dispatch` fails closed with HTTP 503 when `PUSH_DISPATCH_ENABLED !== 'true'` or Firebase service account (`FCM_SERVICE_ACCOUNT` / split secrets) is absent.
3. **Hosted-only vs source-only Supabase schema drift:**
   - Hosted-only (legacy showcase): `public.student_id_cards` (policy `principal_recovery_scope`), trigger `public.students.allocate_profile_card`, and 6 pairs of RPCs (`get_student_card`, `issue_student_card`, `lookup_student_card`, `report_card_summary`, `revoke_student_card`, `scan_student_card` + `*_showcase_unchecked`).
   - Source-only (local, not yet hosted): `public.school_onboarding_requests` + 3 RPCs (`202612150045_school_onboarding.sql`) and updated `razorpay_orders` linked-child read policy (`202612290046_linked_child_payment_order_reads.sql`).
3. **Historical Android commits not yet integrated into canonical source:**
   - `891e326`, `f834e19`, `7001e5d`, `78f7eef`, `e374c71`, `1595ee5`, `57302ce`, `4abfdc8`, `83e3788` (QR cards, expiring QR passes, monthly attendance AI tool, scheduled fee reminders, legacy report summary RPC).
   - `stash@{0}` was inspected and deliberately NOT applied wholesale (date helper and versioned attendance RPC already supersede it).
4. **Vitest / PGlite Windows concurrency note:**
   - Running Vitest with default fork workers under WSL Docker load times out. Use `npx vitest run --pool=threads --maxWorkers=1`.
   - Running Android PGlite tests in parallel triggers Wasm OOM. Use `node --test --test-concurrency=1`.

## Migrations Inventory

- **Android base migrations (frozen):** 24 files (`202610200001_schema_rls.sql` through `202610300024_document_inspection.sql`).
- **ERP additive migrations:** 38 files (`202611180009_admin_panel.sql` through `202612290046_linked_child_payment_order_reads.sql`).
- **Total source migrations:** 62 files (applied order: Android `202610*` → ERP `202611*` → ERP `202612*`).

## Edge Functions Inventory

| Function | Repo | Purpose | Local Unit Tests | Local Runtime Unauth Check |
| --- | --- | --- | --- | --- |
| `admin-accounts` | ERP | Staff/parent provisioning, reset, deactivate, MFA reset | PASS | HTTP 503 (disabled/unconfigured) |
| `auth-email` | ERP | Signed Auth email hook (invite/recovery) | PASS | Hook-signed only |
| `login-id` | ERP | School Code + Login ID resolver + password grant | PASS | HTTP 401 |
| `payment-refunds` | ERP | Test Mode refunds + webhook handling | PASS | HTTP 401 |
| `push-dispatch` | ERP | FCM push delivery outbox worker | PASS | HTTP 503 (disabled/unconfigured) |
| `inspect-document` | Android | Format-only upload validation (PDF/PNG/JPEG/DOCX) | PASS | HTTP 401 |
| `razorpay-payments` | Android | Order creation, callback verify, webhook settlement | PASS | HTTP 401 |
| `revenex-ai` | Android | Scoped AI assistant (server prompt + quota) | PASS (Node 19/19 + Deno 1/1) | **HTTP 401 unauth / 503 auth / 400 forged role** |
