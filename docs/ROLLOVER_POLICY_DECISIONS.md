# Academic-year rollover: decisions needed from each school

Status: **not implemented, by instruction.** This page lists what must be decided and how the database is shaped today, so the rollover can be built as configurable school policy rather than a built-in rule. No promotion rule below is assumed.

## How the data is shaped today (verified in the migrations)

- Every operational table carries `school_id` and `session_id`. A session is a row in `academic_sessions` with optional `starts_on` and `ends_on`.
- A student row belongs to one session. Enrolling the same child in the next session creates a **new** `students` row with a new id. The only link between the two rows is the admission number (`payload.admissionNumber`), which the next-year fee preview and publish already use as the cross-session key.
- Classes, sections, subjects and timetables are per session as well. Section ids can be reused only by copying the rows.
- `parent_student_links`, `section_teachers`, `fee_records`, attendance, marks, exams and notices are per session.
- Fee drafts for the next session already exist (`copy_fee_structure`), with discounts reset to zero and publishing behind a server-side approval.
- Admission numbers come from a counter per school and session. The counter restarts for a new session unless the school decides otherwise.
- Nothing copies students, parents, classes, sections or teacher assignments to a new session today.

## Decisions the school must make

Each item is a setting the school owns. The software should offer the options and record the choice. It should not pick one.

### 1. New session creation
| Decision | Options to offer |
| --- | --- |
| Session name, start and end dates | Free entry; no default beyond a suggested "next year" label |
| What to copy from the current session | Classes and sections; subjects; timetable skeleton; teacher-to-section assignments; fee structure drafts (already exists) |
| Which login accounts continue | All active accounts (a profile belongs to a session in this schema, so it must be re-created or moved) |
| Who may start a rollover and who must approve | Single admin, or a second approver |

Open technical question for the Android owner: profiles carry `session_id`, so a user's session changes at rollover. How the app handles a user whose session id changes has to be confirmed before building this.

### 2. Student promotion
| Decision | Options to offer |
| --- | --- |
| Promotion basis | Manual decision per student; rule based on marks and/or attendance thresholds the school types in; both (rule proposes, staff confirm) |
| Pass criteria | Minimum overall percentage, minimum per subject, subjects that must be passed, grace marks. All school-entered numbers |
| Attendance requirement | Minimum percentage or none |
| Who approves | Class teacher proposes, principal confirms; or principal only |
| Result of the decision | Promote to next class; repeat the same class; promote with conditions; hold for review |

### 3. Students who fail, repeat or are held back
- Repeat in the same class (new student row in the same grade, new section chosen by the school).
- Whether the admission number stays the same on repetition (recommended by the data shape: yes, because it is the cross-session key).
- Whether a repeater keeps the fee concession.

### 4. Students leaving or transferring
| Decision | Options to offer |
| --- | --- |
| Reasons recorded | School-defined list (transfer, passed out, withdrawn, other) |
| Effect | Mark inactive for the new session; keep all history; optionally issue a transfer certificate record |
| Parent and student logins | Deactivate on a date the school sets, or keep read-only for a period |
| Final-class students | Treated as "passed out", not promoted |
| Transfer certificates | Format, numbering and who signs are school and state specific; not modelled yet |

### 5. Class and section capacity
- Capacity per section is already a school policy (`sectionCapacity`, WARN or ENFORCE).
- Decide whether capacity is checked during rollover allocation (recommended: warn, because promotion lists are reviewed by staff).
- Decide how repeaters and new admissions compete for seats.

### 6. Fee structure carry-forward
- Fee drafts copy the structure and reset discounts. Each school decides: increase by a percentage or amount per head, keep the same, or enter fresh.
- Scholarships and concessions: never carried automatically (current behaviour). Decide who re-approves them and when.
- Transport fees follow the route assignment the school keeps for the new year.
- Publishing remains behind the 24-hour approval already built.

### 7. Outstanding fee balances
This is the decision with the most financial and legal weight. The school must choose, per balance or by a general rule:
- Carry the unpaid amount into the new session as an arrears line on the new fee record.
- Keep it in the old session's ledger and keep collecting there.
- Write it off or waive it, with a named approver and a recorded reason.
- Block promotion or issuing of results until it is cleared (a school rule, not a software default).

Whichever is chosen, the old session's fee records, receipts and payments must stay untouched. Counter receipts and online payments never move between sessions.

### 8. Retention of history
| Data | Decision needed |
| --- | --- |
| Attendance | Keep all years online, or archive after N years |
| Marks, exams, report cards | Keep for how long; whether parents can still see old years in the app |
| Fee records and receipts | Statutory accounting retention is set by law and the school's auditor; the software must not delete financial history on its own |
| Audit logs and revision history | Retention period |
| Admission applications and documents | Retention for rejected and enrolled applications; consent rules for minors' documents |
| Archived faculty | How long the record is kept |

### 9. Parents and siblings
- Parent logins stay the same across sessions; their links to students must be re-created for the new student rows. Decide whether links are copied automatically for promoted students (recommended) and who confirms.

## Proposed shape of the feature (for review, not built)

1. A rollover plan record per school and target session, with status DRAFT, READY, APPROVED, APPLIED, CANCELLED.
2. The plan stores the school's chosen options above and a list of per-student decisions (promote, repeat, leave, hold) that staff can edit before approval.
3. Preview step: counts, over-capacity sections, students with unpaid balances, students with missing decisions. Nothing is written.
4. Approval step by a different or same admin, as the school configures.
5. One transactional RPC applies the plan: creates the session rows, copies structure, creates the new student rows with the old admission numbers, copies parent links, applies fee drafts or arrears, records an audit trail and a revision per student. All or nothing, safe to re-run.
6. Fee publishing stays a separate, approved step.

## What I need from you
A named person at the pilot school who can answer sections 2, 3, 4 and 7, or written policies from the school. Until then none of these are built or assumed.

The 13 December 2026 continuation used synthetic accounts for authentication tests. It received no real school decisions for rollover, promotion, retention, transfers or arrears. The decisions listed above still govern implementation of those workflows.
