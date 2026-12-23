# Backend operations and acceptance

**14 December operational checkpoint:** [Management handover](MANAGEMENT_HANDOVER_2026-12-14.md) and [live checklist](SHOWCASE_LIVE_CHECKLIST.md) supersede earlier deployment statements. Eight functions are ACTIVE. Document batch 07, verified payment permission batch 08 and canonical conflict migration 41 are committed. Never replay these or creation batches 04/05/combined 06. Preserve synthetic fixtures; credentials stay ignored. Account/Login ID services are enabled, email/push/refund providers disabled. FCM accepts a full service-account JSON or the existing three split secrets. Review fresh provider configuration and controlled recipients before activation. Current manifest: 57 migrations/22 Edge files.

The [reconciliation report](PRODUCTION_RECONCILIATION_2026-12-13.md) documents hosted probes and read-only catalog checks. Migration 40 exposes service-only `provision_school`. After the operator confirms the first Principal's Auth email, the call commits school, session, school profile, Principal profile and system audit together. Exact retries return the same result and conflicting identity reuse fails. See the [manual acceptance workflow](MANUAL_STAGING_ACCEPTANCE.md).

Current implementation work: 13 December 2026. Canonical changes are in this Admin repository; the 24 historical base migrations and three legacy server handlers remain in the Android checkout. No hosted changes have been made in this session. See [execution evidence](EXECUTION_LOG.md) for results and blockers.

## Migration and function contracts

Apply the 24 frozen Android migrations first on an **empty synthetic staging** database, then all Admin migrations in filename order. Existing databases require definition/history reconciliation; never infer unapplied SQL merely from missing migration-history rows. Never apply validation shims to Supabase.

| Version | Contract |
| --- | --- |
| 26 | School-specific TEST payment opt-in; Accountant reservation denied; opt-out never strands capture/failure recording |
| 27 | Privileged staff writes require AAL2; parent Login IDs supported |
| 28 | Own-device registration and recipient-derived push outbox |
| 29 | Recipient deactivation/scope recheck, generic push content, five-attempt limit, lease fencing and attempt history |
| 30 | Missing assurance fails closed; original actor authorization for payment service calls; legacy direct service reservation grant closed |
| 31 | Atomic account access/audit/push revocation and serialized account quotas |
| 32 | Atomic capture/failure event history and scoped reconciliation exception report |
| 33 | TEST refund requests, independent approval, provider idempotency and confirmed partial/full reversals |
| 34 | Service-only refund lookup for status checks without claiming submission |
| 35 | Administrator AAL2 enforcement for session date edits |
| 36 | Opt-in, two-person Principal authenticator recovery with leased Auth removal and RLS enforcement |
| 37 | Accountant receipt and fee totals use row policies. Publishes parent links and online receipt changes. |
| 38 | Staff write and administration guards enforce Principal recovery even inside security-definer RPCs. |
| 39 | Atomic student transport allocation, capacity guards, audited changes and linked-child route summary. |

Coordinate migration 29 with `push-dispatch`: its new completion RPC takes an attempt number; the old unfenced completion RPC is intentionally closed. Coordinate migration 30 with the Android repository's `razorpay-payments` server handler: `authorize_payment_actor` and `reserve_razorpay_order_authorized` must exist before enabling the new handler. Coordinate migration 31 with `admin-accounts`; missing authorization/quota RPCs fail closed. Existing browser and Android payment request shapes stay unchanged.

| Function | Authentication | Configuration |
| --- | --- | --- |
| admin-accounts | GoTrue-validated bearer, active Admin/Principal, AAL2 | `ADMIN_ACCOUNTS_ENABLED`; no MFA bypass switch |
| login-id | Server resolver, rate limits, allowed origins | `LOGIN_ID_ENABLED`, `LOGIN_ID_ALLOWED_ORIGINS` |
| push-dispatch | Private scheduler header; service-only queue RPCs | `PUSH_DISPATCH_ENABLED`, `PUSH_DISPATCH_TOKEN`, `FCM_SERVICE_ACCOUNT`, optional `FCM_PROJECT_ID` |
| auth-email | Supabase Auth Standard Webhooks HMAC; 5-minute clock tolerance | `AUTH_EMAIL_ENABLED`, `AUTH_EMAIL_HOOK_SECRET`, callback allowlist, Resend key/from |
| payment-refunds | Validated AAL2 administrator or signed provider webhook followed by provider lookup | `PAYMENT_REFUNDS_ENABLED`, Razorpay **TEST** key/secret/webhook secret |
| razorpay-payments (Android source) | GoTrue caller plus original actor SQL authorization; signed webhook | Razorpay TEST keys and webhook secret |
| inspect-document / revenex-ai (Android source) | Existing scoped authentication and quotas | Existing server-only configuration; keep AI disabled until approved |

