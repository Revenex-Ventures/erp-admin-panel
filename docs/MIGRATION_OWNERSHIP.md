# Migration ownership (ADR-1)

**14 December current release:** 24 Android base plus 34 Admin migrations, 58 total. Admin migration 41 is a forward-only repair of six application conflict codes in four existing functions, selected after a live PostgREST retry failure. It is already applied to the showcase. Migration 42 adds the additive transport fleet registry (vehicles, drivers/attendants, route crew) with RPC-only writes. Keep the Android base files frozen and do not copy or replay migrations 41 or 42. Current evidence: [management handover](MANAGEMENT_HANDOVER_2026-12-14.md).

Two repositories write to one Supabase database. This document says who owns which migrations and what each side may change.

## Rule

| Owner | Files | Filename range | May change |
| --- | --- | --- | --- |
| Android repo (`Revenex Android`) | `supabase/migrations/` 0001-0024 | `202610...` | Base schema, shared RPCs, RLS helpers, storage policies |
| This repo (`erp-admin-panel`) | `supabase/migrations/` | `202611180009` onward | Additive objects only (see below) |

The panel never edits an Android migration file and never renames a base object. The test harness reads the Android repo read-only.

## What panel migrations may do to shared tables

- Add nullable columns, indexes, new policies, new triggers.
- Replace a function **only** by renaming the original to `<name>_unchecked` and installing a guarded wrapper under the old name (the pattern used by `202611200018` and `202612010019`).
- Never drop or narrow an existing policy or grant. Never change column types or constraints that Android relies on.

## Apply order

Natural filename order across both repos: Android `202610...` first, then panel `202611...`, then `202612...`.

| File | Purpose |
| --- | --- |
| `202611180009` - `202611190017` | Panel base: staff policies, counter payments, next-year drafts, expenses, integrity, settings, PTA, delete audit, accounts |
| `202611200018_admin_hardening` | Deactivation guard on every admin RPC; `review_leave` routed through `decide_leave` |
| `202612010019_fee_publication_approval` | Server-side approval gate for fee publishing |
| `202612010020_storage_and_indexes` | Indexes only (storage and notification policies already exist in the base) |
| `202612010021_admissions` | Admission applications, documents, status events, counters, RPCs |
| `202612010022_parent_links` | Validated link and unlink RPCs |
| `202612010023_school_policy` | Validated admissions policy editor RPC |
| `202612010024_records_and_faculty` | Revision history, expense edit and void, validated save and delete for events, books, assets and routes, faculty profile, sections and archive, class and section rename, list totals, admission-document protection (replaces `erp_private.owns_unlinked_file` with a stricter version) |
| `202612100025_login_ids` | School Code + Login ID tables, audited admin RPCs, service-only resolver with rate limits (ADR-002) |
| `202612120026_payment_authorization` | Approved change to three Android-owned, service-only Razorpay RPCs: ACCOUNTANT can no longer reserve an order; the `revenex_demo`/`demo_2026` tenant literal is replaced by `school_payment_settings` opt-in; settlement and failure recording stay recordable after opt-out. Signatures and grants are unchanged. |
| `202612120027_mfa_aal2_and_parent_login_ids` | Server-side AAL2 enforcement for privileged staff writes via `erp_private.aal2()` and a BEFORE write trigger on staff-managed tables; Parent accounts may now receive a Login ID. ADMIN/PRINCIPAL still cannot, so the email + MFA path stays protected. |
| `202612120028_push_devices_and_delivery` | Opt-in FCM groundwork: `push_devices` (own-row RLS, RPC registration/unregistration), service-only `push_delivery` outbox, an additive AFTER INSERT enqueue trigger on `notifications`, and service-only claim/complete/revoke RPCs. The new tables are Admin-owned; no shared table changes beyond the trigger. |
| `202612140041_postgrest_conflicts` | Forward-only repair of six application conflict codes in four existing functions |
| `202612140042_transport_fleet_registry` | Additive transport fleet registry: `transport_vehicles`, `transport_staff`, `transport_route_crew`; validated RPC-only writes (ADMIN/PRINCIPAL at AAL2, audit revisions). Assignment refreshes the route payload snapshot read by `child_transport()`, so the Android Parent view stays consistent. |
| `202612150045_school_onboarding` | Additive operator-reviewed school onboarding: `school_onboarding_requests` (requester-owned read RLS, RPC-only writes) plus `submit_school_onboarding`, service-only `review_school_onboarding` and `activate_school_onboarding`. Activation delegates to canonical `provision_school` and writes an operator audit row. Local only, unapplied; public procedure remains proposed. |
| planned | `must_change_password` and MFA flags; academic rollover (needs school decisions, see `docs/ROLLOVER_POLICY_DECISIONS.md`) |

