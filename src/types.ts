// Types mirroring the Revenex ERP schema (supabase/migrations in the Android repo).
// Payload shapes match the Android Models.kt and supabase/seed.sql.

export type ErpRole =
  | 'PRINCIPAL' | 'ADMIN' | 'ACCOUNTANT' | 'TEACHER' | 'CLASS_TEACHER'
  | 'PARENT' | 'STUDENT' | 'TRANSPORT_MANAGER' | 'LIBRARIAN';

export interface Profile {
  id: string; // auth user uuid
  school_id: string;
  session_id: string;
  role: ErpRole;
  name: string;
  email: string;
  deactivated_at?: string | null;
}

export interface School { id: string; name: string; }
export interface AcademicSession { id: string; school_id: string; name: string; starts_on?: string | null; ends_on?: string | null; }
export interface SchoolPolicy {
  photoRequired?: boolean;
  domicileMode?: 'OFF' | 'OPTIONAL' | 'REQUIRED';
  capacityMode?: 'OFF' | 'WARN' | 'ENFORCE';
  sectionCapacity?: number;
  admissionPrefix?: string;
}
export interface SchoolProfile { school_id: string; payload: { address?: string; phone?: string; email?: string; website?: string; policy?: SchoolPolicy } }
export interface PtaMember { id: string; school_id: string; session_id: string; payload: { name: string; role?: string; phone?: string; email?: string; note?: string } }
export interface PtaMeeting { id: string; school_id: string; session_id: string; payload: { title: string; date?: string; agenda?: string; minutes?: string; status?: string } }
export interface Klass { id: string; school_id: string; session_id: string; grade: string; }
export interface Section { id: string; school_id: string; session_id: string; class_id: string; division: string; }
export interface SectionTeacher { id: string; school_id: string; session_id: string; section_id: string; profile_id: string; }
export interface Subject { id: string; school_id: string; session_id: string; name: string; }
export interface Timetable {
  id: string; school_id: string; session_id: string; section_id: string;
  payload: {
    id?: string; dayOfWeek?: string; periodNumber?: number; startTime?: string; endTime?: string;
    subject?: string; teacherName?: string; roomNumber?: string; classGrade?: string; division?: string;
    [k: string]: unknown;
  };
}

export interface StudentPayload {
  id: string; admissionNumber: string; rollNumber: number; name: string;
  classGrade: string; division: string; dob: string; gender: string; bloodGroup: string;
  parentName: string; parentPhone: string; parentEmail: string; address: string;
  admissionDate: string; attendancePercent: number; feeStatus?: string; feePendingAmount?: number;
  status?: string; rank?: number; gpa?: number; avatarColorHex?: string;
  schoolId: string; sessionId: string;
  [k: string]: unknown;
}
export interface Student {
  id: string; school_id: string; session_id: string; section_id: string;
  profile_id: string | null; payload: StudentPayload;
}

export interface TeacherPayload {
  id: string; employeeId: string; name: string; dob: string; department: string;
  designation: string; qualification: string; email: string; phone: string;
  assignedClasses: string[]; subjects: string[]; weeklyPeriods: number;
  attendancePercent: number; experienceYears: number; joiningDate: string;
  schoolId: string; sessionId: string;
  [k: string]: unknown;
}
export interface Teacher {
  id: string; school_id: string; session_id: string; profile_id: string; payload: TeacherPayload;
}

export interface FeeTransaction { id?: string; amount?: number; date?: string; method?: string; reference?: string; [k: string]: unknown; }
export interface FeePayload {
  id?: string; studentId: string; studentName: string; classGrade: string; division: string;
  tuitionFee: number; examFee: number; transportFee: number; labLibraryFee: number;
  discountScholarship: number; totalFee: number; paidAmount: number;
  scholarshipName?: string;
  status: 'PAID' | 'PARTIAL' | 'PENDING' | string;
  dueDate: string; transactions?: FeeTransaction[];
  schoolId?: string; sessionId?: string;
  [k: string]: unknown;
}
export interface FeeRecord {
  id: string; school_id: string; session_id: string; section_id: string; student_id: string; payload: FeePayload;
}