Public browser configuration belongs in the root `.env.example`. Private function variable names are documented in `supabase/functions/.env.example`. Do not restore the deleted credential file. Previously exposed secrets remain unusable until rotated. Google OAuth client secrets go in Auth provider settings. No service-role credentials belong in either client.

For cross-origin browser calls to account/refund handlers, set `ADMIN_ALLOWED_ORIGINS` to exact panel origins (comma-separated, no wildcard). The host handles Supabase SDK preflights before authentication and includes the permitted origin on Auth/error responses. Unknown origins are rejected before any action. Native/server requests without Origin still undergo the same business authorization. Login-ID uses its separate existing origin allowlist; email and push are server endpoints.

## Invitations and recovery through Resend

Accounts offers email invitation, resend for an unconfirmed account and manual temporary-password provisioning. The invitation handler creates an unconfirmed Auth identity, provisions the tenant profile and role links, then requests delivery. Provisioning failure attempts compensation only against the newly created identity. Delivery failure retains the profile and links. Resend requires an active same-school target, the matching Auth identity and an unconfirmed pending invitation. Reconcile a partially compensated account before retrying.

For staging, deploy `auth-email` with JWT gateway verification disabled (the handler validates the Auth hook signature). Configure it as the Supabase **Send Email** hook, not a public email-sending API. Set `AUTH_EMAIL_HOOK_SECRET` to the dashboard-generated signing secret. Configure a newly rotated `RESEND_API_KEY` and verified `RESEND_FROM_EMAIL`. Set exact callback URLs in both `AUTH_EMAIL_ALLOWED_REDIRECTS` and Auth's redirect allowlist; `ADMIN_INVITE_REDIRECT` must match one exactly.

Supported emails: invitation, password recovery, signup confirmation and magic link. Email changes are intentionally refused until their dual-address confirmation workflow is implemented. There is no arbitrary recipient endpoint. Supabase owns token issuance, expiry, consumption and recovery rate limits. Resend requests use the signed hook event ID as their idempotency key. API acceptance is **not mailbox delivery**; inspect provider delivery/bounce events in the operator dashboard. Resend webhook ingestion, a persistent retry queue and per-school sender domains are not implemented by this hook.

Set `ADMIN_INVITE_REDIRECT` to the exact staging portal URL ending in `/auth/account`. Browser recovery also uses this path. The hook places a one-time hash in the URL fragment. The browser clears it, verifies it with a separate in-memory Auth client and updates that account's password. Recipients can then sign in to Android or a supported web portal. Google OAuth still uses `/auth/callback`. Android same-device password recovery uses `revenex://auth/reset-password` and a separate PKCE client. Confirm link acceptance on both variants with a real inbox. Native invitation recipients complete their first password setup in the browser. Change public-signup settings only after staging acceptance and operator authorization.

