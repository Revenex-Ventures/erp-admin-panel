-- ==============================================================================
-- REVENEX SCHOOL ERP — COMPREHENSIVE SEED & DUMMY USERS SCHEMA
-- ==============================================================================
-- Purpose: Complete synthetic seed dataset for local testing and Supabase staging.
-- Safe: Uses synthetic data only. No live keys, secrets, or PII.
-- Compatibility: Matches exact schema across all Android (0001-0024) and Admin (0009-0018) migrations.
-- ==============================================================================

begin;

-- 1. SCHOOL & ACADEMIC SESSION
insert into public.schools (id, name)
values ('school_demo_01', 'Greenwood International School')
on conflict (id) do update set name = excluded.name;

insert into public.academic_sessions (id, school_id, name, starts_on, ends_on)
values ('session_2026_27', 'school_demo_01', '2026–2027', '2026-04-01', '2027-03-31')
on conflict (id) do update set name = excluded.name;

-- 2. AUTH USERS (Synthetic UUIDs & bcrypt demo passwords)
-- Precomputed bcrypt hash for password "DemoPass123!":
-- $2a$10$w0.04aM3UaZ.V5Yn2p3uJe0n.zTq1Hw51w9hGzSg.E4f7Y6i7.zW2
do $$
declare
  v_admin_id uuid := 'a0000000-0000-0000-0000-000000000001'::uuid;
  v_principal_id uuid := 'a0000000-0000-0000-0000-000000000002'::uuid;
  v_teacher_id uuid := 'a0000000-0000-0000-0000-000000000003'::uuid;
  v_teacher2_id uuid := 'a0000000-0000-0000-0000-000000000004'::uuid;
  v_student_id uuid := 'a0000000-0000-0000-0000-000000000005'::uuid;
  v_parent_id uuid := 'a0000000-0000-0000-0000-000000000006'::uuid;
  v_accountant_id uuid := 'a0000000-0000-0000-0000-000000000007'::uuid;
