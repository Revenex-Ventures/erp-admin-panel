# Screen to backend matrix

> **Update, end of round 2:** the gaps listed below for Faculty, Calendar, Library, Inventory, Expense, Transport, Structure (rename), Fees, Receipts, Activity, Parent Links, Accounts, Notifications, Documents, Reports and Settings have been closed; see `docs/IMPLEMENTATION_REPORT.md`. Those screens now use `listPage` (server paging) and the RPCs `save_expense`, `void_expense`, `save_catalog_record`, `delete_catalog_record`, `save_faculty_profile`, `set_teacher_sections`, `set_teacher_archived`, `rename_class`, `rename_section`, `link_parent_student`, `save_school_policy`. Still open: Transport student assignment, Timetable/Structure duplication, Exams, Assignments and Materials are read-only by design.

Source: `src/App.tsx`, `src/api.ts` and `src/pages/*.tsx`. The api-function and table columns were extracted from the code. The "Gaps" column combines the 2026-12 audit with that extraction; gaps not re-checked line by line are marked as audit findings in the Phase 5 task for each screen. Items marked *(planned)* are scheduled in the master plan.

| Route | Page | api.ts functions | Tables / RPCs | Gaps |
| --- | --- | --- | --- | --- |
| `/login` | Login | (auth.tsx) | `auth`, `profiles` | Email/password only; Google OAuth and TOTP *(planned)* |
| `/` | Dashboard | listAttendance, listFeeRecords, listLeaves, listNotices, listStudents, reviewLeave | attendance, fee_records, leave_requests, notices, students; RPC `decide_leave` | Leave action errors are silent; no success feedback |
| `/modules` | Modules | none | none | None |
| `/attendance` | Attendance | listClasses, listSections, listStudents, listAttendanceFor, listSectionAttendance, saveAttendance | attendance; RPC `save_roll_call` | Date-switch prefill guard; read errors swallowed; five inert sub-tabs |
| `/approvals` | Leaves | listLeaves, reviewLeave | leave_requests; RPC `decide_leave` | None known |
| `/structure` | Structure | list/save/delete for classes, sections, subjects, timetables | classes, sections, subjects, timetables | No update path; deletes unconfirmed; slug ids can overwrite |
| `/timetable` | Timetable | listTimetables | timetables | Duplicates Structure; read-only |
| `/assignments` | Assignments | listAssignments | assignments | Read-only by design |
| `/exams` | Exams | listExams, listMarks, listStudents | exams, marks | Read-only by design |
| `/materials` | Materials | listStudyMaterials | study_materials | Read-only |
| `/calendar` | Calendar | listEvents, saveEvent | events | No delete |
| `/fees` | Fees | listFeeRecords, updateFeeRecord | fee_records (trigger `protect_fee_payments`) | No pagination |
| `/counter-billing` | CounterBilling | listFeeRecords, listOfflineReceipts, recordOfflinePayment, clearOfflinePayment | offline_fee_receipts; RPCs `record_offline_payment`, `clear_offline_payment` | Settle errors shown poorly; no receipt print |
| `/receipts` | Receipts | listFeeReceipts, listFeeRecords, listRazorpayOrders | `fee_payment_receipts`, `razorpay_orders`, fee_records | Shows **online** (Razorpay) receipts. The offline ledger is in Counter Billing. Older docs say otherwise. |
| `/next-year-fees` | NextYearFees | copyFeeStructure, listFeeDrafts, adjustFeeDraft, feeDraftPreview, feePublicationStatus, approveFeePublication, revokeFeePublication, publishFeeStructure, listSessions | fee_structure_drafts, fee_publication_approvals; RPCs of the same names | No draft delete |
| `/expense` | Expense | listExpenses, addExpense, removeExpense | expenses | No edit |
| `/scholarship` | Scholarship | listFeeRecords, updateFeeRecord | fee_records | None known |
| `/admissions` | Admissions | enrollStudent, updateStudent, removeStudent, listStudents, listClasses, listSections | students; RPC `enroll_student` | No application workflow, documents, history *(Phase 4)* |
| `/faculty` | Faculty | listTeachers, updateTeacher, listSectionTeachers, listClasses, listSections | teachers, section_teachers | No create or archive |
| `/parent-links` | ParentLinks | listParentLinks, listParentProfiles, listStudents | parent_student_links | Read-only; no create path anywhere *(planned)* |
| `/pta` | Pta | list/save/remove for members and meetings | pta_members, pta_meetings | None known |
| `/notices` | Notices | saveNotice, listNotices, listClasses, listSections | notices; RPC `write_notice` | Push delivery not verified |
| `/notifications` | Notifications | listNotifications, listStaffProfiles | notifications | No mark-read UI (base grants `UPDATE(is_read)`) |
| `/library` | Library | listLibraryBooks, saveLibraryBook | library_books | No delete |
| `/inventory` | Inventory | listInventory, saveInventoryAsset | inventory | No delete |
| `/transport` | Transport | listTransportRoutes | transport_routes | Read-only |
| `/documents` | Documents | listFileMetadata, listStaffProfiles | file_metadata | No upload or download |
| `/school` | School | getSchool, listClasses, listSections, listStudents, listTeachers | schools, classes, sections, students, teachers | Read-only summary |
| `/reports` | Reports | list* for attendance, fees, marks, exams, assignments, students | several | No export, no date range |
| `/accounts` | Accounts | adminCreateAccount, adminResetPassword, adminSetActive, listStaffProfiles | Edge Function `admin-accounts` | No reactivation UI; form omits `studentId`, `sectionIds`, teacher fields |
| `/activity` | Activity | listAuditLogs | audit_logs | No filters |
| `/settings` | Settings | getSchool, getSchoolProfile, saveSchoolProfile, listSessions, updateSessionDates | school_profile, academic_sessions | No policy editor *(planned)* |

## Backend objects with no screen

None of the `api.ts` exports is unused apart from the ones listed above as gaps. `feeDraftPreview` is now used by the publish/approve dialogs.
