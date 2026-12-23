# Integration readiness register


## 14 December 2026 acceptance update

See [the integration acceptance report](INTEGRATION_ACCEPTANCE_2026-12-14.md). Latest verified statuses: database connectivity PASS; four Edge routes respond but deployed versions/secrets remain unverified; local email handler PASS but delivery BLOCKED; Razorpay mocked handler tests PASS but TEST provider E2E BLOCKED. Android push registration is evidenced as successful before logout: the synthetic Principal has a pending Android outbox row whose device reference was set NULL after logout deleted the registration. Active device count is zero now by logout lifecycle; FCM delivery/scheduler remain NOT TESTED. This update supersedes earlier provider-status rows below where they differ; it does not establish hosted delivery.

Date: 2026-12-10. Sources: both repositories, read in place (Android read-only), and anonymous probes of the hosted project `nhaxnuaxyqkgnlkwpqkw` using the publishable key. No secret values were read into this document. "Hosted secrets" are listed as **unknown** where they cannot be checked without dashboard access.

Status vocabulary: **Configured (hosted)**, **Configured locally only**, **Code exists, credentials missing or unknown**, **Partial**, **Not implemented**, **Not required yet**.

## Summary

| Provider | Purpose | Status |
| --- | --- | --- |
| Supabase (DB, Auth, Storage, Realtime) | Shared backend | Configured (hosted), schema behind source |
| Supabase Edge Functions | Server logic | Partial: 3 of 5 deployed |
| Razorpay | Online fee payments | Code exists (TEST); hosted secrets unknown |
| Google OAuth | Optional sign-in | Code exists in Admin; hosted provider off; Android not wired |
| OpenAI | `revenex-ai` assistant | Code exists; hosted secrets unknown, operator-enabled |
| Supabase Auth email (SMTP) | Recovery, invitations | Default sender only; custom SMTP not configured (unknown) |
| Resend | ERP event email | Not implemented (proposed) |
| MSG91 | SMS | Not implemented, not required yet |
| WhatsApp Cloud API | Messaging | Not implemented, not required yet |
| Sentry | Error monitoring | Not implemented in either app |
| Vercel | Admin hosting | Not implemented (no `vercel.json`) |
| GitHub Actions | CI | Configured in both repos; Admin DB suites need a repo token |

## Register