## Conventions for every panel migration

- Wrapped in `begin; ... commit;`.
- Re-runnable where the object type allows (`create index if not exists`, `create or replace`).
- Header comment states the reason, the decision it implements, and rollback notes.
- Covered by a test in `validation/` that runs the full chain (Android 24 + panel N) in PGlite.
- Additive count check in `validation/reconcile_test.mjs` is a lower bound, not an exact number.

## Recorded decision: Razorpay RPC bodies (2026-12-12)

The general rule above keeps Android-owned functions behind a guarded wrapper. Migration
`202612120026` is an approved exception: it replaces the bodies (not the signatures or
grants) of `reserve_razorpay_order`, `settle_razorpay_payment` and
`record_razorpay_failure`. A wrapper cannot express the required change because the
accountant denial, the per-school opt-in and the removal of the demo tenant literal are
inside the transaction logic. The reason is the explicit product decision that the
ACCOUNTANT role is read-only for money and that test payments must work for more than the
demo tenant. `validation/payment_authorization.test.mjs` covers the change. The Android
copy stays frozen until transition acceptance.

## Coordination

Admin migrations 34–35 add the refund status lookup contract and require AAL2 for session-date changes. Apply 34 before enabling the updated refund handler. These additions depend on Admin 33 and 30 respectively. The frozen Android migration chain remains the base.

### Backend execution additions (13 December 2026, local source only)

Versions 29–33 are canonical Admin migrations: push integrity/lease fencing, original payment actor assurance and missing-claim MFA fix, atomic account lifecycle/quotas, capture/failure event ledger/reconciliation report, and TEST refunds with independent approval. See [operations and coordinated rollout](BACKEND_OPERATIONS.md). These are not applied to a hosted project. Migration 30 deliberately revokes the legacy service reservation grant and adds an authorized wrapper; migration 31 routes account activation through an atomic service-only RPC. These supersede older staging instructions that describe frontend-only MFA or an optional server MFA switch.

The legacy payment server handler in the Android repository now calls the canonical actor authorization and authorized-reservation RPCs. Its HTTP client contract is unchanged; its old server and schema must not be deployed independently of the new contracts. Historical Android migration files remain unmodified. Refunds add new RPCs and a new handler here, rather than duplicating payment business rules in either frontend.

Before a panel migration touches a table Android also writes (attendance, notices, leave_requests, students, notifications, file_metadata), read `docs/ANDROID_COMPATIBILITY.md` for the shared contract. A mismatch is a blocker to report, not something to patch in the Android repo.

Admin migration 36 adds the proposed Principal MFA recovery case procedure and post-recovery session enforcement. The release manifest records 24 historical Android base migrations and 28 Admin-owned migrations. Apply 36 before deploying the revised Admin accounts and shared payment/refund handlers to synthetic staging.

Admin migrations 37–39 cover role portal report reads, Principal recovery safeguards around staff writes, and audited student transport allocation. Migration 40 adds service-only operator school bootstrap and requires the Android base school/profile and Auth contracts, Admin 14 school settings and Admin 17 account status. The canonical release contains 24 historical Android and 32 Admin-owned migrations. Android consumes these contracts. See the [release manifest](BACKEND_RELEASE_MANIFEST.json) and [reconciliation report](PRODUCTION_RECONCILIATION_2026-12-13.md).
