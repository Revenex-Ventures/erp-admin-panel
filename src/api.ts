import { reportRows } from './lib/reportRows';
import { supabase } from './supabase';
import type { Expense, ExpensePayload, RecordRevision, TeacherPayload, PtaMember, PtaMeeting, SchoolPolicy, SchoolProfile,
  AdmissionAllocation, AdmissionApplication, AdmissionDocCategory, AdmissionDocument, AdmissionDuplicate, AdmissionEvent, AdmissionPayload,
  AdminAccountResult, Assignment, AttendanceRow, AttendanceStatus, AuditLog, CreateAccountInput, ErpNotification, Exam,
  FeeReceipt, FeeRecord, FileMeta, InventoryAsset, Klass, LeaveRequest, LibraryBook, MarkRow, Notice,
  NoticeAudience, NoticeCategory, ParentStudentLink, Profile, RazorpayOrder, School, SchoolEvent, SchoolOnboardingInput,
  SchoolOnboardingRequest, SchoolOnboardingResult, Section, SectionTeacher,
  Student, StudyMaterial, Subject, Teacher, Timetable, TransportAllocation, TransportPayload, TransportRoute,
  TransportRouteCrew, TransportStaff, TransportStaffPayload, TransportVehicle, TransportVehiclePayload,
} from './types';

// Every query is scoped by RLS to the caller's school/session; the filters below
// mirror that scoping so results stay predictable and cheap.

export interface Ctx { schoolId: string; sessionId: string; }

export type RefundStatus = 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'SUBMITTING' | 'PENDING' | 'PROCESSED' | 'FAILED';
export interface FeeRefund {
  id: string;
  amount: number;
  reason: string;
  status: RefundStatus;
  requested_by: string;
  approved_by: string | null;
  created_at: string;
}

export async function listReceiptRefunds(ctx: Ctx, receiptId: string, page: number, pageSize: number): Promise<FeeRefund[]> {
  const { data, error } = await scoped('fee_refunds', ctx).eq('receipt_id', receiptId)
    .order('created_at', { ascending: false }).order('id', { ascending: false })
    .range(page * pageSize, (page + 1) * pageSize - 1);
  if (error) throw error;
  return (data ?? []) as FeeRefund[];
}

export async function requestFeeRefund(receiptId: string, amount: number, reason: string, requestId: string) {
  const { error } = await supabase.rpc('request_fee_refund', {
    p_receipt_id: receiptId, p_amount: amount, p_reason: reason, p_request_id: requestId,
  });
  if (error) throw error;
}

export async function reviewFeeRefund(refundId: string, approve: boolean) {
  const { error } = await supabase.rpc('review_fee_refund', { p_refund_id: refundId, p_approve: approve });
  if (error) throw error;
}

export async function runFeeRefund(refundId: string, action: 'execute' | 'status') {
  const { data, error } = await supabase.functions.invoke('payment-refunds', {
    body: { reference: refundId, action },
  });
  if (error) {
    const response = 'context' in error ? error.context : null;
    const details = response instanceof Response ? await response.json().catch(() => null) : null;
    throw new Error(details?.error ?? error.message);
  }
  if (data?.reference !== refundId || typeof data?.status !== 'string') {
    throw new Error('The refund outcome could not be confirmed. Refresh the existing reference.');
  }
}

export interface PaymentException {
  reference: string;
  fee_id: string;
  status: string;
  amount: number;
  created_at: string;
  issue: 'PAID_WITHOUT_RECEIPT' | 'UNBOUND_PROVIDER_ORDER' | 'PROVIDER_STATUS_REQUIRED';
}

export async function paymentExceptions(limit: number): Promise<PaymentException[]> {
  const { data, error } = await supabase.rpc('payment_reconciliation_report', { p_limit: limit });
  if (error) throw error;
  if (!Array.isArray(data)) throw new Error('The reconciliation report was unavailable.');
  return data as PaymentException[];
}

function scoped(table: string, ctx: Ctx) {
  return supabase.from(table).select('*').eq('school_id', ctx.schoolId).eq('session_id', ctx.sessionId);
}

export async function listClasses(ctx: Ctx): Promise<Klass[]> {
  const { data, error } = await scoped('classes', ctx).order('grade');
  if (error) throw error;
  return (data ?? []) as Klass[];
}

export async function listSections(ctx: Ctx): Promise<Section[]> {
  const { data, error } = await scoped('sections', ctx).order('id');
  if (error) throw error;
  return (data ?? []) as Section[];
}

export async function listSubjects(ctx: Ctx): Promise<Subject[]> {
  const { data, error } = await scoped('subjects', ctx).order('name');
  if (error) throw error;
  return (data ?? []) as Subject[];
}

export async function listStudents(ctx: Ctx): Promise<Student[]> {
  const { data, error } = await scoped('students', ctx).order('id').limit(2000);
  if (error) throw error;
  return (data ?? []) as Student[];
}

export async function listTeachers(ctx: Ctx): Promise<Teacher[]> {
  const { data, error } = await scoped('teachers', ctx).order('id').limit(1000);
  if (error) throw error;
  return (data ?? []) as Teacher[];
}

export async function listStaffProfiles(ctx: Ctx): Promise<Profile[]> {
  const { data, error } = await scoped('profiles', ctx)
    .in('role', ['PRINCIPAL', 'ADMIN', 'ACCOUNTANT', 'TEACHER', 'CLASS_TEACHER', 'TRANSPORT_MANAGER', 'LIBRARIAN', 'PARENT', 'STUDENT'])
    .order('name').limit(1000);
  if (error) throw error;
  return (data ?? []) as Profile[];
}

export async function listFeeRecords(ctx: Ctx): Promise<FeeRecord[]> {
  const { data, error } = await scoped('fee_records', ctx).order('id').limit(2000);
  if (error) throw error;
  return (data ?? []) as FeeRecord[];
}

export async function listNotices(ctx: Ctx): Promise<Notice[]> {
  const { data, error } = await scoped('notices', ctx).order('id').limit(500);
  if (error) throw error;
  return (data ?? []) as Notice[];
}

export async function listLeaves(ctx: Ctx): Promise<LeaveRequest[]> {
  const { data, error } = await scoped('leave_requests', ctx).order('id').limit(500);
  if (error) throw error;
  return (data ?? []) as LeaveRequest[];
}

export async function listAttendance(ctx: Ctx): Promise<AttendanceRow[]> {
  const { data, error } = await scoped('attendance', ctx).limit(5000);
  if (error) throw error;
  return (data ?? []) as AttendanceRow[];
}

// Roll-call slot shared with the Android app; admin marking lands in the same
// daily record a class teacher would produce.
export const ATTENDANCE_SLOT = 'Morning Roll Call';