| Provider | Purpose | Existing implementation | Required credentials | Secret location | Pending work | Verification |
|---|---|---|---|---|---|---|
| Supabase core | Database, Auth, Storage `erp-documents`, Realtime (19 tables) | Android migrations 0001–0024; Admin 0009–0025; `supabase-js ^2.119.0` (Admin), Supabase Kotlin SDK (Android) | Project URL, publishable key (public); service role (server only) | Public: Admin `.env.local`, Android `supabase.local.properties` (both ignored). Service role: injected into Edge Functions only | Apply Android 20–24 and Admin 0009–0025 after approval and backup | URL and key identical in both apps (string compare). Hosted has Android 1–19; Admin tables 404 |
| Edge Function `razorpay-payments` (Android) | Order create, verify, status, webhook | `core.mjs` 138 lines: server-side order creation against `api.razorpay.com/v1/orders`, payment fetch, HMAC webhook check (`x-razorpay-signature`), handles `payment.captured` and `payment.failed` | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET` (all secret) | Supabase Function Secrets | Refund and dispute events are ignored (only captured/failed handled). Reconciliation job not present. Needs Android migration 23 hosted | Function responds (OPTIONS 405). Android reports 22 handler tests; not re-run here |
| Edge Function `inspect-document` (Android) | Upload format check | Deployed; format-only, not antivirus | Service role (injected) | Function Secrets | Needs Android migration 24 hosted | Responds |
| Edge Function `revenex-ai` (Android) | AI assistant, bounded reads | Server-side prompt, actor-derived permissions | `OPENAI_API_KEY` (secret), `OPENAI_MODEL`, `REVENEX_AI_ENABLED` | Function Secrets | Usage and cost monitoring; hosted enablement unconfirmed | Responds; an older Android probe saw 404 |
| Edge Function `admin-accounts` (Admin) | Create, reset, deactivate accounts | `core.mjs` + 15 tests | `ADMIN_ACCOUNTS_ENABLED`, service role | Function Secrets | Deploy after approval | Not deployed (404) |
| Edge Function `login-id` (Admin, new) | School Code + Login ID sign-in | `core.mjs` + 11 tests; migration 0025 + 37 DB checks | `LOGIN_ID_ENABLED`, `LOGIN_ID_ALLOWED_ORIGINS`; service role and anon key injected | Function Secrets | Deploy with `--no-verify-jwt` after approval; Android login screen change (see ADR-002) | Local only |
| Edge Function `push-dispatch` (Admin, new) | FCM HTTP v1 delivery from the outbox | `core.mjs` + 15 node tests; migration `202612120028` + 28 DB checks; service account JWT (RS256) cached in the host | `PUSH_DISPATCH_ENABLED`, `PUSH_DISPATCH_TOKEN`, `FCM_SERVICE_ACCOUNT` (secret JSON), optional `FCM_PROJECT_ID`; service role injected | Function Secrets | Deploy with `--no-verify-jwt` and schedule it; real FCM delivery and token rotation untested locally | Local only (Deno not installed) |
| Google OAuth | Optional sign-in | Admin: `signInWithOAuth`, `/auth/callback`, profile-less accounts signed out. Android: `credentials 1.5.0` and `googleid 1.1.1` declared, no use found in `app/src/main` | Web client ID (public), client secret (secret) | Supabase dashboard, Auth > Providers > Google | Enable provider, add redirect URLs; decide Android flow; account linking rule | Hosted `external.google=false` |
| Supabase Auth email | Password recovery, invitations, email change | Uses Supabase built-in sender | SMTP host, user, password (secret) of the chosen provider | Supabase dashboard, Auth > SMTP | Configure custom SMTP before real users; the built-in sender is rate limited and meant for testing | Not checked (dashboard only) |
| Resend (proposed) | ERP notification email | Not implemented | API key (secret), verified sending domain | Function Secrets | Provider decision; SPF, DKIM, DMARC on the Revenex domain; queue, templates, delivery log | None |
| MSG91 (proposed) | SMS | Not implemented | Auth key, sender ID, DLT template IDs (India) | Function Secrets | Provider decision, DLT registration, consent | None |
| WhatsApp Cloud API (proposed) | Messaging | Not implemented | Access token, phone number ID, approved templates | Function Secrets | Meta business verification, templates, consent | None |
| Device push | Mobile and web alerts | Backend groundwork plus Admin web client: `push_devices` registry, `push_delivery` outbox, enqueue trigger and `push-dispatch`; `src/lib/push.ts`, the service worker and a Settings toggle register `admin-web` when `VITE_FIREBASE_*` is set. Android is not wired; the inbox remains the source of truth | FCM service account (secret), dispatch token (secret), public Firebase web config and VAPID key | Function Secrets; Admin build env | Wire Android FCM; schedule the dispatcher; verify real delivery | Local, config-free build; no live delivery |
| Sentry (proposed) | Error monitoring | Not in Admin `package.json` or Android `libs.versions.toml` | DSN (public), auth token for source maps (secret, CI only) | DSN: env; token: GitHub Actions secret | Decide; add PII scrubbing | None |
| Vercel (proposed) | Admin hosting | No config | Project link; env vars | Vercel project settings | `vercel.json` with SPA rewrite and security headers | None |
| GitHub Actions | CI | Admin `ci.yml`: lint, build, component tests, function tests; DB suites skip without `ANDROID_REPO_TOKEN`. Android `ci.yml`: build, tests, lint, no-Firebase, gated deploy | `ANDROID_REPO_TOKEN` (Admin), `SUPABASE_ACCESS_TOKEN` (Android deploy) | GitHub Actions secrets | Set `ANDROID_REPO_TOKEN` so DB suites run in CI; Admin CI runs on `main` only | Not run in this session |

No integration is duplicated. The Admin panel reads Razorpay data and calls no payment API itself; it uses `inspect-document` rather than its own checker.

## Credentials to request, in order

None are needed for the current local work. Request each only at its stage:

1. **Supabase Auth custom SMTP**: needed before any real recovery email. The SMTP host, user and password come from the chosen email provider's dashboard. They are secret and go in the Supabase dashboard (Auth > SMTP Settings). Test by sending a recovery email to a team-owned address.
2. **Google OAuth web client** (optional): Google Cloud Console > APIs & Services > Credentials > OAuth client ID (Web). The client ID is public; the secret goes only in the Supabase dashboard (Auth > Providers > Google).
3. **Razorpay TEST keys and webhook secret**: Razorpay Dashboard in Test Mode > Account & Settings > API Keys, and Webhooks. All three are secret and go in Supabase Function Secrets. Test with Razorpay test cards only.
4. **OpenAI**: platform.openai.com > API keys. Secret; Function Secrets. Enable only after quota and privacy review.
5. **`ANDROID_REPO_TOKEN`**: a read-only GitHub fine-grained token for the Android repository, stored as an Admin repository Actions secret.
