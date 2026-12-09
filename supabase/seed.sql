-- ==============================================================================
-- REVENEX SCHOOL ERP: SYNTHETIC SEED (two demo schools)
-- ==============================================================================
-- Synthetic data only. No live keys, no real people, no real students.
-- Safe to re-run: every insert is idempotent. Never run against production.
--
-- Schools
--   school_demo_01  Greenwood International School  (session_2026_27)
--   school_demo_02  Riverdale Public School          (session_r_2026_27)
-- The second school exists so tenant isolation can be demonstrated and tested.
--
-- Payload shapes follow src/types.ts. Money is stored in paise.
-- Demo password for every account: DemoPass123!  (hashed here with pgcrypto)
-- ==============================================================================

begin;

-- 1. SCHOOLS & ACADEMIC SESSIONS
insert into public.schools (id, name) values
  ('school_demo_01', 'Greenwood International School'),
  ('school_demo_02', 'Riverdale Public School')
on conflict (id) do update set name = excluded.name;

insert into public.academic_sessions (id, school_id, name, starts_on, ends_on) values
  ('session_2026_27', 'school_demo_01', '2026-2027', '2026-04-01', '2027-03-31'),
  ('session_r_2026_27', 'school_demo_02', '2026-2027', '2026-06-01', '2027-04-30')
on conflict (id) do update set
  name = excluded.name, school_id = excluded.school_id,
  starts_on = excluded.starts_on, ends_on = excluded.ends_on;

-- 2. LOGIN ACCOUNTS: auth.users + auth.identities + public.profiles
-- GoTrue needs an identities row and non-null token columns for email/password
-- sign-in to work on a hosted project, so both are written here.
do $$
declare
  u record;
  v_hash text;
  v_has_provider_id boolean;