export type NoticeCategory = 'CIRCULAR' | 'URGENT' | 'EXAM' | 'HOLIDAY' | 'EVENT' | 'SPORTS';
// Backend audience values (Android migration 18). UI labels map onto these.
export type NoticeAudience = 'All School' | 'Teachers' | 'Students' | 'Guardians' | 'Class';
export interface NoticePayload {
  id?: string; title: string; content: string; category: NoticeCategory;
  publishedDate: string; authorName: string; authorRole: string; targetAudience: string;
  schoolId?: string; sessionId?: string;
  [k: string]: unknown;
}
export interface Notice {
  id: string; school_id: string; session_id: string; payload: NoticePayload;
  audience?: NoticeAudience; section_id?: string | null; version?: number;
}

export type LeaveStatus = 'PENDING' | 'APPROVED' | 'REJECTED';
export interface LeavePayload {
  id?: string; applicantId?: string; applicantName?: string; applicantRole?: ErpRole | string;
  classOrDept?: string; leaveType?: string; startDate?: string; endDate?: string; daysCount?: number;
  reason?: string; appliedDate?: string; status: LeaveStatus; approverRemark?: string;
  [k: string]: unknown;
}
export interface LeaveRequest { id: string; school_id: string; session_id: string; owner_id: string; payload: LeavePayload; }

export type AttendanceStatus = 'PRESENT' | 'ABSENT' | 'LATE' | 'LEAVE' | 'EXCUSED';
export interface AttendanceRow {
  id: string; school_id: string; session_id: string; section_id: string; student_id: string;
  attendance_date: string; session_slot: string;
  status: AttendanceStatus;
  payload: Record<string, unknown>; marked_by: string;
  version?: number;
}

export interface MarkRow {
  id: string; school_id: string; session_id: string; section_id: string; student_id: string;
  term: string; subject: string; obtained: number; maximum: number; published: boolean;
  payload: Record<string, unknown>;
}

export interface AssignmentPayload {
  id?: string; title?: string; subject?: string; classGrade?: string; division?: string;
  teacherName?: string; assignedDate?: string; dueDate?: string; instructions?: string;
  [k: string]: unknown;
}
export interface Assignment { id: string; school_id: string; session_id: string; section_id: string; payload: AssignmentPayload; }

export interface ExamPayload {
  id?: string; title?: string; subject?: string; classGrade?: string; division?: string;
  examDate?: string; startTime?: string; endTime?: string; totalMarks?: number; [k: string]: unknown;
}
export interface Exam { id: string; school_id: string; session_id: string; section_id: string; payload: ExamPayload; }

export interface AuditLog {
  id: string; school_id: string; session_id: string; actor_id: string | null;
  action: string; table_name: string; record_id: string; created_at: string;
}

export interface ParentStudentLink {
  id: string; school_id: string; session_id: string; parent_id: string; student_id: string;
}

export interface LibraryLoan {
  id: string;
  school_id: string;
  session_id: string;
  book_id: string;
  student_id: string | null;
  borrower_name: string;
  issued_at: string;
  due_date: string | null;
  returned_at: string | null;
  status: 'ISSUED' | 'RETURNED';
  note: string;
  issued_by: string;
  returned_by: string | null;
}

export interface InventoryAssignment {
  id: string;
  school_id: string;
  session_id: string;
  asset_id: string;
  assignee_name: string;
  assignee_role: 'STAFF' | 'DEPARTMENT' | 'CLASSROOM' | 'STUDENT';
  location: string;
  quantity: number;
  assigned_at: string;
  returned_at: string | null;
  status: 'ASSIGNED' | 'RETURNED';
  note: string;
  assigned_by: string;
  returned_by: string | null;
}

