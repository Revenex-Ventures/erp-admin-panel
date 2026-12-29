// Create synthetic fixtures in the isolated local Supabase CLI project.
import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { parseEnv } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';

const localEnvironment = '.local/revenex-acceptance-local.env';
const credentialFile = '.local/revenex-acceptance-accounts.json';
const school = 'revenex_acceptance';
const session = 'revenex_acceptance_2026';
const roles = ['PRINCIPAL', 'TEACHER', 'STUDENT', 'PARENT', 'ADMIN', 'ACCOUNTANT'];
const emailFor = (role) => `${role.toLowerCase()}@revenex.test`;
const databaseEnv = parseEnv(await readFile(localEnvironment, 'utf8'));
const apiUrl = new URL(databaseEnv.API_URL);
const databaseUrl = new URL(databaseEnv.DB_URL);
if (apiUrl.origin !== 'http://127.0.0.1:54321' || apiUrl.pathname !== '/'
    || databaseUrl.host !== '127.0.0.1:54322' || databaseUrl.pathname !== '/postgres') {
  throw new Error('The acceptance fixture requires the dedicated loopback Supabase CLI endpoints.');
}

const adminKey = databaseEnv.SERVICE_ROLE_KEY ?? databaseEnv.SECRET_KEY;
if (!adminKey) throw new Error('Local Supabase server credentials are unavailable.');
const auth = createClient(apiUrl.origin, adminKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
}).auth;
const db = new pg.Client({ connectionString: databaseUrl.toString(), connectionTimeoutMillis: 5000 });