References: [Supabase Send Email hook](https://supabase.com/docs/guides/auth/auth-hooks/send-email-hook), [Standard Webhooks specification](https://github.com/standard-webhooks/standard-webhooks/blob/main/spec/standard-webhooks.md), [Resend idempotency](https://resend.com/changelog/idempotency-keys).

## Principal authenticator recovery

Migration 36 provides a proposed, opt-in school procedure. An authorized project operator assigns two distinct active Admin accounts in `erp_private.principal_recovery_authorities` with the school's identifier. Assign one `VERIFY` and the other `APPROVE`. The operator controls assignment and revocation. Before configuring a real school, record its approved identity verification, evidence handling, designated officers and escalation route. The synthetic test configures its own accounts and assignments.

The verifier checks identity outside the ERP and opens **Accounts → Principal MFA recovery** with an opaque case reference. The independent approver reviews the record and approves or rejects within 30 minutes. Store only the case reference in the ERP. The database serializes approvals, limits each target to three new cases per 24 hours and audits each transition. A short-lived internal lease controls execution. Legacy reset is barred for Principals. Routine school-account administration cannot reset or deactivate the designated recovery Admins.

A claimed case blocks protected school access and revokes push registrations. The handler deletes factors through Auth and verifies the list is empty. If deletion finishes remotely but the response is lost, the same approver retries the existing case after the lease clears. The Principal signs in and verifies a new TOTP factor. Database and payment handlers reject TOTP verification predating recovery even if a JWT was subsequently refreshed. Supabase's factor removal endpoint is responsible for terminating Auth sessions when a verified factor is deleted. Verify it on staging with real Auth. Roll out the revised account, payment and refund handlers with migration 36. Leave the authority table without assignments until the operator is ready for acceptance. If the named approver loses access during a reset, escalate to the project operator and preserve the access lock until Auth is reconciled.

Run `node validation/principal_recovery.test.mjs` for disposable PostgreSQL, synthetic accounts, permission and concurrency checks, and simulated Auth deletion failures against the actual handler. Hosted revocation, mailbox delivery and Android device re-enrollment require synthetic staging. [Supabase project MFA](https://supabase.com/docs/reference/javascript/auth-mfa) · [Supabase factor removal](https://supabase.com/docs/reference/javascript/auth-admin-deletefactor)

## Push execution and privacy

The web service worker opens the current origin's notification inbox. The inbox fetches data using the active session. Payload-provided addresses do not select a destination.

`notifications` remains the inbox and source of recipient decisions. Push carries a generic alert plus notification ID and category; inbox contents are fetched after sign-in. Unknown links are never generated by the server. Five transports run concurrently; batches default to 25 and cap at 50. Google OAuth/FCM responses have bounded size/time. Invalid payload errors do not revoke otherwise healthy tokens. Only FCM-specific unregistered/sender-mismatch evidence revokes a token.

Each claim leases a delivery for five minutes. Completion requires the same attempt number and an unexpired lease. Expired work retries up to five attempts and then fails. SQL stores attempt start/completion/outcome without device tokens. Delivery is at least once: a crash after FCM accepts a message but before SQL completion can produce a duplicate alert. A `SENT` record means FCM accepted the message, not that a device displayed it.

The prepared [scheduler installer](../supabase/schedules/push_dispatch.sql) uses pg_cron + pg_net + Vault, once per minute. It is **not installed**. Configure its two secrets in the staging Vault UI, then review/run it with pg_cron/pg_net enabled. Inspect both `cron.job_run_details` and `net._http_response`: queuing an HTTP request does not prove its success. Unschedule before changing queue contracts. Configure alerting/retention for failed jobs before production. No working hosted scheduler is claimed.

## Payment and refund operations

Capture/failure RPCs retain their transactional, idempotent behavior. `payment_events` records confirmed capture/failure in the same transaction; receipts stay immutable to clients. `payment_reconciliation_report(100)` returns at most 200 same-school/session exceptions for active Admin/Principal/Accountant, including old unbound/pending orders and paid orders missing receipts. It performs no provider calls or financial mutations. Resolve an existing payment through the existing status path; never create a replacement order merely because a provider request timed out.

Refunds stay disabled by default. Use `request_fee_refund(receipt_id, amount_paise, reason, request_uuid)` as an AAL2 administrator. A different AAL2 administrator calls `review_fee_refund(refund_id, approve)`. The request locks its captured receipt and reserves capacity; combined active requests and processed refunds cannot exceed the captured amount. Accountant/Parent/Student cannot request, approve or execute refunds. A school with only one administrator must provision a second authorized approver before using this conservative approval policy.

In Admin, open **Receipts → Refunds** on the captured receipt. Enter the rupee amount and the reason. A different verified administrator opens the same receipt to approve or reject. After approval, **Submit TEST refund** executes the existing reference. Refresh provider status for a pending refund. While the dialog stays open, retries of an unconfirmed request reuse its request ID and original details. If the dialog closes, inspect the receipt's history before filing another request.

The handler accepts `execute` and `status` with the refund UUID and an AAL2 bearer. Apply migration 34 before releasing the updated handler. Its service-only lookup leaves unsubmitted state unchanged when checking status. Submission retries use the original reference and Razorpay idempotency key. Pending refunds leave payment credit unchanged. Confirmed processing reverses credit, and confirmed failures release capacity for a fresh review. Fee forgiveness remains a separate concession decision.

The Receipts reconciliation dialog reads the oldest 100 exceptions from `payment_reconciliation_report` and exports the displayed records. Receipt aggregates show gross captured amounts. The existing fee balance reflects confirmed reversals. The report does not resolve exceptions or call the provider.

Route refund webhooks separately to `/functions/v1/payment-refunds/webhook` with its configured TEST webhook secret. The raw-body HMAC is verified before retrieving the provider refund; the stored request, original payment, amount/currency and provider ID must match. Replays never reverse twice. Treat provider/API acceptance, local SQL verification and actual hosted refunds as separate evidence. No real or hosted TEST refund has been issued here.

Reference: [Razorpay idempotent normal refunds](https://github.com/razorpay/markdown-docs/blob/master/api/refunds/normal-refunds-idempotent.md).

## Account access and operational recovery

`set_account_access` locks the school's transition path, rechecks the caller after waiting, refuses self-deactivation and preserves an active administrator. Profile access cutoff, push revocation and audit commit together. Deactivation cuts database access before attempting the Auth ban; reactivation lifts the Auth ban before restoring database access. If the second service call fails, reconcile the reference; never claim both services changed atomically. Data access remains fail-closed. Quotas reserve attempts before work: 100 changes per actor/hour and 500 per school/hour; account listing does not consume mutation quota.

Before hosted changes: capture schema/function inventory, verify backup/PITR settings, take an authorized backup, restore it into isolated staging, apply only missing reviewed migrations, deploy compatible functions disabled, run synthetic acceptance and only then enable providers/scheduling. Roll back server toggles/schedule first. Do not drop payment/refund/audit tables or replay financial events to roll back a release. Keep a forward repair migration when live data already uses a new contract. Backup restore and rollback have not been rehearsed on hosted infrastructure.

## Verification commands

From Admin: `npm ci`, `npm run lint`, `npm test`, `npm run build`, `npm run test:db`, `npm run test:e2e`. The database runner reads the Android checkout from `REVENEX_ANDROID_DIR` and requires its `supabase/tests` dependencies; it uses disposable PGlite/embedded PostgreSQL, not managed Supabase. Type-check all five canonical hosts with `deno check supabase/functions/admin-accounts/index.ts supabase/functions/login-id/index.ts supabase/functions/push-dispatch/index.ts supabase/functions/auth-email/index.ts supabase/functions/payment-refunds/index.ts`; check the three legacy hosts in Android separately. Missing CI backend configuration now fails visibly rather than reporting an unexecuted database job as successful.

Before production, also verify actual Auth/MFA/Storage/Realtime transports, callbacks, mobile device logout, two-client consistency, provider signatures/delivery, restore rehearsal and monitoring. Review [blockers and evidence](EXECUTION_LOG.md); local passing tests alone do not establish production readiness.

Realtime limitation: the historical publication covers selected base tables; not every newer Admin table is published or included in either client's subscriptions. Do not enable broad publication as a substitute for authorization. Supabase documents that DELETE changes do not undergo ordinary row RLS checks. Verify tenant-scoped private change/invalidation routing before enabling new streams; the mock browser live-sync test does not certify hosted tenant privacy. See [Postgres Changes limitations](https://supabase.com/docs/guides/realtime/postgres-changes).

The [release source manifest](BACKEND_RELEASE_MANIFEST.json) records 55 ordered migration files and hashes of server/support source. It describes the local worktrees.

## Realtime acceptance for both clients

The portal and Android subscribe to school-filtered Postgres Changes for inserts and updates. Each client rereads data through its authenticated RLS path. Deletions are picked up through authorized snapshot or page refresh on reconnect, with a 30-second foreground fallback. The clients do not request raw delete events. A school topic name supplies no authorization by itself, and these clients do not consume Private Broadcast or Presence. The canonical publication contains parent links, online receipts and transport assignments. Hosted Postgres Changes delivery and two-school event isolation still need acceptance. [Supabase Postgres Changes](https://supabase.com/docs/guides/realtime/postgres-changes)

Use a separate synthetic staging project, two schools and two signed-in clients. In each school insert and update an existing published type such as a documented Notice, and verify that only authorized recipients refresh. Repeat for a single school's distinct parent and child scopes. Delete an eligible synthetic route or other disposable record through its authorized workflow and verify its removal by the next periodic or foreground refresh. Change school sessions or sign out and verify stale data does not render when another account signs in. Record subscription status, scoped row counts and timing without recording raw payloads or credentials. Confirm the publication through the SQL catalog and repeat for each enabled table before claiming hosted acceptance.

For staged rollout, apply migrations 37–39 to the verified synthetic baseline before enabling the updated clients. App rollback can restore the previous compatible clients while keeping the audit history, recovery protections and transport data. Do not roll back transport by dropping allocations or altering financial records. Reconcile any offline test or provider changes separately.
### Branded Auth emails

The local `auth-email` handler generates a responsive email card with a Revenex header, action button, fallback link and security guidance for invitations, password recovery, confirmation and sign-in. It also sends a plain-text version. Configure the optional server-side `REVENEX_APK_DOWNLOAD_URL` with the official HTTPS APK download URL when available. The download link appears in both formats. Review and deploy the Edge Function only after approval. The hosted function has not been changed by this local update.