// Admin-accounts edge function actions (supabase/functions/admin-accounts).
export type AccountRole = ErpRole;
export interface CreateAccountInput {
  action: 'create';
  role: AccountRole;
  name: string;
  email: string;
  password?: string;
  department?: string;
  designation?: string;
  qualification?: string;
  phone?: string;
  sectionIds?: string[];
  subjects?: string[];
  studentId?: string; // for PARENT accounts: link to this student
}
export interface SchoolOnboardingRequest {
  id: string; requester_id: string;
  school_id: string; school_name: string; session_id: string; session_name: string;
  principal_name: string; principal_email: string; ownership_evidence: string;
  state: 'SUBMITTED' | 'APPROVED' | 'REJECTED' | 'ACTIVATED';
  version: number; decision_note: string;
  decided_by: string | null; decided_at: string | null; activated_at: string | null;
  created_at: string; updated_at: string;
}
export interface SchoolOnboardingInput {
  schoolId: string; schoolName: string; sessionId: string; sessionName: string;
  principalName: string; ownershipEvidence: string;
}
export interface SchoolOnboardingResult {
  request_id: string; state: SchoolOnboardingRequest['state']; version: number;
  created: boolean; idempotent?: boolean; reopened?: boolean;
}
export interface PrincipalRecoveryCase {
  id: string;
  target_id: string;
  verifier_id: string;
  approver_id: string | null;
  evidence_ref: string;
  state: 'PENDING' | 'REJECTED' | 'EXPIRED' | 'APPLYING' | 'COMPLETE';
  expires_at: string;
}

export interface AdminAccountResult {
  loginId?: string;
  authority?: 'VERIFY' | 'APPROVE';
  cases?: PrincipalRecoveryCase[];
  state?: PrincipalRecoveryCase['state'];
  ok: boolean;
  userId?: string;
  temporaryPassword?: string;
  removedFactors?: number;
  invited?: boolean;
  error?: string;
}

export interface EventPayload {
  id?: string; schoolId?: string;
  title?: string; description?: string; date?: string; time?: string;
  location?: string; category?: string; organizer?: string;
}
export interface SchoolEvent { id: string; school_id: string; session_id: string; payload: EventPayload; }

export interface StudyMaterialPayload {
  title?: string; subject?: string; classGrade?: string; chapter?: string;
  teacherName?: string; uploadDate?: string; fileType?: string; fileSize?: string; description?: string; attachmentUrl?: string;
}
export interface StudyMaterial { id: string; school_id: string; session_id: string; section_id: string; payload: StudyMaterialPayload; }

export interface ErpNotification {
  id: string; school_id: string; session_id: string; recipient_id: string;
  title: string; message: string; category: string; is_read: boolean; created_at: string;
}

export interface RazorpayOrder {
  id: string; school_id: string; session_id: string; fee_id: string; payer_id: string;
  amount: number; currency: string; provider_order_id?: string; status: string; created_at: string;
}
export interface FeeReceipt {
  id: string; school_id: string; session_id: string; order_id: string;
  payment_id: string; receipt_no: string; amount: number; created_at: string;
}

export interface FileMeta {
  id: string; school_id: string; session_id: string; owner_id: string;
  object_path: string; name: string; mime_type: string; size_bytes: number;
}

export interface InventoryPayload {
  id?: string; schoolId?: string;
  itemName?: string; category?: string; location?: string; quantity?: number;
  condition?: string; purchaseDate?: string; estimatedValue?: number;
}
export interface InventoryAsset { id: string; school_id: string; session_id: string; payload: InventoryPayload; }

export interface TransportPayload {
  routeNumber?: string; routeName?: string; vehicleNumber?: string; driverName?: string;
  driverPhone?: string; attendantName?: string | null; totalCapacity?: number; assignedStudents?: number; stops?: string[];
  pickupStartTime?: string; dropStartTime?: string; monthlyFare?: number;
}
export interface TransportAllocation {
  student_id: string;
  route_id: string;
  assigned_at: string;
}
export interface TransportRoute { id: string; school_id: string; session_id: string; payload: TransportPayload; }

