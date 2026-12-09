# Architecture decisions

Status values: **Accepted** (approved in the master plan), **Implemented** (code and tests exist), **Planned**.

| ID | Decision | Status | Where |
| --- | --- | --- | --- |
| ADR-1 | Android repo owns base schema 0001-0024; this repo owns additive migrations from `202611...`. Shared tables get nullable columns, indexes and guarded wrappers only. | Accepted | `docs/MIGRATION_OWNERSHIP.md` |
| ADR-2 | Admissions is its own workflow (applications, documents, status events), separate from `students`. Finalizing runs one transactional RPC that enrolls through the existing `enroll_student` contract. | Planned | Phase 4 |
| ADR-3 | Admission numbers come from a per-school, per-session counter row locked `FOR UPDATE` inside the finalize RPC. No client-generated numbers. | Planned | Phase 4 |
| ADR-4 | School policy (domicile mode, photo requirement, capacity enforcement, fee approval) lives in `school_profile.payload` under a typed `policy` namespace. Defaults: domicile optional, photo optional, capacity warns but does not block. | Planned | Phase 4/5 |
| ADR-5 | Fee publishing requires a backend approval row: any active PRINCIPAL/ADMIN approves, valid 24 hours, consumed by one publish. The UI gate stays, but the RPC is the enforcement. | Implemented | `202612010019`, `validation/fee_publication.test.mjs` |
| ADR-6 | Documents use the private `erp-documents` bucket with signed URLs. Metadata stays in `file_metadata`, linked to admissions through a join table. No public URLs. | Planned (bucket and policies already exist in the base) | Phase 4/5 |
| ADR-7 | Auth hardening is layered: Supabase Auth settings (Google OAuth, TOTP MFA, rate limits), profile flags (`must_change_password`, `mfa_required`), and Edge Function checks. Steps that live in the Supabase dashboard are documented, not simulated. MFA is required for ADMIN/PRINCIPAL with a grace period for existing demo accounts. | Partly implemented (Edge Function checks); flags and OAuth/MFA planned | Phase 5/10 |
| ADR-8 | Tests: keep the Node/PGlite suites for backend; add Vitest + Testing Library for components and Playwright for E2E as dev dependencies. | Accepted | Phase 9 |
| ADR-9 | Academic rollover is plan-and-approve with no automatic billing. | Accepted (rules need a school decision) | Phase 6 |
| ADR-10 | The shared PGlite harness (`validation/lib/harness.mjs`) is the single way new backend tests build the database. It exits with code 2 and a BLOCKED message when the Android repo is missing, so a skipped run is never mistaken for a pass. | Implemented | `validation/lib/harness.mjs` |

## Findings that shaped ADR-5 and ADR-6

- `publish_fee_structure` was callable by any PRINCIPAL/ADMIN directly through PostgREST. Only the button was disabled.
- The Android base already provides a private bucket, tenant-scoped storage policies keyed to `file_metadata`, column-level `UPDATE(is_read)` on notifications, and the indexes the panel needs apart from three added in `202612010020`. Adding more storage policies would duplicate base behaviour and risks conflicting with Android.