// Today's calendar date in the school's timezone. The attendance RPC only
// accepts this date; historical corrections need the reviewed workflow.
export function istTodayIso(): string {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

export interface AttendanceEntry {
  studentId: string;
  status: AttendanceStatus;
  expectedVersion: number;
  remark?: string;
}

export async function listAttendanceFor(ctx: Ctx, sectionId: string, dateIso: string): Promise<AttendanceRow[]> {
  // record_date is the schema's canonical day (generated from attendance_date),
  // so legacy date labels still resolve to the same roll call.
  const { data, error } = await scoped('attendance', ctx)
    .eq('section_id', sectionId).eq('record_date', dateIso).eq('session_slot', ATTENDANCE_SLOT);
  if (error) throw error;
  return (data ?? []) as AttendanceRow[];
}

// Library / inventory / events: the app's own RLS lets staff insert and update
// (no delete grant exists, so the panel offers add/edit only, never delete).
export async function listSectionAttendance(ctx: Ctx, sectionId: string): Promise<AttendanceRow[]> {
  const { data, error } = await scoped('attendance', ctx).eq('section_id', sectionId).limit(5000);
  if (error) throw error;
  return (data ?? []) as AttendanceRow[];
}

// The Android schema revokes direct attendance writes (migration 17). Every
// roll call goes through save_roll_call, which validates the roster, enforces
// today's date and applies each student's optimistic version.
export async function saveAttendance(
  sectionId: string,
  dateIso: string,
  entries: AttendanceEntry[],
): Promise<AttendanceRow[]> {
  if (!entries.length) return [];
  const { data, error } = await supabase.rpc('save_roll_call', {
    p_section: sectionId,
    p_date: dateIso,
    p_slot: ATTENDANCE_SLOT,
    p_entries: entries.map(({ studentId, status, expectedVersion, remark }) => ({
      student_id: studentId,
      status,
      expected_version: expectedVersion,
      remark: remark ?? '',
    })),
  });
  if (error) throw error;
  return (data ?? []) as AttendanceRow[];
}

export async function listMarks(ctx: Ctx): Promise<MarkRow[]> {
  const { data, error } = await scoped('marks', ctx).limit(5000);
  if (error) throw error;
  return (data ?? []) as MarkRow[];
}

export async function listAssignments(ctx: Ctx): Promise<Assignment[]> {
  const { data, error } = await scoped('assignments', ctx).limit(1000);
  if (error) throw error;
  return (data ?? []) as Assignment[];
}

export async function listExams(ctx: Ctx): Promise<Exam[]> {
  const { data, error } = await scoped('exams', ctx).limit(1000);
  if (error) throw error;
  return (data ?? []) as Exam[];
}

export async function listTimetables(ctx: Ctx): Promise<Timetable[]> {
  const { data, error } = await scoped('timetables', ctx).limit(2000);
  if (error) throw error;
  return (data ?? []) as Timetable[];
}

export async function listAuditLogs(ctx: Ctx, limit = 300): Promise<AuditLog[]> {
  const { data, error } = await scoped('audit_logs', ctx).order('created_at', { ascending: false }).limit(limit);
  if (error) throw error;
  return (data ?? []) as AuditLog[];
}

export async function listSectionTeachers(ctx: Ctx): Promise<SectionTeacher[]> {
  const { data, error } = await scoped('section_teachers', ctx).limit(1000);
  if (error) throw error;
  return (data ?? []) as SectionTeacher[];
}

// ---- writes (enabled by supabase/migrations/202611180009_admin_panel.sql) ----

export async function enrollStudent(sectionId: string, studentId: string, payload: Record<string, unknown>, feeAmountPaise: number) {
  const { error } = await supabase.rpc('enroll_student', {
    p_id: studentId, p_section: sectionId, p_payload: payload, p_fee_amount: feeAmountPaise,
  });
  if (error) throw error;
}

export async function updateStudent(student: Student, payload: Student['payload']) {
  const { error } = await supabase.from('students').update({ payload }).eq('id', student.id)
    .eq('school_id', student.school_id).eq('session_id', student.session_id);
  if (error) throw error;
}

export async function removeStudent(student: Student) {
  const { error } = await supabase.from('students').delete().eq('id', student.id)
    .eq('school_id', student.school_id).eq('session_id', student.session_id);
  if (error) throw error;
}

export async function saveClass(ctx: Ctx, id: string, grade: string) {
  const { error } = await supabase.from('classes').upsert({ id, school_id: ctx.schoolId, session_id: ctx.sessionId, grade });
  if (error) throw error;
}

export async function deleteClass(ctx: Ctx, id: string) {
  const { error } = await supabase.from('classes').delete().eq('id', id)
    .eq('school_id', ctx.schoolId).eq('session_id', ctx.sessionId);
  if (error) throw error;
}

export async function saveSection(ctx: Ctx, id: string, classId: string, division: string) {
  const { error } = await supabase.from('sections').upsert({ id, school_id: ctx.schoolId, session_id: ctx.sessionId, class_id: classId, division });
  if (error) throw error;
}

export async function deleteSection(ctx: Ctx, id: string) {
  const { error } = await supabase.from('sections').delete().eq('id', id)
    .eq('school_id', ctx.schoolId).eq('session_id', ctx.sessionId);
  if (error) throw error;
}

export async function saveSubject(ctx: Ctx, id: string, name: string) {
  const { error } = await supabase.from('subjects').upsert({ id, school_id: ctx.schoolId, session_id: ctx.sessionId, name });
  if (error) throw error;
}

export async function deleteSubject(ctx: Ctx, id: string) {
  const { error } = await supabase.from('subjects').delete().eq('id', id)
    .eq('school_id', ctx.schoolId).eq('session_id', ctx.sessionId);
  if (error) throw error;
}

export async function renameSubject(ctx: Ctx, id: string, name: string) {
  const { error } = await supabase.from('subjects').update({ name }).eq('id', id)
    .eq('school_id', ctx.schoolId).eq('session_id', ctx.sessionId);
  if (error) throw error;
}

export async function saveTimetableSlot(ctx: Ctx, slot: Timetable, editing: boolean) {
  const row = { id: slot.id, school_id: ctx.schoolId, session_id: ctx.sessionId, section_id: slot.section_id, payload: slot.payload };
  const query = editing
    ? supabase.from('timetables').update({ payload: row.payload }).eq('id', row.id)
        .eq('school_id', ctx.schoolId).eq('session_id', ctx.sessionId).eq('section_id', row.section_id)
    : supabase.from('timetables').insert(row);
  const { error } = await query.select('id').single();
  if (error) throw error;
}

export async function deleteTimetableSlot(ctx: Ctx, id: string) {
  const { error } = await supabase.from('timetables').delete().eq('id', id)
    .eq('school_id', ctx.schoolId).eq('session_id', ctx.sessionId).select('id').single();
  if (error) throw error;
}

// Fee edits never touch paidAmount or transactions: erp_private.protect_fee_payments()
// rejects those changes and online payments remain the only source of payment truth.
export async function updateFeeRecord(rec: FeeRecord, payload: FeeRecord['payload']) {
  const { error } = await supabase.from('fee_records').update({ payload }).eq('id', rec.id)
    .eq('school_id', rec.school_id).eq('session_id', rec.session_id);
  if (error) throw error;
}

export interface NoticeInput {
  id: string;
  title: string;
  content: string;
  category: NoticeCategory;
  audience: NoticeAudience;
  sectionId: string | null;
  expectedVersion: number;
  isImportant?: boolean;
}

// Android migration 18 revokes direct notice writes. write_notice rebuilds the
// payload (author, date, target class), enforces the audience vocabulary and
// applies the loaded version so a stale edit cannot overwrite a newer notice.
export async function saveNotice(input: NoticeInput): Promise<Notice> {
  const { data, error } = await supabase.rpc('write_notice', {
    p_id: input.id,
    p_payload: {
      title: input.title,
      content: input.content,
      category: input.category,
      isImportant: input.isImportant ?? false,
    },
    p_audience: input.audience,
    p_section: input.audience === 'Class' ? input.sectionId : null,
    p_expected_version: input.expectedVersion,
  });
  if (error) throw error;
  return data as Notice;
}

// decide_leave is the single audited path; its UPDATE trigger writes exactly
// one audit row per decision.
export async function reviewLeave(leaveId: string, status: 'APPROVED' | 'REJECTED', remark: string) {
  const { error } = await supabase.rpc('decide_leave', { p_id: leaveId, p_status: status, p_remark: remark });
  if (error) throw error;
}



// ---- next year fees (enabled by supabase/migrations/202611180011_next_year_fees.sql) ----

export interface AcademicSession {
  id: string;
  school_id: string;
  name: string;
  starts_on?: string | null;
  ends_on?: string | null;
}

export async function listSessions(schoolId: string): Promise<AcademicSession[]> {
  const { data, error } = await supabase.from('academic_sessions').select('*').eq('school_id', schoolId).order('id');
  if (error) throw error;
  return (data ?? []) as AcademicSession[];
}

// Drafts are NOT fee_records: nothing becomes a real obligation until the
// separate publish action runs. Cross-session access goes through staff-only
// RPCs because the table policies scope direct reads to the caller's session.
export interface FeeDraft {
  id: string;
  school_id: string;
  session_id: string;
  student_id: string;
  payload: {
    studentId: string; studentName: string; classGrade: string; division: string;
    tuitionFee: number; examFee: number; transportFee: number; labLibraryFee: number;
    discountScholarship: number; totalFee: number; dueDate: string;
    priorDiscountScholarship?: number;
  };
  status: 'DRAFT' | 'PUBLISHED';
  created_by: string;
  created_at: string;
  published_at: string | null;
}

export async function listFeeDrafts(sessionId: string): Promise<FeeDraft[]> {
  const { data, error } = await supabase.rpc('list_fee_drafts', { p_session: sessionId });
  if (error) throw error;
  return (data ?? []) as FeeDraft[];
}

export async function copyFeeStructure(targetSessionId: string): Promise<{ copied: number; skipped: number; target: string }> {
  const { data, error } = await supabase.rpc('copy_fee_structure', { p_target_session: targetSessionId });
  if (error) throw error;
  return data as { copied: number; skipped: number; target: string };
}

export async function adjustFeeDraft(draftId: string, patch: Record<string, number | string>) {
  const { error } = await supabase.rpc('adjust_fee_draft', { p_draft: draftId, p_patch: patch });
  if (error) throw error;
}

export async function feeDraftPreview(sessionId: string): Promise<{ total: number; eligible: number; unmapped: string[] }> {
  const { data, error } = await supabase.rpc('fee_draft_preview', { p_session: sessionId });
  if (error) throw error;
  return data as { total: number; eligible: number; unmapped: string[] };
}

export interface FeePublicationStatus {
  approved: boolean;
  session: string;
  approval_id?: string;
  approved_at?: string;
  expires_at?: string;
  approved_by?: string;
  note?: string;
}

// Publishing is enforced server-side: the RPC refuses unless an unexpired,
// unused approval exists for the session (migration 202612010019). Approvals
// last 24 hours and are consumed by one publish.
export async function feePublicationStatus(sessionId: string): Promise<FeePublicationStatus> {
  const { data, error } = await supabase.rpc('fee_publication_status', { p_session: sessionId });
  if (error) throw error;
  return data as FeePublicationStatus;
}

export async function approveFeePublication(sessionId: string, note = ''): Promise<{ approval_id: string; session: string; expires_at: string; drafts: number }> {
  const { data, error } = await supabase.rpc('approve_fee_publication', { p_session: sessionId, p_note: note });
  if (error) throw error;
  return data as { approval_id: string; session: string; expires_at: string; drafts: number };
}

export async function revokeFeePublication(sessionId: string): Promise<void> {
  const { error } = await supabase.rpc('revoke_fee_publication', { p_session: sessionId });
  if (error) throw error;
}

// Creates real fee obligations for students enrolled in the target session.
// Needs a current approval (see approveFeePublication); the database refuses otherwise.
export async function publishFeeStructure(sessionId: string): Promise<{ published: number; skipped: number; unmapped: string[]; session: string; approval_id?: string }> {
  const { data, error } = await supabase.rpc('publish_fee_structure', { p_session: sessionId });
  if (error) throw error;
  return data as { published: number; skipped: number; unmapped: string[]; session: string; approval_id?: string };
}

// ---- counter billing (enabled by supabase/migrations/202611180010_counter_payments.sql) ----

export interface OfflineReceipt {
  id: string;
  school_id: string;
  session_id: string;
  fee_id: string;
  receipt_no: string;
  amount: number;
  method: 'CASH' | 'CHEQUE';
  status: 'PENDING_CLEARANCE' | 'CLEARED' | 'BOUNCED';
  cheque: { number?: string; bank?: string; date?: string } | null;
  note: string;
  received_by: string;
  created_at: string;
  settled_at: string | null;
}

export async function listExpenses(ctx: Ctx): Promise<Expense[]> {
  const { data, error } = await scoped('expenses', ctx).order('id').limit(2000);
  if (error) throw new Error(error.message);
  return (data ?? []) as Expense[];
}

export async function listOfflineReceipts(ctx: Ctx): Promise<OfflineReceipt[]> {
  const { data, error } = await scoped('offline_fee_receipts', ctx).order('created_at', { ascending: false }).limit(200);
  if (error) throw error;
  return (data ?? []) as OfflineReceipt[];
}

export interface CounterReceiptResult {
  receipt_no: string;
  amount: number;
  method: string;
  status: 'PENDING_CLEARANCE' | 'CLEARED';
  fee_id: string;
  student: string;
  paid: number;
  balance: number;
  duplicate: boolean;
}

// The only write path for offline money: one RPC records the receipt, updates
// the fee ledger and writes the audit row in a single transaction.
export async function recordOfflinePayment(
  feeId: string,
  amountPaise: number,
  method: 'CASH' | 'CHEQUE',
  cheque: { number: string; bank: string; date: string } | null,
  note: string,
  clientId: string,
): Promise<CounterReceiptResult> {
  const { data, error } = await supabase.rpc('record_offline_payment', {
    p_fee_id: feeId, p_amount: amountPaise, p_method: method, p_cheque: cheque, p_note: note, p_client_id: clientId,
  });
  if (error) throw error;
  return data as CounterReceiptResult;
}

// Settle a pending cheque: CLEARED credits the ledger, BOUNCED never does.
export async function clearOfflinePayment(receiptId: string, outcome: 'CLEARED' | 'BOUNCED') {
  const { error } = await supabase.rpc('clear_offline_payment', { p_receipt: receiptId, p_outcome: outcome });
  if (error) throw error;
}

// ---- admin-accounts edge function ----
// Wire format matches supabase/functions/admin-accounts/core.mjs (snake_case,
// {message} on error, {user_id, temporary_password} on success).

interface FnResponse {
  authority?: AdminAccountResult['authority'];
  cases?: AdminAccountResult['cases'];
  state?: AdminAccountResult['state'];
  message?: string;
  user_id?: string;
  temporary_password?: string;
  removed_factors?: number;
  invited?: boolean;
  loginId?: string;
  login_id?: string;
  accounts?: unknown[];
}

async function callAdminAccounts(body: Record<string, unknown>): Promise<AdminAccountResult> {
  const { data, error } = await supabase.functions.invoke('admin-accounts', { body });
  if (error) {
    // Non-2xx: the function's JSON {message} lives on the error's response context.
    let message = error.message;
    const ctx = (error as { context?: Response }).context;
    if (ctx) {
      try {
        const parsed = (await ctx.json()) as FnResponse;
        if (parsed?.message) message = parsed.message;
      } catch { /* keep the generic message */ }
    }
    return { ok: false, error: message };
  }
  const parsed = (data ?? null) as FnResponse | null;
  return { ok: true, userId: parsed?.user_id, temporaryPassword: parsed?.temporary_password, removedFactors: parsed?.removed_factors, invited: parsed?.invited, loginId: parsed?.login_id,
    authority: parsed?.authority, cases: parsed?.cases, state: parsed?.state };
}

export function adminCreateAccount(input: CreateAccountInput, method: 'create' | 'invite' = 'create') {
  const body: Record<string, unknown> = {
    action: method,
    role: input.role,
    name: input.name,
    email: input.email,
  };
  if (method === 'create' && input.password) body.password = input.password;
  if (input.role === 'PARENT' && input.studentId) body.student_ids = [input.studentId];
  if (input.role === 'STUDENT' && input.studentId) body.student_id = input.studentId;
  if (input.role === 'TEACHER' || input.role === 'CLASS_TEACHER') {
    body.teacher = {
      department: input.department ?? '',
      designation: input.designation ?? 'Teacher',
      qualification: input.qualification ?? '',
      phone: input.phone ?? '',
      subjects: input.subjects ?? [],
    };
    if (input.sectionIds?.length) body.section_ids = input.sectionIds;
  }
  return callAdminAccounts(body);
}
export function adminResendInvitation(userId: string) { return callAdminAccounts({ action: 'resend_invitation', user_id: userId }); }
export function adminResetPassword(userId: string) { return callAdminAccounts({ action: 'reset_password', user_id: userId }); }
export function listPrincipalRecoveryCases() { return callAdminAccounts({ action: 'recovery_list' }); }
export function startPrincipalRecovery(userId: string, evidenceRef: string) {
  return callAdminAccounts({ action: 'recovery_start', user_id: userId, evidence_ref: evidenceRef, attested: true });
}
export function decidePrincipalRecovery(caseId: string, approve: boolean) {
  return callAdminAccounts({ action: approve ? 'recovery_approve' : 'recovery_reject', case_id: caseId, ...(approve ? { attested: true } : {}) });
}
export function adminResetMfa(userId: string) { return callAdminAccounts({ action: 'reset_mfa', user_id: userId }); }
export function adminSetActive(userId: string, active: boolean) { return callAdminAccounts({ action: 'set_active', user_id: userId, active }); }

export async function listEvents(ctx: Ctx): Promise<SchoolEvent[]> {
  const { data, error } = await scoped('events', ctx).order('id').limit(500);
  if (error) throw error;
  return (data ?? []) as SchoolEvent[];
}

export async function listStudyMaterials(ctx: Ctx): Promise<StudyMaterial[]> {
  const { data, error } = await scoped('study_materials', ctx).order('id').limit(500);
  if (error) throw error;
  return (data ?? []) as StudyMaterial[];
}

export async function markNotificationRead(id: string, recipientId: string): Promise<void> {
  const { error } = await supabase.from('notifications').update({ is_read: true }).eq('id', id).eq('recipient_id', recipientId);
  if (error) throw error;
}

// Only the signed-in recipient's own rows can change (RLS plus column grant on is_read).
export async function markAllNotificationsRead(recipientId: string): Promise<void> {
  const { error } = await supabase.from('notifications').update({ is_read: true }).eq('recipient_id', recipientId).eq('is_read', false);
  if (error) throw error;
}

export async function listNotifications(ctx: Ctx): Promise<ErpNotification[]> {
  const { data, error } = await scoped('notifications', ctx).order('created_at').limit(500);
  if (error) throw error;
  return (data ?? []) as ErpNotification[];
}

export async function listRazorpayOrders(ctx: Ctx): Promise<RazorpayOrder[]> {
  const { data, error } = await scoped('razorpay_orders', ctx).order('created_at').limit(500);
  if (error) throw error;
  return (data ?? []) as RazorpayOrder[];
}

export async function listFeeReceipts(ctx: Ctx): Promise<FeeReceipt[]> {
  const { data, error } = await scoped('fee_payment_receipts', ctx).order('created_at').limit(500);
  if (error) throw error;
  return (data ?? []) as FeeReceipt[];
}

export async function listFileMetadata(ctx: Ctx): Promise<FileMeta[]> {
  const { data, error } = await scoped('file_metadata', ctx).order('name').limit(500);
  if (error) throw error;
  return (data ?? []) as FileMeta[];
}

export async function listParentLinks(ctx: Ctx): Promise<ParentStudentLink[]> {
  const { data, error } = await scoped('parent_student_links', ctx).order('id').limit(1000);
  if (error) throw error;
  return (data ?? []) as ParentStudentLink[];
}

// ---- proposed operator-reviewed school onboarding ----
// RLS limits reads to the caller's own request; the review/activation steps are
// service-only operator actions (scripts/provision-school.mjs), never client calls.
export async function mySchoolOnboardingRequest(): Promise<SchoolOnboardingRequest | null> {
  const { data, error } = await supabase.from('school_onboarding_requests').select('*').limit(1);
  if (error) throw error;
  return (data?.[0] as SchoolOnboardingRequest | undefined) ?? null;
}

export async function submitSchoolOnboarding(input: SchoolOnboardingInput): Promise<SchoolOnboardingResult> {
  const { data, error } = await supabase.rpc('submit_school_onboarding', {
    p_school_id: input.schoolId, p_school_name: input.schoolName,
    p_session_id: input.sessionId, p_session_name: input.sessionName,
    p_principal_name: input.principalName, p_ownership_evidence: input.ownershipEvidence,
  });
  if (error) throw error;
  return data as SchoolOnboardingResult;
}

export async function listStudentParentLinks(ctx: Ctx, studentId: string): Promise<ParentStudentLink[]> {
  const { data, error } = await scoped('parent_student_links', ctx).eq('student_id', studentId).order('id').limit(50);
  if (error) throw error;
  return (data ?? []) as ParentStudentLink[];
}

export async function linkParentStudent(parentId: string, studentId: string): Promise<{ id: string; created: boolean }> {
  const { data, error } = await supabase.rpc('link_parent_student', { p_parent: parentId, p_student: studentId });
  if (error) throw error;
  return data as { id: string; created: boolean };
}

export async function unlinkParentStudent(linkId: string): Promise<void> {
  const { error } = await supabase.rpc('unlink_parent_student', { p_link: linkId });
  if (error) throw error;
}

export async function listParentProfiles(ctx: Ctx): Promise<Profile[]> {
  const { data, error } = await scoped('profiles', ctx).eq('role', 'PARENT').order('name').limit(1000);
  if (error) throw error;
  return (data ?? []) as Profile[];
}

export async function listInventory(ctx: Ctx): Promise<InventoryAsset[]> {
  const { data, error } = await scoped('inventory', ctx).order('id').limit(500);
  if (error) throw error;
  return (data ?? []) as InventoryAsset[];
}

export async function listTransportRoutes(ctx: Ctx): Promise<TransportRoute[]> {
  const { data, error } = await scoped('transport_routes', ctx).order('id').limit(500);
  if (error) throw error;
  return (data ?? []) as TransportRoute[];
}

export async function listLibraryBooks(ctx: Ctx): Promise<LibraryBook[]> {
  const { data, error } = await scoped('library_books', ctx).order('id').limit(500);
  if (error) throw error;
  return (data ?? []) as LibraryBook[];
}

export async function getSchool(schoolId: string): Promise<School | null> {
  const { data, error } = await supabase.from('schools').select('*').eq('id', schoolId).limit(1);
  if (error) throw error;
  return (data?.[0] ?? null) as School | null;
}

export async function getSchoolProfile(schoolId: string): Promise<SchoolProfile | null> {
  const { data, error } = await supabase.from('school_profile').select('*').eq('school_id', schoolId).limit(1);
  if (error) throw error;
  return (data?.[0] ?? null) as SchoolProfile | null;
}

// Merges into the stored payload so editing contact details never drops the
// admissions policy (or any other key) kept in the same record.
export async function saveSchoolProfile(schoolId: string, payload: SchoolProfile['payload']) {
  const current = await getSchoolProfile(schoolId);
  const { error } = await supabase.from('school_profile').upsert({ school_id: schoolId, payload: { ...(current?.payload ?? {}), ...payload } });
  if (error) throw error;
}

export async function saveSchoolPolicy(policy: SchoolPolicy): Promise<Required<SchoolPolicy>> {
  const { data, error } = await supabase.rpc('save_school_policy', { p_policy: policy });
  if (error) throw error;
  return data as Required<SchoolPolicy>;
}

export async function updateSessionDates(schoolId: string, sessionId: string, startsOn: string, endsOn: string) {
  const { error } = await supabase.from('academic_sessions').update({ starts_on: startsOn || null, ends_on: endsOn || null }).eq('school_id', schoolId).eq('id', sessionId);
  if (error) throw error;
}

export async function listPtaMembers(ctx: Ctx): Promise<PtaMember[]> {
  const { data, error } = await scoped('pta_members', ctx).order('id').limit(500);
  if (error) throw error;
  return (data ?? []) as PtaMember[];
}

export async function savePtaMember(member: PtaMember) {
  const { error } = await supabase.from('pta_members').upsert(member);
  if (error) throw error;
}

export async function removePtaMember(ctx: Ctx, id: string) {
  const { error } = await supabase.from('pta_members').delete().eq('id', id).eq('school_id', ctx.schoolId).eq('session_id', ctx.sessionId);
  if (error) throw error;
}

export async function listPtaMeetings(ctx: Ctx): Promise<PtaMeeting[]> {
  const { data, error } = await scoped('pta_meetings', ctx).order('id').limit(500);
  if (error) throw error;
  return (data ?? []) as PtaMeeting[];
}

export async function savePtaMeeting(meeting: PtaMeeting) {
  const { error } = await supabase.from('pta_meetings').upsert(meeting);
  if (error) throw error;
}

export async function removePtaMeeting(ctx: Ctx, id: string) {
  const { error } = await supabase.from('pta_meetings').delete().eq('id', id).eq('school_id', ctx.schoolId).eq('session_id', ctx.sessionId);
  if (error) throw error;
}

// ---- admissions workflow (supabase/migrations/202612010021_admissions.sql) ----
// Clients may only read these tables; every change goes through an RPC. A stale
// `version` raises SQLSTATE PT409 (HTTP 409, "changed by someone else").

export const DOCUMENT_BUCKET = 'erp-documents';
export const DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;
export const DOCUMENT_TYPES: Record<string, string> = {
  'application/pdf': 'PDF',
  'image/jpeg': 'JPEG',
  'image/png': 'PNG',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'DOCX',
};

export async function listAdmissions(ctx: Ctx): Promise<AdmissionApplication[]> {
  const { data, error } = await scoped('admission_applications', ctx).order('created_at', { ascending: false }).limit(1000);
  if (error) throw error;
  return (data ?? []) as AdmissionApplication[];
}

export async function listEnrolledDocuments(ctx: Ctx, studentId: string) {
  const { data, error } = await scoped('admission_applications', ctx)
    .eq('student_id', studentId).eq('status', 'ENROLLED');
  if (error) throw error;
  const applications = (data ?? []) as AdmissionApplication[];
  return (await Promise.all(applications.map(a => listAdmissionDocuments(ctx, a.id)))).flat();
}

export async function listAdmissionDocuments(ctx: Ctx, applicationId: string): Promise<(AdmissionDocument & { file?: FileMeta })[]> {
  const { data, error } = await scoped('admission_documents', ctx).eq('application_id', applicationId).order('created_at');
  if (error) throw error;
  const docs = (data ?? []) as AdmissionDocument[];
  if (docs.length === 0) return [];
  const { data: files, error: fileError } = await scoped('file_metadata', ctx).in('id', docs.map((d) => d.file_id));
  if (fileError) throw fileError;
  const byId = new Map(((files ?? []) as FileMeta[]).map((f) => [f.id, f]));
  return docs.map((d) => ({ ...d, file: byId.get(d.file_id) }));
}

export async function listAdmissionHistory(ctx: Ctx, applicationId: string): Promise<AdmissionEvent[]> {
  const { data, error } = await scoped('admission_status_events', ctx).eq('application_id', applicationId).order('id');
  if (error) throw error;
  return (data ?? []) as AdmissionEvent[];
}

export async function findAdmissionDuplicates(name: string, dob: string, phone: string): Promise<AdmissionDuplicate[]> {
  const { data, error } = await supabase.rpc('find_admission_duplicates', { p_name: name, p_dob: dob, p_phone: phone });
  if (error) throw error;
  return (data ?? []) as AdmissionDuplicate[];
}

export async function createAdmission(payload: AdmissionPayload): Promise<AdmissionApplication> {
  const { data, error } = await supabase.rpc('create_admission_application', { p_payload: payload });
  if (error) throw error;
  return data as AdmissionApplication;
}

export async function updateAdmission(id: string, payload: AdmissionPayload, expectedVersion: number): Promise<AdmissionApplication> {
  const { data, error } = await supabase.rpc('update_admission_application', { p_id: id, p_payload: payload, p_expected_version: expectedVersion });
  if (error) throw error;
  return data as AdmissionApplication;
}

export async function submitAdmission(id: string, expectedVersion: number): Promise<AdmissionApplication> {
  const { data, error } = await supabase.rpc('submit_admission_application', { p_id: id, p_expected_version: expectedVersion });
  if (error) throw error;
  return data as AdmissionApplication;
}

export async function reviewAdmission(
  id: string, status: 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'WAITLISTED', remark: string,
  sectionId: string | null, expectedVersion: number,
): Promise<AdmissionApplication & { allocation?: AdmissionAllocation | null }> {
  const { data, error } = await supabase.rpc('review_admission_application', {
    p_id: id, p_status: status, p_remark: remark, p_section_id: sectionId, p_expected_version: expectedVersion,
  });
  if (error) throw error;
  return data as AdmissionApplication & { allocation?: AdmissionAllocation | null };
}

export async function allocateSection(id: string, sectionId: string, expectedVersion: number): Promise<AdmissionApplication & { allocation?: AdmissionAllocation }> {
  const { data, error } = await supabase.rpc('allocate_admission_section', { p_id: id, p_section_id: sectionId, p_expected_version: expectedVersion });
  if (error) throw error;
  return data as AdmissionApplication & { allocation?: AdmissionAllocation };
}

export async function finalizeAdmission(id: string, feeAmountPaise: number, parentIds: string[], expectedVersion: number): Promise<AdmissionApplication> {
  const { data, error } = await supabase.rpc('finalize_admission', {
    p_id: id, p_fee_amount: feeAmountPaise, p_parent_ids: parentIds, p_expected_version: expectedVersion,
  });
  if (error) throw error;
  return data as AdmissionApplication;
}

export async function deleteDraftAdmission(id: string, expectedVersion: number): Promise<void> {
  const { error } = await supabase.rpc('delete_admission_draft', { p_id: id, p_expected_version: expectedVersion });
  if (error) throw error;
}

// The shared project's inspect-document function (owned by the Android repo) checks
// that the stored bytes really are the declared PDF/PNG/JPEG/DOCX and records the
// digest. It is a format check, not malware scanning. The Android app calls it after
// every upload, so the panel does too.
export async function inspectDocument(fileId: string): Promise<void> {
  const { data, error } = await supabase.functions.invoke('inspect-document', { body: { file_id: fileId } });
  if (error) throw new Error('The file could not be verified. Upload it again.');
  if ((data as { inspection?: string } | null)?.inspection !== 'FORMAT_ONLY') throw new Error('The file did not pass the format check.');
}

export function validateDocumentFile(file: File, category: AdmissionDocCategory): string | null {
  if (!DOCUMENT_TYPES[file.type]) return 'Use a PDF, JPEG, PNG or DOCX file.';
  if (file.size <= 0) return 'The file is empty.';
  if (file.size > DOCUMENT_MAX_BYTES) return 'The file is larger than 10 MB.';
  if (category === 'PHOTO' && !file.type.startsWith('image/')) return 'A photo must be a JPEG or PNG image.';
  return null;
}

// Stage metadata, upload the object to the private bucket, then link it to the
// application. A failure after staging removes what this call created.
export async function uploadAdmissionDocument(
  ctx: Ctx, ownerId: string, applicationId: string, file: File, category: AdmissionDocCategory,
): Promise<AdmissionDocument> {
  const problem = validateDocumentFile(file, category);
  if (problem) throw new Error(problem);
  const fileId = crypto.randomUUID();
  const objectPath = `${ctx.schoolId}/${ctx.sessionId}/${ownerId}/${fileId}`;
  const { error: metaError } = await supabase.from('file_metadata').insert({
    id: fileId, school_id: ctx.schoolId, session_id: ctx.sessionId, owner_id: ownerId,
    object_path: objectPath, name: file.name.slice(0, 200), mime_type: file.type, size_bytes: file.size,
  });
  if (metaError) throw metaError;
  const { error: uploadError } = await supabase.storage.from(DOCUMENT_BUCKET).upload(objectPath, file, { contentType: file.type, upsert: false });
  if (uploadError) {
    await supabase.from('file_metadata').delete().eq('id', fileId);
    throw uploadError;
  }
  try {
    await inspectDocument(fileId);
  } catch (inspectError) {
    await supabase.storage.from(DOCUMENT_BUCKET).remove([objectPath]);
    await supabase.from('file_metadata').delete().eq('id', fileId);
    throw inspectError;
  }
  const { data, error } = await supabase.rpc('attach_admission_document', { p_application: applicationId, p_file: fileId, p_category: category });
  if (error) {
    await supabase.storage.from(DOCUMENT_BUCKET).remove([objectPath]);
    await supabase.from('file_metadata').delete().eq('id', fileId);
    throw error;
  }
  return data as AdmissionDocument;
}

export async function removeAdmissionDocument(documentId: string): Promise<void> {
  const { error } = await supabase.rpc('detach_admission_document', { p_document: documentId });
  if (error) throw error;
}

// Short-lived link; the object stays private. Access is re-checked by storage RLS.
export async function getSignedDocumentUrl(objectPath: string, seconds = 60): Promise<string> {
  const { data, error } = await supabase.storage.from(DOCUMENT_BUCKET).createSignedUrl(objectPath, seconds);
  if (error) throw error;
  return data.signedUrl;
}

// ---- documents page: general uploads, downloads and removal ----
// Files are private. A download is a short-lived signed link; storage RLS
// re-checks access when it is used. Files attached to an admission application
// are protected from deletion here (the application keeps them as evidence).

export async function listAttachedFileIds(ctx: Ctx): Promise<Set<string>> {
  const { data, error } = await scoped('admission_documents', ctx);
  if (error) throw error;
  return new Set(((data ?? []) as AdmissionDocument[]).map((d) => d.file_id));
}

export async function uploadDocument(ctx: Ctx, ownerId: string, file: File): Promise<void> {
  const problem = validateDocumentFile(file, 'OTHER');
  if (problem) throw new Error(problem);
  const fileId = crypto.randomUUID();
  const objectPath = `${ctx.schoolId}/${ctx.sessionId}/${ownerId}/${fileId}`;
  const { error: metaError } = await supabase.from('file_metadata').insert({
    id: fileId, school_id: ctx.schoolId, session_id: ctx.sessionId, owner_id: ownerId,
    object_path: objectPath, name: file.name.slice(0, 200), mime_type: file.type, size_bytes: file.size,
  });
  if (metaError) throw metaError;
  const { error: uploadError } = await supabase.storage.from(DOCUMENT_BUCKET).upload(objectPath, file, { contentType: file.type, upsert: false });
  if (uploadError) {
    await supabase.from('file_metadata').delete().eq('id', fileId);
    throw uploadError;
  }
  try {
    await inspectDocument(fileId);
  } catch (inspectError) {
    await supabase.storage.from(DOCUMENT_BUCKET).remove([objectPath]);
    await supabase.from('file_metadata').delete().eq('id', fileId);
    throw inspectError;
  }
}

export async function deleteDocument(ctx: Ctx, file: FileMeta): Promise<void> {
  const attached = await listAttachedFileIds(ctx);
  if (attached.has(file.id)) throw new Error('This file is attached to an admission application and cannot be deleted here.');
  const { error: objectError } = await supabase.storage.from(DOCUMENT_BUCKET).remove([file.object_path]);
  if (objectError) throw objectError;
  const { error } = await supabase.from('file_metadata').delete().eq('id', file.id);
  if (error) throw error;
}

// ---- server-side pagination -------------------------------------------------
// Never fetch a whole table for a list screen: the database filters, orders and
// counts, and the browser receives one page.

export interface PageQuery {
  page: number;                       // zero based
  pageSize: number;
  search?: string;
  searchColumns?: string[];           // e.g. ['payload->>studentName']; fixed in code, never user input
  eq?: Record<string, string | boolean>;
  // Rows whose column differs from the value, including rows where it is not set at all.
  notEq?: Record<string, string>;
  order?: { column: string; ascending?: boolean };
}
export interface Page<T> { rows: T[]; total: number; }

// Characters that have a meaning inside a PostgREST filter string are dropped from the search text.
export function cleanSearch(text: string): string {
  return text.replace(/[%_*\\,()"'`;:]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
}

export async function listPage<T>(table: string, ctx: Ctx, q: PageQuery): Promise<Page<T>> {
  let req = supabase.from(table).select('*', { count: 'exact' }).eq('school_id', ctx.schoolId).eq('session_id', ctx.sessionId);
  for (const [k, v] of Object.entries(q.eq ?? {})) req = req.eq(k, v);
  for (const [k, v] of Object.entries(q.notEq ?? {})) req = req.or(`${k}.is.null,${k}.neq.${v}`);
  const term = cleanSearch(q.search ?? '');
  if (term && q.searchColumns?.length) req = req.or(q.searchColumns.map((c) => `${c}.ilike.%${term}%`).join(','));
  if (q.order) req = req.order(q.order.column, { ascending: q.order.ascending ?? true });
  const from = q.page * q.pageSize;
  const { data, error, count } = await req.range(from, from + q.pageSize - 1);
  if (error) throw new Error(error.message);
  return { rows: (data ?? []) as T[], total: count ?? 0 };
}

// ---- revision history --------------------------------------------------------
export async function listRevisions(ctx: Ctx, table: string, recordId: string): Promise<RecordRevision[]> {
  const { data, error } = await scoped('record_revisions', ctx).eq('table_name', table).eq('record_id', recordId).order('id', { ascending: false }).limit(100);
  if (error) throw new Error(error.message);
  return (data ?? []) as RecordRevision[];
}

// ---- expenses (migration 202612010024): edits and voids need a reason; nothing is deleted ----
export async function saveExpense(id: string | null, payload: Pick<ExpensePayload, 'date' | 'category' | 'paidTo' | 'amountPaise' | 'note'>, reason = ''): Promise<Expense> {
  const { data, error } = await supabase.rpc('save_expense', { p_id: id, p_payload: payload, p_reason: reason });
  if (error) throw new Error(error.message);
  return data as Expense;
}
export async function voidExpense(id: string, reason: string): Promise<Expense> {
  const { data, error } = await supabase.rpc('void_expense', { p_id: id, p_reason: reason });
  if (error) throw new Error(error.message);
  return data as Expense;
}

// ---- calendar events, library books, inventory, transport routes ----
export type CatalogTable = 'events' | 'library_books' | 'inventory' | 'transport_routes';
export async function saveCatalogRecord<P>(table: CatalogTable, id: string | null, payload: P, reason = ''): Promise<{ id: string; payload: P }> {
  const { data, error } = await supabase.rpc('save_catalog_record', { p_table: table, p_id: id, p_payload: payload, p_reason: reason });
  if (error) throw new Error(error.message);
  return data as { id: string; payload: P };
}
export async function deleteCatalogRecord(table: CatalogTable, id: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('delete_catalog_record', { p_table: table, p_id: id, p_reason: reason });
  if (error) throw new Error(error.message);
}

// ---- result publication scope configuration (migration 49) ----
export interface ResultPublicationScopeResult {
  scope_id: string;
  exam_id: string;
  section_id: string;
  term: string;
  version: number;
  required_subjects: string[];
  eligible_student_count: number;
}
export async function configureResultPublicationScope(input: {
  sectionId: string;
  term: string;
  examName: string;
  subjects: { subjectName: string; maxMarks: number }[];
  reason?: string;
}): Promise<ResultPublicationScopeResult> {
  const { data, error } = await supabase.rpc('configure_result_publication_scope', {
    p_section_id: input.sectionId,
    p_term: input.term,
    p_exam_name: input.examName,
    p_subjects: input.subjects,
    p_reason: input.reason ?? '',
  });
  if (error) throw new Error(error.message);
  return data as ResultPublicationScopeResult;
}

// ---- library loans (issue / return) & inventory assignments ----
export async function listLibraryLoans(ctx: Ctx, bookId?: string): Promise<import('./types').LibraryLoan[]> {
  let q = supabase.from('library_loans').select('*').eq('school_id', ctx.schoolId).eq('session_id', ctx.sessionId).order('issued_at', { ascending: false });
  if (bookId) q = q.eq('book_id', bookId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as import('./types').LibraryLoan[];
}
export async function issueLibraryBook(input: { bookId: string; borrowerName: string; studentId?: string | null; dueDate?: string | null; note?: string }): Promise<import('./types').LibraryLoan> {
  const { data, error } = await supabase.rpc('issue_library_book', {
    p_book_id: input.bookId,
    p_borrower_name: input.borrowerName,
    p_student_id: input.studentId || null,
    p_due_date: input.dueDate || null,
    p_note: input.note ?? '',
  });
  if (error) throw new Error(error.message);
  return data as import('./types').LibraryLoan;
}
export async function returnLibraryBook(loanId: string, note = ''): Promise<import('./types').LibraryLoan> {
  const { data, error } = await supabase.rpc('return_library_book', { p_loan_id: loanId, p_note: note });
  if (error) throw new Error(error.message);
  return data as import('./types').LibraryLoan;
}

export async function listInventoryAssignments(ctx: Ctx, assetId?: string): Promise<import('./types').InventoryAssignment[]> {
  let q = supabase.from('inventory_assignments').select('*').eq('school_id', ctx.schoolId).eq('session_id', ctx.sessionId).order('assigned_at', { ascending: false });
  if (assetId) q = q.eq('asset_id', assetId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as import('./types').InventoryAssignment[];
}
export async function assignInventoryAsset(input: { assetId: string; assigneeName: string; assigneeRole: 'STAFF' | 'DEPARTMENT' | 'CLASSROOM' | 'STUDENT'; location?: string; quantity: number; note?: string }): Promise<import('./types').InventoryAssignment> {
  const { data, error } = await supabase.rpc('assign_inventory_asset', {
    p_asset_id: input.assetId,
    p_assignee_name: input.assigneeName,
    p_assignee_role: input.assigneeRole,
    p_location: input.location ?? '',
    p_quantity: input.quantity,
    p_note: input.note ?? '',
  });
  if (error) throw new Error(error.message);
  return data as import('./types').InventoryAssignment;
}
export async function returnInventoryAsset(assignmentId: string, note = ''): Promise<import('./types').InventoryAssignment> {
  const { data, error } = await supabase.rpc('return_inventory_asset', { p_assignment_id: assignmentId, p_note: note });
  if (error) throw new Error(error.message);
  return data as import('./types').InventoryAssignment;
}

// ---- faculty ----
export async function saveFacultyProfile(teacherId: string, patch: Partial<Pick<TeacherPayload, 'employeeId' | 'name' | 'dob' | 'gender' | 'department' | 'designation' | 'qualification' | 'phone' | 'subjects' | 'experienceYears' | 'joiningDate' | 'weeklyPeriods'>>, reason = ''): Promise<Teacher> {
  const { data, error } = await supabase.rpc('save_faculty_profile', { p_id: teacherId, p_patch: patch, p_reason: reason });
  if (error) throw new Error(error.message);
  return data as Teacher;
}
export async function setTeacherSections(teacherId: string, sectionIds: string[], reason = ''): Promise<Teacher> {
  const { data, error } = await supabase.rpc('set_teacher_sections', { p_id: teacherId, p_sections: sectionIds, p_reason: reason });
  if (error) throw new Error(error.message);
  return data as Teacher;
}
// Archiving also removes teaching assignments. The login is switched off separately
// (adminSetActive) because only the Edge Function can change the auth user.
export async function setTeacherArchived(teacherId: string, archived: boolean, reason: string): Promise<Teacher> {
  const { data, error } = await supabase.rpc('set_teacher_archived', { p_id: teacherId, p_archived: archived, p_reason: reason });
  if (error) throw new Error(error.message);
  return data as Teacher;
}

// ---- class and section rename: one transaction, rows found by section id ----
export interface RenameResult { updated: Record<string, number>; }
export async function renameClass(classId: string, grade: string, reason = ''): Promise<RenameResult> {
  const { data, error } = await supabase.rpc('rename_class', { p_class: classId, p_grade: grade, p_reason: reason });
  if (error) throw new Error(error.message);
  return data as RenameResult;
}
export async function renameSection(sectionId: string, division: string, reason = ''): Promise<RenameResult> {
  const { data, error } = await supabase.rpc('rename_section', { p_section: sectionId, p_division: division, p_reason: reason });
  if (error) throw new Error(error.message);
  return data as RenameResult;
}

export async function expenseTotals(): Promise<{ month: number; session: number; count: number; voided: number }> {
  const { data, error } = await supabase.rpc('expense_totals');
  if (error) throw new Error(error.message);
  return data as { month: number; session: number; count: number; voided: number };
}

export async function feeTotals(): Promise<{ billed: number; collected: number; records: number }> {
  const { data, error } = await supabase.rpc('fee_totals');
  if (error) throw new Error(error.message);
  return data as { billed: number; collected: number; records: number };
}

export async function receiptTotals(): Promise<{ amount: number; count: number }> {
  const { data, error } = await supabase.rpc('receipt_totals');
  if (error) throw new Error(error.message);
  return data as { amount: number; count: number };
}

// Rows by id for the one page being shown (joins done in two small queries, never a whole table).
export async function listRazorpayOrdersByIds(ctx: Ctx, ids: string[]): Promise<RazorpayOrder[]> {
  if (ids.length === 0) return [];
  const { data, error } = await scoped('razorpay_orders', ctx).in('id', ids);
  if (error) throw new Error(error.message);
  return (data ?? []) as RazorpayOrder[];
}
export async function listFeeRecordsByIds(ctx: Ctx, ids: string[]): Promise<FeeRecord[]> {
  if (ids.length === 0) return [];
  const { data, error } = await scoped('fee_records', ctx).in('id', ids);
  if (error) throw new Error(error.message);
  return (data ?? []) as FeeRecord[];
}
export async function listProfilesByIds(ctx: Ctx, ids: string[]): Promise<Profile[]> {
  if (ids.length === 0) return [];
  const { data, error } = await scoped('profiles', ctx).in('id', ids);
  if (error) throw new Error(error.message);
  return (data ?? []) as Profile[];
}

// ---- live sync --------------------------------------------------------------------
// Realtime is a refresh hint. Postgres Changes cannot authorize a deleted row
// with RLS, so both clients reconcile deletions through scoped database reads.
const LIVE_TABLES = ['students', 'teachers', 'classes', 'sections', 'timetables', 'attendance', 'fee_records', 'notices',
  'notifications', 'leave_requests', 'events', 'transport_routes', 'library_books', 'inventory', 'assignments', 'assignment_submissions', 'exams', 'marks',
  'parent_student_links', 'fee_payment_receipts', 'study_materials', 'transport_allocations'];
export function startLiveSync(ctx: Ctx, emit: (table: string | null) => void): () => void {
  let active = true;
  let pending: number | undefined;
  const channel = supabase.channel(`school:${ctx.schoolId}:${ctx.sessionId}`);
  const onFocus = () => {
    if (!active || document.visibilityState !== 'visible' || pending !== undefined) return;
    pending = window.setTimeout(() => {
      pending = undefined;
      if (active && document.visibilityState === 'visible') emit(null);
    }, 150);
  };
  for (const table of LIVE_TABLES) {
    for (const event of ['INSERT', 'UPDATE'] as const) {
      channel.on('postgres_changes', { event, schema: 'public', table, filter: `school_id=eq.${ctx.schoolId}` }, onFocus);
    }
  }
  channel.subscribe((status) => { if (status === 'SUBSCRIBED') onFocus(); });
  const interval = window.setInterval(onFocus, 30_000);
  window.addEventListener('focus', onFocus);
  window.addEventListener('online', onFocus);
  document.addEventListener('visibilitychange', onFocus);
  return () => {
    active = false;
    window.clearInterval(interval);
    window.clearTimeout(pending);
    window.removeEventListener('focus', onFocus);
    window.removeEventListener('online', onFocus);
    document.removeEventListener('visibilitychange', onFocus);
    void supabase.removeChannel(channel);
  };
}

export async function listLinkedChildren(ctx: Ctx, parentId: string): Promise<Student[]> {
  const { data: references, error: linkError } = await scoped('parent_student_links', ctx)
    .eq('parent_id', parentId).order('student_id');
  if (linkError) throw linkError;
  const ids = (references as ParentStudentLink[]).map(({ student_id }) => student_id);
  if (ids.length === 0) return [];
  const { data, error } = await scoped('students', ctx).in('id', ids).order('payload->>name');
  if (error) throw error;
  return (data ?? []) as Student[];
}

export async function listChildReceipts(ctx: Ctx, studentId: string): Promise<FeeReceipt[]> {
  const { data, error } = await supabase.from('fee_payment_receipts')
    .select('id,school_id,session_id,order_id,payment_id,receipt_no,amount,created_at,razorpay_orders!inner(fee_records!inner(student_id))')
    .eq('school_id', ctx.schoolId).eq('session_id', ctx.sessionId)
    .eq('razorpay_orders.fee_records.student_id', studentId).order('created_at', { ascending: false }).limit(100);
  if (error) throw error;
  return data ?? [];
}

export async function getSharedDocumentLink(reference: string): Promise<string> {
  const prefix = 'supabase://erp-documents/';
  if (!reference.startsWith(prefix)) throw new Error('This item does not have a managed school document.');
  return getSignedDocumentUrl(reference.slice(prefix.length));
}

export function listTransportAllocations(ctx: Ctx, routeId: string, page: number): Promise<Page<TransportAllocation>> {
  return listPage<TransportAllocation>('transport_allocations', ctx, {
    page, pageSize: 25, eq: { route_id: routeId }, order: { column: 'student_id' },
  });
}

export async function assignStudentTransport(studentId: string, routeId: string | null, expectedRoute: string | null, reason: string) {
  const { error } = await supabase.rpc('assign_student_transport', {
    p_student: studentId, p_route: routeId, p_expected_route: expectedRoute, p_reason: reason,
  });
  if (error) throw error;
}

export async function listStudentsByIds(ctx: Ctx, ids: string[]): Promise<Student[]> {
  if (ids.length === 0) return [];
  const { data, error } = await scoped('students', ctx).in('id', ids);
  if (error) throw error;
  return data ?? [];
}

export async function childTransport(studentId: string): Promise<TransportPayload | null> {
  const { data, error } = await supabase.rpc('child_transport', { p_student: studentId });
  if (error) throw error;
  return data;
}

// ---- transport fleet registry (migration 202612140042) ----
export function listTransportVehicles(ctx: Ctx, page: number, search: string): Promise<Page<TransportVehicle>> {
  return listPage<TransportVehicle>('transport_vehicles', ctx, {
    page, pageSize: 25, search, searchColumns: ['payload->>vehicleNumber', 'payload->>registrationNumber', 'payload->>makeModel'],
    order: { column: 'payload->>vehicleNumber' },
  });
}
export function listTransportStaffPage(ctx: Ctx, page: number, search: string): Promise<Page<TransportStaff>> {
  return listPage<TransportStaff>('transport_staff', ctx, {
    page, pageSize: 25, search, searchColumns: ['payload->>name', 'payload->>phone'],
    order: { column: 'payload->>name' },
  });
}
export async function listAllTransportVehicles(ctx: Ctx): Promise<TransportVehicle[]> {
  const { data, error } = await scoped('transport_vehicles', ctx).order('payload->>vehicleNumber').limit(500);
  if (error) throw error;
  return (data ?? []) as TransportVehicle[];
}
export async function listAllTransportStaff(ctx: Ctx, role?: TransportStaff['payload']['staffRole']): Promise<TransportStaff[]> {
  let req = scoped('transport_staff', ctx).order('payload->>name').limit(500);
  if (role) req = req.eq('payload->>staffRole', role);
  const { data, error } = await req;
  if (error) throw error;
  return (data ?? []) as TransportStaff[];
}
export async function saveTransportVehicle(id: string | null, payload: TransportVehiclePayload, reason = ''): Promise<{ id: string; payload: TransportVehiclePayload }> {
  const { data, error } = await supabase.rpc('save_transport_vehicle', { p_id: id, p_payload: payload, p_reason: reason });
  if (error) throw new Error(error.message);
  return data as { id: string; payload: TransportVehiclePayload };
}
export async function deleteTransportVehicle(id: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('delete_transport_vehicle', { p_id: id, p_reason: reason });
  if (error) throw new Error(error.message);
}
export async function saveTransportStaff(id: string | null, payload: TransportStaffPayload, reason = ''): Promise<{ id: string; payload: TransportStaffPayload }> {
  const { data, error } = await supabase.rpc('save_transport_staff', { p_id: id, p_payload: payload, p_reason: reason });
  if (error) throw new Error(error.message);
  return data as { id: string; payload: TransportStaffPayload };
}
export async function deleteTransportStaff(id: string, reason: string): Promise<void> {
  const { error } = await supabase.rpc('delete_transport_staff', { p_id: id, p_reason: reason });
  if (error) throw new Error(error.message);
}
export async function getRouteCrew(ctx: Ctx, routeId: string): Promise<TransportRouteCrew | null> {
  const { data, error } = await scoped('transport_route_crew', ctx).eq('route_id', routeId).order('route_id').limit(1);
  if (error) throw error;
  return ((data ?? []) as TransportRouteCrew[])[0] ?? null;
}
export async function setRouteCrew(routeId: string, vehicleId: string | null, driverId: string | null, attendantId: string | null, reason: string): Promise<TransportRouteCrew> {
  const { data, error } = await supabase.rpc('set_route_crew', {
    p_route: routeId, p_vehicle: vehicleId, p_driver: driverId, p_attendant: attendantId, p_reason: reason,
  });
  if (error) throw new Error(error.message);
  return data as TransportRouteCrew;
}

// Dedicated complete reads for report totals/exports, retaining tenant/session filters and RLS.
export async function loadReportData(ctx: Ctx) {
  async function all<T>(table: string): Promise<T[]> {
    return reportRows<T>(async (offset, limit) => {
      const result = await supabase.from(table).select('*', { count: 'exact' })
        .eq('school_id', ctx.schoolId).eq('session_id', ctx.sessionId)
        .order('id').range(offset, offset + limit - 1);
      return { data: result.data as T[] | null, count: result.count, error: result.error };
    });
  }
  const [attendance, marks, fees, students, sections, classes, exams, assignments] = await Promise.all([
    all<AttendanceRow>('attendance'), all<MarkRow>('marks'), all<FeeRecord>('fee_records'),
    all<Student>('students'), all<Section>('sections'), all<Klass>('classes'),
    all<Exam>('exams'), all<Assignment>('assignments'),
  ]);
  return { attendance, marks, fees, students, sections, classes, exams, assignments };
}

export interface ScholarshipApplication {
  id: string; fee_id: string; name: string; amount: number;
  status: 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'AWARDED'; requested_by: string;
}
export async function scholarshipWorkflow(ctx: Ctx) {
  const [procedure, applications] = await Promise.all([
    scoped('scholarship_procedures', ctx).limit(1),
    scoped('scholarship_applications', ctx).order('requested_at', { ascending: false }).limit(200),
  ]);
  if (procedure.error) throw procedure.error;
  if (applications.error) throw applications.error;
  return { enabled: procedure.data?.[0]?.enabled === true, applications: (applications.data ?? []) as ScholarshipApplication[] };
}
export async function configureScholarships(enabled: boolean, reason: string) {
  const { error } = await supabase.rpc('configure_scholarship_procedure', { p_enabled: enabled, p_reason: reason });
  if (error) throw error;
}
export async function requestScholarship(request: string, fee: string, name: string, amount: number, reason: string) {
  const { error } = await supabase.rpc('request_scholarship', { p_request: request, p_fee: fee, p_name: name, p_amount: amount, p_reason: reason });
  if (error) throw error;
}
export async function reviewScholarship(request: string, approve: boolean, reason: string) {
  const { error } = await supabase.rpc('review_scholarship', { p_request: request, p_approve: approve, p_reason: reason });
  if (error) throw error;
}
export async function awardScholarship(request: string, reason: string) {
  const { error } = await supabase.rpc('award_scholarship', { p_request: request, p_reason: reason });
  if (error) throw error;
}