export type VehicleStatus = 'ACTIVE' | 'MAINTENANCE' | 'RETIRED';
export type TransportStaffRole = 'DRIVER' | 'ATTENDANT';
export interface TransportVehiclePayload {
  id?: string; schoolId?: string; vehicleNumber: string; registrationNumber?: string; makeModel?: string;
  seatingCapacity: number; insuranceExpiry?: string | null; fitnessExpiry?: string | null;
  status?: VehicleStatus; notes?: string;
}
export interface TransportVehicle { id: string; school_id: string; session_id: string; payload: TransportVehiclePayload; }
export interface TransportStaffPayload {
  id?: string; schoolId?: string; name: string; staffRole: TransportStaffRole; phone?: string;
  licenseNumber?: string; licenseExpiry?: string | null; status?: 'ACTIVE' | 'INACTIVE'; notes?: string;
}
export interface TransportStaff { id: string; school_id: string; session_id: string; payload: TransportStaffPayload; }
export interface TransportRouteCrew {
  route_id: string; vehicle_id: string | null; driver_id: string | null; attendant_id: string | null;
  assigned_by?: string | null; assigned_at?: string;
}

export interface LibraryPayload {
  id?: string; schoolId?: string;
  title?: string; author?: string; isbn?: string; category?: string;
  totalCopies?: number; availableCopies?: number; shelfLocation?: string; issuedCount?: number;
}
export interface LibraryBook { id: string; school_id: string; session_id: string; payload: LibraryPayload; }

export type ExpenseCategory = 'SUPPLIES' | 'REPAIRS' | 'UTILITIES' | 'SALARY' | 'TRANSPORT' | 'EVENTS' | 'OTHER';
export interface ExpensePayload {
  id?: string; date: string; category: ExpenseCategory; paidTo: string;
  amountPaise: number; note?: string; recordedBy?: string; recordedAt?: string;
  status?: 'ACTIVE' | 'VOID'; voidReason?: string; voidedBy?: string; voidedAt?: string; lastEditedBy?: string; lastEditedAt?: string;
}
export interface RecordRevision {
  id: number; table_name: string; record_id: string; action: string; before: Record<string, unknown> | null;
  after: Record<string, unknown> | null; reason: string; actor_id: string; created_at: string;
}
export interface Expense { id: string; school_id: string; session_id: string; payload: ExpensePayload; }

// ---- admissions workflow (supabase/migrations/202612010021_admissions.sql) ----
export type AdmissionStatus = 'DRAFT' | 'SUBMITTED' | 'UNDER_REVIEW' | 'APPROVED' | 'REJECTED' | 'WAITLISTED' | 'ENROLLED';
export type AdmissionDocCategory = 'PHOTO' | 'BIRTH_CERTIFICATE' | 'TRANSFER_CERTIFICATE' | 'PREVIOUS_MARKSHEET' | 'ADDRESS_PROOF' | 'ID_PROOF' | 'OTHER';
export interface AdmissionApplicant { name: string; dob?: string; gender?: string; bloodGroup?: string; address?: string; }
export interface AdmissionGuardian { relation: 'Father' | 'Mother' | 'Guardian'; name: string; phone: string; email?: string; occupation?: string; }
export interface AdmissionPayload {
  applicant?: AdmissionApplicant;
  guardians?: AdmissionGuardian[];
  previous_school?: { name?: string; lastClass?: string; board?: string; tcNumber?: string; year?: string };
  domicile?: { state?: string; district?: string; proofType?: string };
  requested_class_id?: string | null;
  remarks?: string;
}
export interface AdmissionApplication {
  id: string; school_id: string; session_id: string; status: AdmissionStatus;
  requested_class_id: string | null; allocated_section_id: string | null; student_id: string | null;
  applicant: AdmissionApplicant; guardians: AdmissionGuardian[];
  previous_school: NonNullable<AdmissionPayload['previous_school']>;
  domicile: NonNullable<AdmissionPayload['domicile']>;
  remarks: string; verification_remark: string; admission_number: string | null; version: number;
  created_by: string; reviewed_by: string | null; created_at: string; updated_at: string;
  submitted_at: string | null; reviewed_at: string | null;
}
export interface AdmissionDocument {
  id: string; application_id: string; file_id: string; category: AdmissionDocCategory; created_at: string;
}
export interface AdmissionEvent {
  id: number; application_id: string; from_status: AdmissionStatus | null; to_status: AdmissionStatus;
  actor_id: string; remark: string; created_at: string;
}
export interface AdmissionAllocation { section_id: string; occupancy: number; capacity: number; capacityMode: string; overCapacity: boolean; }
export interface AdmissionDuplicate { kind: 'application' | 'student'; id: string; name: string; status: string; }
