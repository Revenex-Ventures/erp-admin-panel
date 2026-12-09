# Baseline results

Run on 2026-12-09 on branch `wip/reconciliation` (commit `405002e`), before any plan changes.

| Command | Result |
| --- | --- |
| `npm run lint` | 0 errors, 16 warnings (oxlint; includes `set-state-in-effect` in `Attendance.tsx:116-119`) |
| `npm run build` | Success. One chunk of 641 kB triggers the 500 kB size warning. |
| `node validation/reconcile_test.mjs` | 10/10 assertions pass (24 Android + 10 Admin migrations in PGlite) |
| `node validation/attendance_rpc.test.mjs` | 8/8 checks pass |
| `node validation/test_seed.mjs` | Pass: seed runs with 0 errors, 7 profiles, 2 receipts. Only checks that the seed executes, not that payload shapes match `src/types.ts`. |
| `node --test supabase/functions/admin-accounts/core.test.mjs` | 15/15 pass |

The `validation/full_test.sql` suite (83 checks) needs a local PostgreSQL and was not part of this run.

Notes:
- `reconcile_test.mjs` and `test_seed.mjs` read the Android repo migrations at `D:\VS Code\Revenex Android` (read-only). They do not run on a machine without it.
