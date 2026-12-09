# Migration ownership (ADR-1)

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
| planned | `must_change_password` and MFA flags; academic rollover (needs school decisions, see `docs/ROLLOVER_POLICY_DECISIONS.md`) |

## Conventions for every panel migration

- Wrapped in `begin; ... commit;`.
- Re-runnable where the object type allows (`create index if not exists`, `create or replace`).
- Header comment states the reason, the decision it implements, and rollback notes.
- Covered by a test in `validation/` that runs the full chain (Android 24 + panel N) in PGlite.
- Additive count check in `validation/reconcile_test.mjs` is a lower bound, not an exact number.

## Coordination

Before a panel migration touches a table Android also writes (attendance, notices, leave_requests, students, notifications, file_metadata), read `docs/ANDROID_COMPATIBILITY.md` for the shared contract. A mismatch is a blocker to report, not something to patch in the Android repo.