let step = 'connect';
try {
  await db.connect();
  step = 'verify local database identity';
  const { rows: [identity] } = await db.query(
    "select current_database() as database, to_regprocedure('public.provision_school(text,text,text,text,uuid,text,text)') is not null as ready",
  );
  if (identity.database !== 'postgres' || !identity.ready) throw new Error('Unavailable acceptance schema');
  const { rows: schools } = await db.query('select id from public.schools');
  if (schools.some(({ id }) => id !== school)) throw new Error('Unexpected school in the acceptance database');

  step = 'prepare private account fixture';
  let passwords;
  try {
    passwords = JSON.parse(await readFile(credentialFile, 'utf8'));
  } catch (failure) {
    if (failure.code !== 'ENOENT') throw failure;
    passwords = Object.fromEntries(roles.map((role) => [
      emailFor(role), `Revenex!9_${randomBytes(24).toString('base64url')}`,
    ]));
    await writeFile(credentialFile, JSON.stringify(passwords, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  }

  const ids = {};
  for (const role of roles) {
    step = `ensure synthetic ${role} Auth identity`;
    const email = emailFor(role);
    const password = passwords[email];
    if (typeof password !== 'string' || password.length < 24) throw new Error('Invalid private fixture');
    const { rows: [existing] } = await db.query('select id, email_confirmed_at from auth.users where email = $1', [email]);
    if (existing) {
      ids[role] = existing.id;
      if (existing.email_confirmed_at) continue;
    } else if (role === 'PARENT') {
      // Capture a real invitation in local Mailpit before activating the synthetic fixture.
      const { data, error } = await auth.admin.inviteUserByEmail(email, {
        redirectTo: 'http://localhost:3000/auth/account',
      });
      if (error || !data.user) throw new Error('Local Auth invitation failed');
      ids[role] = data.user.id;
    }
    const { data, error } = ids[role]
      ? await auth.admin.updateUserById(ids[role], { password, email_confirm: true })
      : await auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !data.user) throw new Error('Local Auth admin user creation failed');
    ids[role] = data.user.id;
  }

  step = 'provision school and academic session';
  await db.query('begin');
  await db.query('select public.provision_school($1,$2,$3,$4,$5,$6,$7)', [
    school, 'Revenex Test School', session, '2026-2027',
    ids.PRINCIPAL, 'Synthetic Principal', emailFor('PRINCIPAL'),
  ]);
  for (const role of roles.filter((value) => value !== 'PRINCIPAL')) {
    const name = `Synthetic ${role[0]}${role.slice(1).toLowerCase()}`;
    await db.query(`
      insert into public.profiles (id, school_id, session_id, role, name, email)
      values ($1,$2,$3,$4,$5,$6) on conflict (id) do nothing
    `, [ids[role], school, session, role, name, emailFor(role)]);
  }

  step = 'create linked school records';
  const section = 'acceptance_10_a';
  const student = 'acceptance_student';
  await db.query("insert into public.classes values ('acceptance_class_10',$1,$2,'10') on conflict do nothing", [school, session]);
  await db.query("insert into public.sections values ($1,$2,$3,'acceptance_class_10','A') on conflict do nothing", [section, school, session]);
  await db.query("insert into public.subjects values ('acceptance_math',$1,$2,'Mathematics') on conflict do nothing", [school, session]);
  await db.query("insert into public.section_teachers values ('acceptance_teacher_scope',$1,$2,$3,$4) on conflict do nothing", [school, session, section, ids.TEACHER]);
  await db.query(`
    insert into public.students (id, school_id, session_id, section_id, profile_id, payload)
    values ($1,$2,$3,$4,$5,$6) on conflict do nothing
  `, [student, school, session, section, ids.STUDENT, {
    id: student, admissionNumber: 'RVX-001', rollNumber: 1, name: 'Synthetic Student', classGrade: '10',
    division: 'A', dob: '01 Jan 2011', gender: 'Unspecified', bloodGroup: 'Not recorded',
    parentName: 'Synthetic Parent', parentPhone: '', parentEmail: emailFor('PARENT'),
    address: 'Synthetic local fixture', admissionDate: '01 Apr 2026', attendancePercent: 0,
    feeStatus: 'PENDING', feePendingAmount: 500000, schoolId: school, sessionId: session,
  }]);
  await db.query(`
    insert into public.teachers (id, school_id, session_id, profile_id, payload)
    values ('acceptance_teacher',$1,$2,$3,$4) on conflict do nothing
  `, [school, session, ids.TEACHER, {
    id: 'acceptance_teacher', employeeId: 'RVX-T01', name: 'Synthetic Teacher', designation: 'Teacher',
    dob: '', department: 'Mathematics', qualification: 'Synthetic fixture', email: emailFor('TEACHER'),
    phone: '', assignedClasses: ['10-A'], subjects: ['Mathematics'], weeklyPeriods: 1,
    attendancePercent: 0, experienceYears: 0, joiningDate: '01 Apr 2026', schoolId: school, sessionId: session,
  }]);
  await db.query(`
    insert into public.parent_student_links (id, school_id, session_id, parent_id, student_id)
    values ('acceptance_parent_link',$1,$2,$3,$4) on conflict do nothing
  `, [school, session, ids.PARENT, student]);
  await db.query(`
    insert into public.fee_records (id, school_id, session_id, section_id, student_id, payload)
    values ('acceptance_fee',$1,$2,$3,$4,$5) on conflict do nothing
  `, [school, session, section, student, {
    id: 'acceptance_fee', studentId: student, studentName: 'Synthetic Student', classGrade: '10', division: 'A',
    tuitionFee: 500000, examFee: 0, transportFee: 0, labLibraryFee: 0, discountScholarship: 0,
    totalFee: 500000, paidAmount: 0, status: 'PENDING', dueDate: '31 Mar 2027', schoolId: school, sessionId: session,
  }]);

  step = 'assign synthetic school and login IDs';
  await db.query("select set_config('request.jwt.claim.sub', $1, true), set_config('request.jwt.claim.aal', 'aal2', true)", [ids.PRINCIPAL]);
  const { rows: [code] } = await db.query('select code from public.school_login_codes where school_id = $1', [school]);
  if (!code) await db.query("select public.set_school_login_code('RVXTEST')");
  if (code && code.code !== 'RVXTEST') throw new Error('Unexpected existing school code');
  for (const role of ['TEACHER', 'STUDENT', 'PARENT']) {
    await db.query('select public.assign_login_id($1,$2)', [ids[role], `RVX-${role}`]);
  }
  await db.query('commit');
  console.log('Provisioned the isolated school with six synthetic roles, three login IDs and one linked student.');
} catch (error) {
  await db.query('rollback').catch(() => {});
  console.error(`Local acceptance provisioning stopped at ${step} (${error.code ?? 'failed'}).`);
  process.exitCode = 1;
} finally {
  await db.end();
}