begin
  if exists (select 1 from information_schema.tables where table_schema = 'auth' and table_name = 'users') then
    insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
    values
      (v_admin_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'admin@revenex.demo', '$2a$10$w0.04aM3UaZ.V5Yn2p3uJe0n.zTq1Hw51w9hGzSg.E4f7Y6i7.zW2', now(), '{"provider":"email","providers":["email"]}', '{"name":"System Administrator"}', now(), now()),
      (v_principal_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'principal@revenex.demo', '$2a$10$w0.04aM3UaZ.V5Yn2p3uJe0n.zTq1Hw51w9hGzSg.E4f7Y6i7.zW2', now(), '{"provider":"email","providers":["email"]}', '{"name":"Dr. Sarah Jenkins"}', now(), now()),
      (v_teacher_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teacher@revenex.demo', '$2a$10$w0.04aM3UaZ.V5Yn2p3uJe0n.zTq1Hw51w9hGzSg.E4f7Y6i7.zW2', now(), '{"provider":"email","providers":["email"]}', '{"name":"Marcus Vance"}', now(), now()),
      (v_teacher2_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'teacher2@revenex.demo', '$2a$10$w0.04aM3UaZ.V5Yn2p3uJe0n.zTq1Hw51w9hGzSg.E4f7Y6i7.zW2', now(), '{"provider":"email","providers":["email"]}', '{"name":"Priya Sharma"}', now(), now()),
      (v_student_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'student@revenex.demo', '$2a$10$w0.04aM3UaZ.V5Yn2p3uJe0n.zTq1Hw51w9hGzSg.E4f7Y6i7.zW2', now(), '{"provider":"email","providers":["email"]}', '{"name":"Aarav Sharma"}', now(), now()),
      (v_parent_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'parent@revenex.demo', '$2a$10$w0.04aM3UaZ.V5Yn2p3uJe0n.zTq1Hw51w9hGzSg.E4f7Y6i7.zW2', now(), '{"provider":"email","providers":["email"]}', '{"name":"Rajesh Sharma"}', now(), now()),
      (v_accountant_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'accountant@revenex.demo', '$2a$10$w0.04aM3UaZ.V5Yn2p3uJe0n.zTq1Hw51w9hGzSg.E4f7Y6i7.zW2', now(), '{"provider":"email","providers":["email"]}', '{"name":"Ramesh Gupta"}', now(), now())
    on conflict (id) do nothing;
  end if;

  -- 3. PROFILES
  insert into public.profiles (id, school_id, session_id, role, name, email)
  values
    (v_admin_id, 'school_demo_01', 'session_2026_27', 'ADMIN', 'System Administrator', 'admin@revenex.demo'),
    (v_principal_id, 'school_demo_01', 'session_2026_27', 'PRINCIPAL', 'Dr. Sarah Jenkins', 'principal@revenex.demo'),
    (v_teacher_id, 'school_demo_01', 'session_2026_27', 'TEACHER', 'Marcus Vance', 'teacher@revenex.demo'),
    (v_teacher2_id, 'school_demo_01', 'session_2026_27', 'TEACHER', 'Priya Sharma', 'teacher2@revenex.demo'),
    (v_student_id, 'school_demo_01', 'session_2026_27', 'STUDENT', 'Aarav Sharma', 'student@revenex.demo'),
    (v_parent_id, 'school_demo_01', 'session_2026_27', 'PARENT', 'Rajesh Sharma', 'parent@revenex.demo'),
    (v_accountant_id, 'school_demo_01', 'session_2026_27', 'ACCOUNTANT', 'Ramesh Gupta', 'accountant@revenex.demo')
  on conflict (id) do update set
    name = excluded.name,
    role = excluded.role,
    school_id = excluded.school_id,
    session_id = excluded.session_id;
end $$;

-- 4. ACADEMIC STRUCTURE (Classes, Sections, Subjects)
insert into public.classes (id, school_id, session_id, grade) values
  ('cls_grade_09', 'school_demo_01', 'session_2026_27', 'Grade 9'),
  ('cls_grade_10', 'school_demo_01', 'session_2026_27', 'Grade 10'),
  ('cls_grade_11', 'school_demo_01', 'session_2026_27', 'Grade 11')
on conflict (id) do nothing;

insert into public.sections (id, school_id, session_id, class_id, division) values
  ('sec_10_a', 'school_demo_01', 'session_2026_27', 'cls_grade_10', 'A'),
  ('sec_10_b', 'school_demo_01', 'session_2026_27', 'cls_grade_10', 'B'),
  ('sec_09_a', 'school_demo_01', 'session_2026_27', 'cls_grade_09', 'A')
on conflict (id) do nothing;

insert into public.subjects (id, school_id, session_id, name) values
  ('sub_math_10', 'school_demo_01', 'session_2026_27', 'Mathematics'),
  ('sub_sci_10', 'school_demo_01', 'session_2026_27', 'Physical Sciences'),
  ('sub_eng_10', 'school_demo_01', 'session_2026_27', 'English Literature'),
  ('sub_comp_10', 'school_demo_01', 'session_2026_27', 'Computer Science')
on conflict (id) do nothing;

-- 5. FACULTY & SECTION ASSIGNMENTS
insert into public.teachers (id, school_id, session_id, profile_id, payload) values
  ('tch_vance', 'school_demo_01', 'session_2026_27', 'a0000000-0000-0000-0000-000000000003'::uuid,
   jsonb_build_object(
     'id', 'tch_vance', 'employeeId', 'GW-T01', 'name', 'Marcus Vance', 'department', 'Mathematics',
     'designation', 'Senior Faculty', 'email', 'teacher@revenex.demo', 'phone', '+91 98765 43210',
     'assignedClasses', jsonb_build_array('Grade 10-A', 'Grade 10-B'), 'subjects', jsonb_build_array('Mathematics'),
     'joiningDate', '10 Jun 2021', 'experienceYears', 7, 'attendancePercent', 98.4
   )),
  ('tch_priya', 'school_demo_01', 'session_2026_27', 'a0000000-0000-0000-0000-000000000004'::uuid,
   jsonb_build_object(
     'id', 'tch_priya', 'employeeId', 'GW-T02', 'name', 'Priya Sharma', 'department', 'Sciences',
     'designation', 'Head of Science', 'email', 'teacher2@revenex.demo', 'phone', '+91 98765 43211',
     'assignedClasses', jsonb_build_array('Grade 10-A'), 'subjects', jsonb_build_array('Physical Sciences'),
     'joiningDate', '15 Jul 2019', 'experienceYears', 9, 'attendancePercent', 99.1
   ))
on conflict (id) do nothing;

insert into public.section_teachers (id, school_id, session_id, section_id, profile_id) values
  ('st_10a_vance', 'school_demo_01', 'session_2026_27', 'sec_10_a', 'a0000000-0000-0000-0000-000000000003'::uuid),
  ('st_10a_priya', 'school_demo_01', 'session_2026_27', 'sec_10_a', 'a0000000-0000-0000-0000-000000000004'::uuid)
on conflict (id) do nothing;

-- 6. STUDENTS ROSTER
insert into public.students (id, school_id, session_id, section_id, profile_id, payload) values
  ('stu_aarav', 'school_demo_01', 'session_2026_27', 'sec_10_a', 'a0000000-0000-0000-0000-000000000005'::uuid,
   jsonb_build_object(
     'id', 'stu_aarav', 'admissionNumber', 'GW-2026-001', 'rollNumber', 1, 'name', 'Aarav Sharma',
     'classGrade', 'Grade 10', 'division', 'A', 'dob', '14 May 2011', 'gender', 'Male', 'bloodGroup', 'O+',
     'parentName', 'Rajesh Sharma', 'parentEmail', 'parent@revenex.demo', 'parentPhone', '+91 98111 22334',
     'address', '42 Palm Avenue, Bengaluru, Karnataka', 'admissionDate', '01 Apr 2026',
     'feeStatus', 'PAID', 'feePendingAmount', 0, 'attendancePercent', 96.5,
     'schoolId', 'school_demo_01', 'sessionId', 'session_2026_27'
   )),
  ('stu_diya', 'school_demo_01', 'session_2026_27', 'sec_10_a', null,
   jsonb_build_object(
     'id', 'stu_diya', 'admissionNumber', 'GW-2026-002', 'rollNumber', 2, 'name', 'Diya Patel',
     'classGrade', 'Grade 10', 'division', 'A', 'dob', '22 Aug 2011', 'gender', 'Female', 'bloodGroup', 'B+',
     'parentName', 'Bhavin Patel', 'parentEmail', 'bhavin.patel@example.com', 'parentPhone', '+91 98222 33445',
     'address', '12 Rosewood Lane, Bengaluru, Karnataka', 'admissionDate', '01 Apr 2026',
     'feeStatus', 'PARTIAL', 'feePendingAmount', 2500000, 'attendancePercent', 92.0,
     'schoolId', 'school_demo_01', 'sessionId', 'session_2026_27'
   )),
  ('stu_rohan', 'school_demo_01', 'session_2026_27', 'sec_10_a', null,
   jsonb_build_object(
     'id', 'stu_rohan', 'admissionNumber', 'GW-2026-003', 'rollNumber', 3, 'name', 'Rohan Mukherjee',
     'classGrade', 'Grade 10', 'division', 'A', 'dob', '03 Nov 2010', 'gender', 'Male', 'bloodGroup', 'A+',
     'parentName', 'Anirban Mukherjee', 'parentEmail', 'anirban.m@example.com', 'parentPhone', '+91 98333 44556',
     'address', '78 Lake View Enclave, Bengaluru, Karnataka', 'admissionDate', '01 Apr 2026',
     'feeStatus', 'PENDING', 'feePendingAmount', 5500000, 'attendancePercent', 88.5,
     'schoolId', 'school_demo_01', 'sessionId', 'session_2026_27'
   ))
on conflict (id) do nothing;

insert into public.parent_student_links (id, school_id, session_id, parent_id, student_id) values
  ('link_rajesh_aarav', 'school_demo_01', 'session_2026_27', 'a0000000-0000-0000-0000-000000000006'::uuid, 'stu_aarav')
on conflict (id) do nothing;

-- 7. FEE RECORDS (Amounts in Paise: 55,000 INR = 5,500,000 Paise)
insert into public.fee_records (id, school_id, session_id, section_id, student_id, payload) values
  ('fee_aarav_2026', 'school_demo_01', 'session_2026_27', 'sec_10_a', 'stu_aarav',
   jsonb_build_object(
     'id', 'fee_aarav_2026', 'studentId', 'stu_aarav', 'studentName', 'Aarav Sharma', 'classGrade', 'Grade 10', 'division', 'A',
     'tuitionFee', 4000000, 'examFee', 500000, 'transportFee', 1000000, 'labLibraryFee', 500000, 'discountScholarship', 500000,
     'totalFee', 5500000, 'paidAmount', 5500000, 'status', 'PAID', 'dueDate', '10 May 2026',
     'schoolId', 'school_demo_01', 'sessionId', 'session_2026_27'
   )),
  ('fee_diya_2026', 'school_demo_01', 'session_2026_27', 'sec_10_a', 'stu_diya',
   jsonb_build_object(
     'id', 'fee_diya_2026', 'studentId', 'stu_diya', 'studentName', 'Diya Patel', 'classGrade', 'Grade 10', 'division', 'A',
     'tuitionFee', 4000000, 'examFee', 500000, 'transportFee', 0, 'labLibraryFee', 500000, 'discountScholarship', 0,
     'totalFee', 5000000, 'paidAmount', 2500000, 'status', 'PARTIAL', 'dueDate', '10 Nov 2026',
     'schoolId', 'school_demo_01', 'sessionId', 'session_2026_27'
   )),
  ('fee_rohan_2026', 'school_demo_01', 'session_2026_27', 'sec_10_a', 'stu_rohan',
   jsonb_build_object(
     'id', 'fee_rohan_2026', 'studentId', 'stu_rohan', 'studentName', 'Rohan Mukherjee', 'classGrade', 'Grade 10', 'division', 'A',
     'tuitionFee', 4000000, 'examFee', 500000, 'transportFee', 1000000, 'labLibraryFee', 500000, 'discountScholarship', 500000,
     'totalFee', 5500000, 'paidAmount', 0, 'status', 'PENDING', 'dueDate', '30 Nov 2026',
     'schoolId', 'school_demo_01', 'sessionId', 'session_2026_27'
   ))
on conflict (id) do nothing;

-- 8. COUNTER FEE RECEIPTS (Offline Cash / Cheque Collections)
insert into public.offline_receipt_counters (school_id, session_id, last_no)
values ('school_demo_01', 'session_2026_27', 2)
on conflict (school_id, session_id) do update set last_no = 2;

insert into public.offline_fee_receipts (
  id, school_id, session_id, fee_id, receipt_no, amount, method, status, cheque, note, received_by, created_at, settled_at
) values
  ('d0000000-0000-0000-0000-000000000001'::uuid, 'school_demo_01', 'session_2026_27', 'fee_aarav_2026',
   'RCP-2026-0001', 5500000, 'CASH', 'CLEARED', null, 'Full term fee payment in cash at admissions desk',
   'a0000000-0000-0000-0000-000000000001'::uuid, now() - interval '10 days', now() - interval '10 days'),
  ('d0000000-0000-0000-0000-000000000002'::uuid, 'school_demo_01', 'session_2026_27', 'fee_diya_2026',
   'RCP-2026-0002', 2500000, 'CHEQUE', 'CLEARED',
   '{"number": "402918", "bank": "State Bank of India", "date": "2026-11-05"}'::jsonb,
   'Term 1 instalment via cheque', 'a0000000-0000-0000-0000-000000000001'::uuid, now() - interval '5 days', now() - interval '3 days')
on conflict (id) do nothing;

-- 9. EXPENSES
insert into public.expenses (id, school_id, session_id, payload)
values
  ('exp_sci_lab', 'school_demo_01', 'session_2026_27',
   jsonb_build_object(
     'id', 'exp_sci_lab', 'category', 'LAB_SUPPLIES', 'amount', 3500000,
     'description', 'Physics & Chemistry lab glassware replenishment', 'vendor', 'SciCorp Laboratory Supplies',
     'date', '2026-11-01', 'paymentMethod', 'BANK_TRANSFER'
   )),
  ('exp_fiber_net', 'school_demo_01', 'session_2026_27',
   jsonb_build_object(
     'id', 'exp_fiber_net', 'category', 'UTILITIES', 'amount', 1200000,
     'description', 'High-speed campus fiber internet (Quarterly)', 'vendor', 'Airtel Broadband Ltd',
     'date', '2026-11-05', 'paymentMethod', 'ONLINE_BANKING'
   )),
  ('exp_annual_sports', 'school_demo_01', 'session_2026_27',
   jsonb_build_object(
     'id', 'exp_annual_sports', 'category', 'SPORTS', 'amount', 4800000,
     'description', 'Football, cricket kits, and gymnastics mats', 'vendor', 'Decathlon Commercial',
     'date', '2026-11-12', 'paymentMethod', 'CHEQUE'
   ))
on conflict (id) do nothing;

-- 10. NOTICES & CIRCULARS
insert into public.notices (id, school_id, session_id, payload, version, audience, section_id)
values
  ('notice_welcome_2026', 'school_demo_01', 'session_2026_27',
   jsonb_build_object(
     'id', 'notice_welcome_2026', 'title', 'Welcome to Academic Year 2026–2027',
     'content', 'We welcome all parents, students, and staff to Greenwood International. Classes commence at 08:30 AM sharp.',
     'category', 'CIRCULAR', 'publishedDate', '01 Apr 2026', 'authorName', 'Dr. Sarah Jenkins',
     'authorRole', 'PRINCIPAL', 'targetAudience', 'All School', 'schoolId', 'school_demo_01', 'sessionId', 'session_2026_27'
   ), 1, 'All School', null),
  ('notice_sci_exhibition', 'school_demo_01', 'session_2026_27',
   jsonb_build_object(
     'id', 'notice_sci_exhibition', 'title', 'Annual Inter-House Science Exhibition',
     'content', 'All Grade 10 students must submit their working model abstracts to Mr. Vance by Friday.',
     'category', 'EVENT', 'publishedDate', '15 Nov 2026', 'authorName', 'Marcus Vance',
     'authorRole', 'TEACHER', 'targetAudience', 'Class', 'schoolId', 'school_demo_01', 'sessionId', 'session_2026_27'
   ), 1, 'Class', 'sec_10_a')
on conflict (id) do nothing;

-- 11. LEAVE REQUESTS
insert into public.leave_requests (id, school_id, session_id, owner_id, payload)
values
  ('leave_vance_01', 'school_demo_01', 'session_2026_27', 'a0000000-0000-0000-0000-000000000003'::uuid,
   jsonb_build_object(
     'id', 'leave_vance_01', 'teacherName', 'Marcus Vance', 'leaveType', 'CASUAL',
     'startDate', '2026-11-25', 'endDate', '2026-11-26', 'days', 2,
     'reason', 'Attending National Mathematics Symposium at IISc', 'appliedDate', '2026-11-18',
     'status', 'APPROVED'
   )),
  ('leave_priya_01', 'school_demo_01', 'session_2026_27', 'a0000000-0000-0000-0000-000000000004'::uuid,
   jsonb_build_object(
     'id', 'leave_priya_01', 'teacherName', 'Priya Sharma', 'leaveType', 'MEDICAL',
     'startDate', '2026-12-01', 'endDate', '2026-12-02', 'days', 2,
     'reason', 'Medical health checkup and recovery', 'appliedDate', '2026-11-20',
     'status', 'PENDING'
   ))
on conflict (id) do nothing;

-- 12. LIBRARY BOOKS & INVENTORY
insert into public.library_books (id, school_id, session_id, owner_id, payload)
values
  ('book_math_ramanujan', 'school_demo_01', 'session_2026_27', 'a0000000-0000-0000-0000-000000000001'::uuid,
   jsonb_build_object(
     'id', 'book_math_ramanujan', 'title', 'The Man Who Knew Infinity', 'author', 'Robert Kanigel',
     'isbn', '978-0671750619', 'category', 'Mathematics / Biography', 'copiesTotal', 5, 'copiesAvailable', 4
   )),
  ('book_physics_feynman', 'school_demo_01', 'session_2026_27', 'a0000000-0000-0000-0000-000000000001'::uuid,
   jsonb_build_object(
     'id', 'book_physics_feynman', 'title', 'Six Easy Pieces', 'author', 'Richard Feynman',
     'isbn', '978-0465025275', 'category', 'Physics', 'copiesTotal', 3, 'copiesAvailable', 2
   ))
on conflict (id) do nothing;

insert into public.inventory (id, school_id, session_id, owner_id, payload)
values
  ('inv_dell_optiplex', 'school_demo_01', 'session_2026_27', 'a0000000-0000-0000-0000-000000000001'::uuid,
   jsonb_build_object(
     'id', 'inv_dell_optiplex', 'name', 'Dell OptiPlex Desktop Computers (Lab 1)', 'category', 'IT & Hardware',
     'quantity', 30, 'location', 'Computer Science Lab A', 'status', 'OPERATIONAL'
   )),
  ('inv_microscopes', 'school_demo_01', 'session_2026_27', 'a0000000-0000-0000-0000-000000000001'::uuid,
   jsonb_build_object(
     'id', 'inv_microscopes', 'name', 'Compound Optical Microscopes (1000x)', 'category', 'Science Lab',
     'quantity', 15, 'location', 'Biology Laboratory', 'status', 'OPERATIONAL'
   ))
on conflict (id) do nothing;

-- 13. TRANSPORT & BUS ROUTES
insert into public.transport_routes (id, school_id, session_id, owner_id, payload)
values
  ('route_north_01', 'school_demo_01', 'session_2026_27', 'a0000000-0000-0000-0000-000000000001'::uuid,
   jsonb_build_object(
     'id', 'route_north_01', 'routeName', 'North Campus Express (Route 1)', 'vehicleNumber', 'KA-01-AB-1234',
     'driverName', 'Ramesh Kumar', 'driverPhone', '+91 98450 11223', 'capacity', 40,
     'stops', jsonb_build_array('Hebbal', 'Sahakara Nagar', 'Yelahanka', 'School Campus')
   ))
on conflict (id) do nothing;

-- 14. PTA MEMBERS
insert into public.pta_members (id, school_id, session_id, payload)
values
  ('pta_01', 'school_demo_01', 'session_2026_27',
   jsonb_build_object(
     'id', 'pta_01', 'name', 'Rajesh Sharma', 'role', 'President (Parent Representative)',
     'email', 'parent@revenex.demo', 'phone', '+91 98111 22334', 'studentName', 'Aarav Sharma', 'classGrade', 'Grade 10-A'
   )),
  ('pta_02', 'school_demo_01', 'session_2026_27',
   jsonb_build_object(
     'id', 'pta_02', 'name', 'Dr. Sarah Jenkins', 'role', 'Chairperson (Principal)',
     'email', 'principal@revenex.demo', 'phone', '+91 98765 00001', 'studentName', 'Staff', 'classGrade', 'All Grades'
   ))
on conflict (id) do nothing;

-- 15. SCHOOL PROFILE
insert into public.school_profile (school_id, payload)
values
  ('school_demo_01',
   jsonb_build_object(
     'schoolName', 'Greenwood International School',
     'affiliationNumber', 'CBSE-1930421',
     'email', 'admin@greenwood.demo',
     'phone', '+91 80 2345 6789',
     'address', 'Sector 4, Greenwood Boulevard, Bengaluru 560001',
     'currency', 'INR',
     'currencySymbol', '₹',
     'billingModes', jsonb_build_array('CASH', 'CHEQUE', 'BANK_TRANSFER', 'UPI_QR', 'POS_CARD')
   ))
on conflict (school_id) do update set payload = excluded.payload;

commit;
