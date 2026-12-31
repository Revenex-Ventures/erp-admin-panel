# Revenex complete test results

31 December 2026 IST. `PASS` means the stated operation was observed; it does not imply that every operation in its module passed.

| Area | Actual result | Limit |
| --- | --- | --- |
| Android role login | PASS: Principal, assigned Teacher, provisioned Student, Parent email/password; fresh Principal School Code login; no MFA prompt | Other physical School Code role logins, logout/session expiry and full role action matrix not completed |
| ERP role login | PASS: previously verified 12/12 email and School ID role journeys | Accountant is restricted to its fee portal by design |
| ERP admissions/faculty/accounts | PASS: previously verified linked Student provisioning, final application draft→submit→approve→allocate→enroll, Teacher create/assignment/edit, deactivation/reactivation, student edit/reload | Whole lifecycle and second-school onboarding not complete |
| ERP attendance | PASS: absent save/reload and present correction/reload on 31 Dec synthetic roster | Other dates and broader roster matrix not complete |
| Android attendance readback | PASS: Parent showed 100% and two updates after ERP correction; prior Android-written roll call appeared in ERP Parent portal | Other roles and monthly exports unverified |
| Homework | PASS: physical Teacher publish, ERP read/reload, physical Student receive/submit, physical Teacher review, physical Student feedback readback | File attachments, resubmission and rejection paths unverified |
| Marks | PASS: physical Teacher private 88/100 draft, ERP pending row after reload | Publish, Student/Parent result, report card, PDF unverified |
| Leave | PASS: physical Teacher request, ERP Principal approval/reload, physical Teacher approved readback | Rejection, cancellation and notifications unverified |
| Notices | PASS: ERP publish/edit/reload; physical Principal noticed published record | All recipients and email delivery unverified |
| Fees | PASS: ERP local counter cash flow and structure update from prior session; physical Principal new ₹5,000 due readback; physical Parent existing invoice/payment-history view | Native provider payments, new invoice Student/Parent allocation, refunds unverified |
| Documents | PASS: actual ERP PDF upload/reload/signed URL HTTP 200/delete/reload | Android authorized download and large-file/error matrix unverified |
| Library/inventory/transport | PASS: prior ERP add/edit/reload synthetic records | Issue/return/removal/allocation and Android visibility unverified |
| Password recovery | PASS: one real local Mailpit message, reset link, new password, independent sign-in | Invite and external delivery unverified |
| Android stability | Zero acceptance-package fatal log lines in captured AndroidRuntime window | Network recovery, extended soak, ANR/performance not certified |

Previously accepted automated baseline: ERP Vitest 98/98, mock Playwright 38/38, PostgreSQL 36/36, Edge Node 106/106, Android JVM 230 with 3 skipped, Android Supabase 142 PostgreSQL checks + 25 payment handler + 75 Node checks, Deno AI 1/1, Python Edge helper 2/2. These suites predate this documentation-only session; they are contract and local regression evidence, not a substitute for the pending live cases. No production or hosted test was performed.

The physical UI XML and screenshots are held only in ignored `.local/` files. They contain synthetic school content. No credential values are included in this report.
