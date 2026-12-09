# Policy decisions

Items where the software must follow a school-specific or legal rule. The decisions below were given on 2026-12-09. Everything else is **open** and needs a named owner before the related feature is switched on for a real school.

## Decided

| # | Topic | Decision | Applied in |
| --- | --- | --- | --- |
| 1 | Fee publication approval | Explicit approval by any active PRINCIPAL/ADMIN, valid 24 hours, single use | `202612010019` |
| 2 | Admissions defaults | Domicile optional, photo optional, section capacity warns only. Each is a school-level policy setting that can be tightened. | Phase 4 |
| 3 | Academic rollover | Plan-and-approve. No automatic billing, no automatic promotion. | Phase 6 |
| 4 | MFA | TOTP required for ADMIN and PRINCIPAL, with a grace period for existing demo accounts | Phase 5/10 (Supabase project setting plus profile flag) |
| 5 | Test tooling | Vitest, Testing Library and Playwright approved as dev dependencies | Phase 9 |
| 6 | Android repo | `D:\VS Code\Revenex Android`, read-only | All phases |

## Open (need a school or legal owner)

| Topic | Question | Why it matters |
| --- | --- | --- |
| Admission number format | What prefix, year and padding does each school use? Current seed uses `GW-2026-001`. | Admission numbers are permanent identifiers and appear on documents |
| Eligibility by age | Is there a minimum age per class, and is it a hard block or a warning? | Varies by board and state |
| Reservation or quota categories | Does the school record category, and what documents prove it? | Legal rules differ by state; the software must not invent categories |
| Domicile rule | When is domicile mandatory and what proof is accepted? | State-specific; default is optional |
| Document list per class | Which documents are required (birth certificate, transfer certificate, previous marksheet, photo)? | Drives the "complete" check before finalize |
| Transfer certificate handling | How are incoming and outgoing transfers recorded? | Not modelled yet |
| Promotion rules | Pass marks, attendance threshold, detention policy | Required before rollover can be built |
| Fee carry-over | Are dues from the previous session carried forward? | Rollover and fee publish must not guess |
| Discount re-application | Who approves scholarships each year? | Drafts reset discounts to zero by design |
| Data retention | How long are rejected applications and audit logs kept? | Privacy and audit obligations |
| Student data and consent | What consent is needed for minors' data and photos? | Applies to admissions documents and photo upload |
| Account issuance | Who may create ADMIN accounts, and is a second approver needed? | Principals are created by the operator today |
| Password policy | Minimum length and rotation beyond the 8 character floor | Edge Function enforces 8-72 characters |

No legal text or board-specific rule is encoded in the code. Each open item stays a configurable setting or a documented limitation until the school decides.