begin
  if exists (select 1 from information_schema.tables where table_schema = 'auth' and table_name = 'users') then
    v_hash := extensions.crypt('DemoPass123!', extensions.gen_salt('bf'));
    select exists (select 1 from information_schema.columns
      where table_schema = 'auth' and table_name = 'identities' and column_name = 'provider_id')
      into v_has_provider_id;

    for u in select * from (values
      ('a0000000-0000-0000-0000-000000000001'::uuid, 'admin@revenex.demo',      'System Administrator'),
      ('a0000000-0000-0000-0000-000000000002'::uuid, 'principal@revenex.demo',  'Dr. Sarah Jenkins'),
      ('a0000000-0000-0000-0000-000000000003'::uuid, 'teacher@revenex.demo',    'Marcus Vance'),
      ('a0000000-0000-0000-0000-000000000004'::uuid, 'teacher2@revenex.demo',   'Priya Sharma'),
      ('a0000000-0000-0000-0000-000000000005'::uuid, 'student@revenex.demo',    'Aarav Sharma'),
      ('a0000000-0000-0000-0000-000000000006'::uuid, 'parent@revenex.demo',     'Rajesh Sharma'),
      ('a0000000-0000-0000-0000-000000000007'::uuid, 'accountant@revenex.demo', 'Ramesh Gupta'),
      ('b0000000-0000-0000-0000-000000000001'::uuid, 'admin2@revenex.demo',     'Meera Iyer'),
      ('b0000000-0000-0000-0000-000000000002'::uuid, 'teacher3@revenex.demo',   'Kabir Anand'),
      ('b0000000-0000-0000-0000-000000000003'::uuid, 'parent2@revenex.demo',    'Sunita Rao')
    ) as t(id, email, name) loop
      insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
        raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
        confirmation_token, recovery_token, email_change_token_new, email_change)
      values (u.id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', u.email, v_hash, now(),
        '{"provider":"email","providers":["email"]}', jsonb_build_object('name', u.name), now(), now(), '', '', '', '')
      on conflict (id) do nothing;

      if exists (select 1 from information_schema.tables where table_schema = 'auth' and table_name = 'identities') then
        if v_has_provider_id then
          insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
          values (u.id, u.id, u.id::text,
            jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true, 'phone_verified', false),
            'email', now(), now(), now())
          on conflict do nothing;
        else
          insert into auth.identities (id, user_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
          values (u.id, u.id,
            jsonb_build_object('sub', u.id::text, 'email', u.email),
            'email', now(), now(), now())
          on conflict do nothing;
        end if;
      end if;
    end loop;
  end if;

  insert into public.profiles (id, school_id, session_id, role, name, email) values
    ('a0000000-0000-0000-0000-000000000001', 'school_demo_01', 'session_2026_27', 'ADMIN',      'System Administrator', 'admin@revenex.demo'),
    ('a0000000-0000-0000-0000-000000000002', 'school_demo_01', 'session_2026_27', 'PRINCIPAL',  'Dr. Sarah Jenkins',    'principal@revenex.demo'),
    ('a0000000-0000-0000-0000-000000000003', 'school_demo_01', 'session_2026_27', 'TEACHER',    'Marcus Vance',         'teacher@revenex.demo'),
    ('a0000000-0000-0000-0000-000000000004', 'school_demo_01', 'session_2026_27', 'TEACHER',    'Priya Sharma',         'teacher2@revenex.demo'),
    ('a0000000-0000-0000-0000-000000000005', 'school_demo_01', 'session_2026_27', 'STUDENT',    'Aarav Sharma',         'student@revenex.demo'),
    ('a0000000-0000-0000-0000-000000000006', 'school_demo_01', 'session_2026_27', 'PARENT',     'Rajesh Sharma',        'parent@revenex.demo'),
    ('a0000000-0000-0000-0000-000000000007', 'school_demo_01', 'session_2026_27', 'ACCOUNTANT', 'Ramesh Gupta',         'accountant@revenex.demo'),
    ('b0000000-0000-0000-0000-000000000001', 'school_demo_02', 'session_r_2026_27', 'ADMIN',    'Meera Iyer',           'admin2@revenex.demo'),
    ('b0000000-0000-0000-0000-000000000002', 'school_demo_02', 'session_r_2026_27', 'TEACHER',  'Kabir Anand',          'teacher3@revenex.demo'),
    ('b0000000-0000-0000-0000-000000000003', 'school_demo_02', 'session_r_2026_27', 'PARENT',   'Sunita Rao',           'parent2@revenex.demo')
  on conflict (id) do update set
    name = excluded.name, role = excluded.role,
    school_id = excluded.school_id, session_id = excluded.session_id;
end $$;

-- 3. ACADEMIC STRUCTURE
insert into public.classes (id, school_id, session_id, grade) values
  ('cls_grade_09', 'school_demo_01', 'session_2026_27', 'Grade 9'),
  ('cls_grade_10', 'school_demo_01', 'session_2026_27', 'Grade 10'),
  ('cls_grade_11', 'school_demo_01', 'session_2026_27', 'Grade 11'),
  ('r_cls_08',     'school_demo_02', 'session_r_2026_27', 'Grade 8')
on conflict (id) do nothing;

insert into public.sections (id, school_id, session_id, class_id, division) values
  ('sec_10_a', 'school_demo_01', 'session_2026_27', 'cls_grade_10', 'A'),
  ('sec_10_b', 'school_demo_01', 'session_2026_27', 'cls_grade_10', 'B'),
  ('sec_09_a', 'school_demo_01', 'session_2026_27', 'cls_grade_09', 'A'),
  ('r_sec_08_a', 'school_demo_02', 'session_r_2026_27', 'r_cls_08', 'A')
on conflict (id) do nothing;

insert into public.subjects (id, school_id, session_id, name) values
  ('sub_math_10', 'school_demo_01', 'session_2026_27', 'Mathematics'),
  ('sub_sci_10',  'school_demo_01', 'session_2026_27', 'Physical Sciences'),
  ('sub_eng_10',  'school_demo_01', 'session_2026_27', 'English Literature'),
  ('sub_comp_10', 'school_demo_01', 'session_2026_27', 'Computer Science'),
  ('r_sub_math_08', 'school_demo_02', 'session_r_2026_27', 'Mathematics')
on conflict (id) do nothing;

-- 4. FACULTY & SECTION ASSIGNMENTS
insert into public.teachers (id, school_id, session_id, profile_id, payload) values
  ('tch_vance', 'school_demo_01', 'session_2026_27', 'a0000000-0000-0000-0000-000000000003',
   jsonb_build_object(
     'id', 'tch_vance', 'employeeId', 'GW-T01', 'name', 'Marcus Vance', 'dob', '12 Mar 1986', 'gender', 'Male',
     'department', 'Mathematics', 'designation', 'Senior Faculty', 'qualification', 'M.Sc. Mathematics, B.Ed.',
     'email', 'teacher@revenex.demo', 'phone', '+91 98765 43210',
     'assignedClasses', jsonb_build_array('10-A', '10-B'), 'subjects', jsonb_build_array('Mathematics'),
     'weeklyPeriods', 24, 'attendancePercent', 98.4, 'experienceYears', 7, 'joiningDate', '10 Jun 2021',
     'schoolId', 'school_demo_01', 'sessionId', 'session_2026_27', 'status', 'ACTIVE')),
  ('tch_priya', 'school_demo_01', 'session_2026_27', 'a0000000-0000-0000-0000-000000000004',
   jsonb_build_object(
     'id', 'tch_priya', 'employeeId', 'GW-T02', 'name', 'Priya Sharma', 'dob', '03 Sep 1982', 'gender', 'Female',
     'department', 'Sciences', 'designation', 'Head of Science', 'qualification', 'M.Sc. Physics, B.Ed.',
     'email', 'teacher2@revenex.demo', 'phone', '+91 98765 43211',
     'assignedClasses', jsonb_build_array('10-A'), 'subjects', jsonb_build_array('Physical Sciences'),
     'weeklyPeriods', 22, 'attendancePercent', 99.1, 'experienceYears', 9, 'joiningDate', '15 Jul 2019',
     'schoolId', 'school_demo_01', 'sessionId', 'session_2026_27', 'status', 'ACTIVE')),
  ('r_tch_anand', 'school_demo_02', 'session_r_2026_27', 'b0000000-0000-0000-0000-000000000002',
   jsonb_build_object(
     'id', 'r_tch_anand', 'employeeId', 'RV-T01', 'name', 'Kabir Anand', 'dob', '21 Jan 1990', 'gender', 'Male',
     'department', 'Mathematics', 'designation', 'Teacher', 'qualification', 'M.Sc. Mathematics',
     'email', 'teacher3@revenex.demo', 'phone', '+91 97000 11111',
     'assignedClasses', jsonb_build_array('8-A'), 'subjects', jsonb_build_array('Mathematics'),
     'weeklyPeriods', 20, 'attendancePercent', 97.0, 'experienceYears', 4, 'joiningDate', '01 Jun 2022',
     'schoolId', 'school_demo_02', 'sessionId', 'session_r_2026_27', 'status', 'ACTIVE'))
on conflict (id) do nothing;

insert into public.section_teachers (id, school_id, session_id, section_id, profile_id) values
  ('st_10a_vance', 'school_demo_01', 'session_2026_27', 'sec_10_a', 'a0000000-0000-0000-0000-000000000003'),
  ('st_10a_priya', 'school_demo_01', 'session_2026_27', 'sec_10_a', 'a0000000-0000-0000-0000-000000000004'),
  ('r_st_08a_anand', 'school_demo_02', 'session_r_2026_27', 'r_sec_08_a', 'b0000000-0000-0000-0000-000000000002')
on conflict (id) do nothing;

-- 5. STUDENTS
insert into public.students (id, school_id, session_id, section_id, profile_id, payload) values
  ('stu_aarav', 'school_demo_01', 'session_2026_27', 'sec_10_a', 'a0000000-0000-0000-0000-000000000005',
   jsonb_build_object(
     'id', 'stu_aarav', 'admissionNumber', 'GW-2026-001', 'rollNumber', 1, 'name', 'Aarav Sharma',
     'classGrade', 'Grade 10', 'division', 'A', 'dob', '14 May 2011', 'gender', 'Male', 'bloodGroup', 'O+',
     'parentName', 'Rajesh Sharma', 'parentEmail', 'parent@revenex.demo', 'parentPhone', '+91 98111 22334',
     'address', '42 Palm Avenue, Bengaluru, Karnataka', 'admissionDate', '01 Apr 2026',
     'feeStatus', 'PAID', 'feePendingAmount', 0, 'attendancePercent', 96.5,
     'schoolId', 'school_demo_01', 'sessionId', 'session_2026_27')),
  ('stu_diya', 'school_demo_01', 'session_2026_27', 'sec_10_a', null,
   jsonb_build_object(
     'id', 'stu_diya', 'admissionNumber', 'GW-2026-002', 'rollNumber', 2, 'name', 'Diya Patel',
     'classGrade', 'Grade 10', 'division', 'A', 'dob', '22 Aug 2011', 'gender', 'Female', 'bloodGroup', 'B+',
     'parentName', 'Bhavin Patel', 'parentEmail', 'bhavin.patel@example.com', 'parentPhone', '+91 98222 33445',
     'address', '12 Rosewood Lane, Bengaluru, Karnataka', 'admissionDate', '01 Apr 2026',
     'feeStatus', 'PARTIAL', 'feePendingAmount', 2500000, 'attendancePercent', 92.0,
     'schoolId', 'school_demo_01', 'sessionId', 'session_2026_27')),
  ('stu_rohan', 'school_demo_01', 'session_2026_27', 'sec_10_a', null,
   jsonb_build_object(
     'id', 'stu_rohan', 'admissionNumber', 'GW-2026-003', 'rollNumber', 3, 'name', 'Rohan Mukherjee',
     'classGrade', 'Grade 10', 'division', 'A', 'dob', '03 Nov 2010', 'gender', 'Male', 'bloodGroup', 'A+',
     'parentName', 'Anirban Mukherjee', 'parentEmail', 'anirban.m@example.com', 'parentPhone', '+91 98333 44556',
     'address', '78 Lake View Enclave, Bengaluru, Karnataka', 'admissionDate', '01 Apr 2026',
     'feeStatus', 'PENDING', 'feePendingAmount', 5500000, 'attendancePercent', 88.5,
     'schoolId', 'school_demo_01', 'sessionId', 'session_2026_27')),
  ('r_stu_isha', 'school_demo_02', 'session_r_2026_27', 'r_sec_08_a', null,
   jsonb_build_object(
     'id', 'r_stu_isha', 'admissionNumber', 'RV-2026-001', 'rollNumber', 1, 'name', 'Isha Rao',
     'classGrade', 'Grade 8', 'division', 'A', 'dob', '09 Feb 2013', 'gender', 'Female', 'bloodGroup', 'AB+',
     'parentName', 'Sunita Rao', 'parentEmail', 'parent2@revenex.demo', 'parentPhone', '+91 97000 22222',
     'address', '5 Canal Road, Pune, Maharashtra', 'admissionDate', '01 Jun 2026',
     'feeStatus', 'PENDING', 'feePendingAmount', 3000000, 'attendancePercent', 94.0,
     'schoolId', 'school_demo_02', 'sessionId', 'session_r_2026_27'))
on conflict (id) do nothing;

insert into public.parent_student_links (id, school_id, session_id, parent_id, student_id) values
  ('link_rajesh_aarav', 'school_demo_01', 'session_2026_27', 'a0000000-0000-0000-0000-000000000006', 'stu_aarav'),
  ('r_link_sunita_isha', 'school_demo_02', 'session_r_2026_27', 'b0000000-0000-0000-0000-000000000003', 'r_stu_isha')
on conflict (id) do nothing;

-- 6. FEE RECORDS (paise: 55,000 INR = 5,500,000)
insert into public.fee_records (id, school_id, session_id, section_id, student_id, payload) values
  ('fee_aarav_2026', 'school_demo_01', 'session_2026_27', 'sec_10_a', 'stu_aarav',
   jsonb_build_object(
     'id', 'fee_aarav_2026', 'studentId', 'stu_aarav', 'studentName', 'Aarav Sharma', 'classGrade', 'Grade 10', 'division', 'A',
     'tuitionFee', 4000000, 'examFee', 500000, 'transportFee', 1000000, 'labLibraryFee', 500000, 'discountScholarship', 500000,
     'totalFee', 5500000, 'paidAmount', 5500000, 'status', 'PAID', 'dueDate', '10 May 2026', 'transactions', '[]'::jsonb,
     'schoolId', 'school_demo_01', 'sessionId', 'session_2026_27')),
  ('fee_diya_2026', 'school_demo_01', 'session_2026_27', 'sec_10_a', 'stu_diya',
   jsonb_build_object(
     'id', 'fee_diya_2026', 'studentId', 'stu_diya', 'studentName', 'Diya Patel', 'classGrade', 'Grade 10', 'division', 'A',
     'tuitionFee', 4000000, 'examFee', 500000, 'transportFee', 0, 'labLibraryFee', 500000, 'discountScholarship', 0,
     'totalFee', 5000000, 'paidAmount', 2500000, 'status', 'PARTIAL', 'dueDate', '10 Nov 2026', 'transactions', '[]'::jsonb,
     'schoolId', 'school_demo_01', 'sessionId', 'session_2026_27')),
  ('fee_rohan_2026', 'school_demo_01', 'session_2026_27', 'sec_10_a', 'stu_rohan',
   jsonb_build_object(
     'id', 'fee_rohan_2026', 'studentId', 'stu_rohan', 'studentName', 'Rohan Mukherjee', 'classGrade', 'Grade 10', 'division', 'A',
     'tuitionFee', 4000000, 'examFee', 500000, 'transportFee', 1000000, 'labLibraryFee', 500000, 'discountScholarship', 500000,
     'totalFee', 5500000, 'paidAmount', 0, 'status', 'PENDING', 'dueDate', '30 Nov 2026', 'transactions', '[]'::jsonb,
     'schoolId', 'school_demo_01', 'sessionId', 'session_2026_27')),
  ('r_fee_isha_2026', 'school_demo_02', 'session_r_2026_27', 'r_sec_08_a', 'r_stu_isha',
   jsonb_build_object(
     'id', 'r_fee_isha_2026', 'studentId', 'r_stu_isha', 'studentName', 'Isha Rao', 'classGrade', 'Grade 8', 'division', 'A',
     'tuitionFee', 2500000, 'examFee', 200000, 'transportFee', 300000, 'labLibraryFee', 0, 'discountScholarship', 0,
     'totalFee', 3000000, 'paidAmount', 0, 'status', 'PENDING', 'dueDate', '15 Dec 2026', 'transactions', '[]'::jsonb,
     'schoolId', 'school_demo_02', 'sessionId', 'session_r_2026_27'))
on conflict (id) do nothing;

-- 7. COUNTER FEE RECEIPTS
insert into public.offline_receipt_counters (school_id, session_id, last_no)
values ('school_demo_01', 'session_2026_27', 2)
on conflict (school_id, session_id) do update set last_no = 2;

insert into public.offline_fee_receipts (
  id, school_id, session_id, fee_id, receipt_no, amount, method, status, cheque, note, received_by, created_at, settled_at
) values
  ('d0000000-0000-0000-0000-000000000001', 'school_demo_01', 'session_2026_27', 'fee_aarav_2026',
   'RCP-2026-0001', 5500000, 'CASH', 'CLEARED', null, 'Full term fee payment in cash at admissions desk',
   'a0000000-0000-0000-0000-000000000001', now() - interval '10 days', now() - interval '10 days'),
  ('d0000000-0000-0000-0000-000000000002', 'school_demo_01', 'session_2026_27', 'fee_diya_2026',
   'RCP-2026-0002', 2500000, 'CHEQUE', 'CLEARED',
   '{"number": "402918", "bank": "State Bank of India", "date": "2026-11-05"}'::jsonb,
   'Term 1 instalment via cheque', 'a0000000-0000-0000-0000-000000000001', now() - interval '5 days', now() - interval '3 days')
on conflict (id) do nothing;

-- 8. EXPENSES (ExpensePayload: date ISO, category, paidTo, amountPaise, note)
insert into public.expenses (id, school_id, session_id, payload) values
  ('exp_sci_lab', 'school_demo_01', 'session_2026_27',
   jsonb_build_object('id', 'exp_sci_lab', 'date', '2026-11-01', 'category', 'SUPPLIES', 'paidTo', 'SciCorp Laboratory Supplies',
     'amountPaise', 3500000, 'note', 'Physics and chemistry lab glassware replenishment',
     'recordedBy', 'System Administrator', 'recordedAt', '2026-11-01T10:00:00+05:30')),
  ('exp_fiber_net', 'school_demo_01', 'session_2026_27',
   jsonb_build_object('id', 'exp_fiber_net', 'date', '2026-11-05', 'category', 'UTILITIES', 'paidTo', 'Airtel Broadband Ltd',
     'amountPaise', 1200000, 'note', 'Campus fibre internet, quarterly',
     'recordedBy', 'System Administrator', 'recordedAt', '2026-11-05T11:00:00+05:30')),
  ('exp_annual_sports', 'school_demo_01', 'session_2026_27',
   jsonb_build_object('id', 'exp_annual_sports', 'date', '2026-11-12', 'category', 'EVENTS', 'paidTo', 'Decathlon Commercial',
     'amountPaise', 4800000, 'note', 'Football, cricket kits and gymnastics mats',
     'recordedBy', 'System Administrator', 'recordedAt', '2026-11-12T12:00:00+05:30')),
  ('r_exp_repairs', 'school_demo_02', 'session_r_2026_27',
   jsonb_build_object('id', 'r_exp_repairs', 'date', '2026-11-08', 'category', 'REPAIRS', 'paidTo', 'Riverdale Maintenance Works',
     'amountPaise', 650000, 'note', 'Classroom door and window repairs',
     'recordedBy', 'Meera Iyer', 'recordedAt', '2026-11-08T09:30:00+05:30'))
on conflict (id) do nothing;

-- 9. NOTICES
insert into public.notices (id, school_id, session_id, payload, version, audience, section_id) values
  ('notice_welcome_2026', 'school_demo_01', 'session_2026_27',
   jsonb_build_object('id', 'notice_welcome_2026', 'title', 'Welcome to Academic Year 2026-2027',
     'content', 'We welcome all parents, students, and staff to Greenwood International. Classes commence at 08:30 AM sharp.',
     'category', 'CIRCULAR', 'publishedDate', '01 Apr 2026', 'authorName', 'Dr. Sarah Jenkins',
     'authorRole', 'PRINCIPAL', 'targetAudience', 'All School', 'schoolId', 'school_demo_01', 'sessionId', 'session_2026_27'),
   1, 'All School', null),
  ('notice_sci_exhibition', 'school_demo_01', 'session_2026_27',
   jsonb_build_object('id', 'notice_sci_exhibition', 'title', 'Annual Inter-House Science Exhibition',
     'content', 'All Grade 10 students must submit their working model abstracts to Mr. Vance by Friday.',
     'category', 'EVENT', 'publishedDate', '15 Nov 2026', 'authorName', 'Marcus Vance',
     'authorRole', 'TEACHER', 'targetAudience', 'Class', 'schoolId', 'school_demo_01', 'sessionId', 'session_2026_27'),
   1, 'Class', 'sec_10_a'),
  ('r_notice_welcome_2026', 'school_demo_02', 'session_r_2026_27',
   jsonb_build_object('id', 'r_notice_welcome_2026', 'title', 'Riverdale term begins',
     'content', 'The new term begins on 1 June. Assembly at 08:00 AM.',
     'category', 'CIRCULAR', 'publishedDate', '25 May 2026', 'authorName', 'Meera Iyer',
     'authorRole', 'ADMIN', 'targetAudience', 'All School', 'schoolId', 'school_demo_02', 'sessionId', 'session_r_2026_27'),
   1, 'All School', null)
on conflict (id) do nothing;

-- 10. LEAVE REQUESTS (LeavePayload: applicant*, daysCount, 'dd Mon yyyy' dates)
insert into public.leave_requests (id, school_id, session_id, owner_id, payload) values
  ('leave_vance_01', 'school_demo_01', 'session_2026_27', 'a0000000-0000-0000-0000-000000000003',
   jsonb_build_object('id', 'leave_vance_01', 'applicantId', 'a0000000-0000-0000-0000-000000000003',
     'applicantName', 'Marcus Vance', 'applicantRole', 'TEACHER', 'classOrDept', 'Mathematics',
     'leaveType', 'Casual', 'startDate', '25 Nov 2026', 'endDate', '26 Nov 2026', 'daysCount', 2,
     'reason', 'Attending National Mathematics Symposium', 'appliedDate', '18 Nov 2026', 'status', 'APPROVED')),
  ('leave_priya_01', 'school_demo_01', 'session_2026_27', 'a0000000-0000-0000-0000-000000000004',
   jsonb_build_object('id', 'leave_priya_01', 'applicantId', 'a0000000-0000-0000-0000-000000000004',
     'applicantName', 'Priya Sharma', 'applicantRole', 'TEACHER', 'classOrDept', 'Sciences',
     'leaveType', 'Medical', 'startDate', '01 Dec 2026', 'endDate', '02 Dec 2026', 'daysCount', 2,
     'reason', 'Medical check-up and recovery', 'appliedDate', '20 Nov 2026', 'status', 'PENDING')),
  ('r_leave_anand_01', 'school_demo_02', 'session_r_2026_27', 'b0000000-0000-0000-0000-000000000002',
   jsonb_build_object('id', 'r_leave_anand_01', 'applicantId', 'b0000000-0000-0000-0000-000000000002',
     'applicantName', 'Kabir Anand', 'applicantRole', 'TEACHER', 'classOrDept', 'Mathematics',
     'leaveType', 'Casual', 'startDate', '14 Dec 2026', 'endDate', '14 Dec 2026', 'daysCount', 1,
     'reason', 'Family function', 'appliedDate', '05 Dec 2026', 'status', 'PENDING'))
on conflict (id) do nothing;

-- 11. LIBRARY, INVENTORY, TRANSPORT
insert into public.library_books (id, school_id, session_id, owner_id, payload) values
  ('book_math_ramanujan', 'school_demo_01', 'session_2026_27', 'a0000000-0000-0000-0000-000000000001',
   jsonb_build_object('id', 'book_math_ramanujan', 'schoolId', 'school_demo_01', 'title', 'The Man Who Knew Infinity',
     'author', 'Robert Kanigel', 'isbn', '978-0671750619', 'category', 'Mathematics',
     'totalCopies', 5, 'availableCopies', 4, 'shelfLocation', 'MTH-B2', 'issuedCount', 1)),
  ('book_physics_feynman', 'school_demo_01', 'session_2026_27', 'a0000000-0000-0000-0000-000000000001',
   jsonb_build_object('id', 'book_physics_feynman', 'schoolId', 'school_demo_01', 'title', 'Six Easy Pieces',
     'author', 'Richard Feynman', 'isbn', '978-0465025275', 'category', 'Physics',
     'totalCopies', 3, 'availableCopies', 2, 'shelfLocation', 'PHY-A1', 'issuedCount', 1)),
  ('r_book_wings', 'school_demo_02', 'session_r_2026_27', 'b0000000-0000-0000-0000-000000000001',
   jsonb_build_object('id', 'r_book_wings', 'schoolId', 'school_demo_02', 'title', 'Wings of Fire',
     'author', 'A. P. J. Abdul Kalam', 'isbn', '978-8173711466', 'category', 'Biography',
     'totalCopies', 6, 'availableCopies', 6, 'shelfLocation', 'BIO-C1', 'issuedCount', 0))
on conflict (id) do nothing;

insert into public.inventory (id, school_id, session_id, owner_id, payload) values
  ('inv_dell_optiplex', 'school_demo_01', 'session_2026_27', 'a0000000-0000-0000-0000-000000000001',
   jsonb_build_object('id', 'inv_dell_optiplex', 'schoolId', 'school_demo_01', 'itemName', 'Dell OptiPlex desktop computers',
     'category', 'IT Equipment', 'location', 'Computer Science Lab A', 'quantity', 30,
     'condition', 'Good', 'purchaseDate', 'Jun 2024', 'estimatedValue', 150000000)),
  ('inv_microscopes', 'school_demo_01', 'session_2026_27', 'a0000000-0000-0000-0000-000000000001',
   jsonb_build_object('id', 'inv_microscopes', 'schoolId', 'school_demo_01', 'itemName', 'Compound optical microscopes (1000x)',
     'category', 'Science Lab', 'location', 'Biology Laboratory', 'quantity', 15,
     'condition', 'Good', 'purchaseDate', 'Jan 2023', 'estimatedValue', 45000000)),
  ('r_inv_projector', 'school_demo_02', 'session_r_2026_27', 'b0000000-0000-0000-0000-000000000001',
   jsonb_build_object('id', 'r_inv_projector', 'schoolId', 'school_demo_02', 'itemName', 'Classroom projectors',
     'category', 'AV Equipment', 'location', 'Block B', 'quantity', 8,
     'condition', 'Fair', 'purchaseDate', 'Aug 2021', 'estimatedValue', 24000000))
on conflict (id) do nothing;

insert into public.transport_routes (id, school_id, session_id, owner_id, payload) values
  ('route_north_01', 'school_demo_01', 'session_2026_27', 'a0000000-0000-0000-0000-000000000001',
   jsonb_build_object('id', 'route_north_01', 'routeNumber', 'R1', 'routeName', 'North Campus Express',
     'vehicleNumber', 'KA-01-AB-1234', 'driverName', 'Ramesh Kumar', 'driverPhone', '+91 98450 11223',
     'totalCapacity', 40, 'assignedStudents', 31,
     'stops', jsonb_build_array('Hebbal', 'Sahakara Nagar', 'Yelahanka', 'School Campus'),
     'pickupStartTime', '07:00', 'dropStartTime', '15:30', 'monthlyFare', 150000)),
  ('r_route_east_01', 'school_demo_02', 'session_r_2026_27', 'b0000000-0000-0000-0000-000000000001',
   jsonb_build_object('id', 'r_route_east_01', 'routeNumber', 'E1', 'routeName', 'East Loop',
     'vehicleNumber', 'MH-12-RV-2201', 'driverName', 'Sanjay Patil', 'driverPhone', '+91 97000 33333',
     'totalCapacity', 32, 'assignedStudents', 20,
     'stops', jsonb_build_array('Kalyani Nagar', 'Viman Nagar', 'School Gate'),
     'pickupStartTime', '07:10', 'dropStartTime', '15:20', 'monthlyFare', 130000))
on conflict (id) do nothing;

-- 12. EVENTS & PTA
insert into public.events (id, school_id, session_id, owner_id, payload) values
  ('event_sports_day', 'school_demo_01', 'session_2026_27', null,
   jsonb_build_object('id', 'event_sports_day', 'schoolId', 'school_demo_01', 'title', 'Annual Sports Day',
     'description', 'Track and field events for all grades.', 'date', '12 Dec 2026', 'time', '09:00',
     'location', 'Main Ground', 'category', 'SPORTS', 'organizer', 'Dr. Sarah Jenkins')),
  ('r_event_science', 'school_demo_02', 'session_r_2026_27', null,
   jsonb_build_object('id', 'r_event_science', 'schoolId', 'school_demo_02', 'title', 'Science Fair',
     'description', 'Student projects on display.', 'date', '20 Dec 2026', 'time', '10:00',
     'location', 'Assembly Hall', 'category', 'EVENT', 'organizer', 'Meera Iyer'))
on conflict (id) do nothing;

insert into public.pta_members (id, school_id, session_id, payload) values
  ('pta_01', 'school_demo_01', 'session_2026_27',
   jsonb_build_object('name', 'Rajesh Sharma', 'role', 'President', 'phone', '+91 98111 22334',
     'email', 'parent@revenex.demo', 'note', 'Parent representative, Grade 10-A')),
  ('pta_02', 'school_demo_01', 'session_2026_27',
   jsonb_build_object('name', 'Dr. Sarah Jenkins', 'role', 'Chairperson', 'phone', '+91 98765 00001',
     'email', 'principal@revenex.demo', 'note', 'Principal')),
  ('r_pta_01', 'school_demo_02', 'session_r_2026_27',
   jsonb_build_object('name', 'Sunita Rao', 'role', 'Secretary', 'phone', '+91 97000 22222',
     'email', 'parent2@revenex.demo', 'note', 'Parent representative, Grade 8-A'))
on conflict (id) do nothing;

-- 13. SCHOOL PROFILE
insert into public.school_profile (school_id, payload) values
  ('school_demo_01', jsonb_build_object(
     'address', 'Sector 4, Greenwood Boulevard, Bengaluru 560001', 'phone', '+91 80 2345 6789',
     'email', 'admin@greenwood.demo', 'website', 'https://greenwood.example')),
  ('school_demo_02', jsonb_build_object(
     'address', '18 Riverside Road, Pune 411001', 'phone', '+91 20 2765 4321',
     'email', 'admin@riverdale.demo', 'website', 'https://riverdale.example'))
on conflict (school_id) do update set payload = excluded.payload;

commit;
