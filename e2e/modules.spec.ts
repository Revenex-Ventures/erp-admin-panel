import { expect, test, type Page } from '@playwright/test';
import { MOCK, login } from './helpers';

// Real-administrator workflows across modules, against the persistent mock backend.
// Each check reads the backend (mock REST) as well as the UI, and reloads to prove persistence.

const stamp = Date.now().toString(36).slice(-5);
async function rows(page: Page, table: string, query = '') {
  const r = await page.request.get(`${MOCK}/rest/v1/${table}?select=*${query}`);
  expect(r.ok()).toBe(true);
  return (await r.json()) as Record<string, any>[];
}
const dialog = (page: Page) => page.getByRole('dialog').last();

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  (page as any).__errors = errors;
  await login(page);
});
test.afterEach(async ({ page }) => { expect((page as any).__errors, 'browser errors').toEqual([]); });

test('admission: application -> submit -> review -> approve -> allocate -> enroll -> roster, fees, parent link', async ({ page }) => {
  const name = `Riya Menon ${stamp}`;
  await page.goto('/admissions');
  await page.getByRole('button', { name: 'New application' }).click();
  const d = dialog(page);
  await d.getByLabel('Full name').fill(name);
  await d.getByLabel('Date of birth').fill('2016-04-12');
  await d.getByLabel('Class applied for').selectOption({ label: '9' });
  await d.getByLabel('Name', { exact: true }).first().fill('Suresh Menon');
  await d.getByLabel('Phone', { exact: true }).first().fill('9876543210');
  await d.getByRole('button', { name: 'Save draft' }).click();
  await expect(page.getByRole('cell', { name })).toBeVisible();
  let app = (await rows(page, 'admission_applications')).find((a) => a.applicant?.name === name)!;
  expect(app.status).toBe('DRAFT');

  await page.reload();
  await page.locator('tr', { hasText: name }).getByRole('button', { name: 'Open' }).click();
  await dialog(page).getByRole('button', { name: 'Submit' }).click();
  await dialog(page).getByRole('button', { name: 'Start review' }).click();
  const review = page.getByRole('dialog', { name: /Under review/ });
  await review.getByLabel(/Section to allocate/).selectOption({ label: '9-A' });
  await dialog(page).getByRole('button', { name: 'Approve' }).click();
  await expect(dialog(page).getByRole('button', { name: 'Enroll student' })).toBeVisible();
  await dialog(page).getByLabel(/Annual fee/).fill('52000');
  await dialog(page).getByLabel(/Link existing parent accounts/).selectOption({ index: 0 });
  await dialog(page).getByRole('button', { name: 'Enroll student' }).click();
  await page.getByRole('dialog', { name: 'Enroll this student?' }).getByRole('button', { name: 'Enroll' }).click();
  await expect(page.getByText('Student enrolled.').first()).toBeVisible();

  app = (await rows(page, 'admission_applications')).find((a) => a.id === app.id)!;
  expect(app.status).toBe('ENROLLED');
  const student = (await rows(page, 'students')).find((s) => s.id === app.student_id)!;
  expect(student.payload.name).toBe(name);
  const fee = (await rows(page, 'fee_records')).find((f) => f.student_id === student.id)!;
  expect(fee.payload.totalFee).toBe(5200000);
  expect((await rows(page, 'parent_student_links')).some((l) => l.student_id === student.id)).toBe(true);

  // Related modules show the new student.
  await page.keyboard.press('Escape');
  await page.goto('/admissions');
  await page.getByRole('tab', { name: 'Students' }).click();
  await expect(page.getByText(name).first()).toBeVisible();
  await page.goto('/fees');
  await page.getByLabel('Search', { exact: true }).fill(name);
  await expect(page.getByText(name).first()).toBeVisible();
  await page.goto('/parent-links');
  await expect(page.getByText(name).first()).toBeVisible();
});

test('counter billing: cash credits now, cheque stays pending until cleared, receipts and balance update', async ({ page }) => {
  await page.goto('/counter-billing');
  const target = (await rows(page, 'fee_records')).find((f) => f.session_id === 'demo_2026' && f.payload.totalFee - f.payload.paidAmount >= 200000)!;
  const before = target.payload.paidAmount;
  await page.getByLabel('Search', { exact: true }).fill(target.payload.studentName);
  await page.locator('tr', { hasText: target.payload.studentName }).getByRole('button', { name: 'Collect' }).click();
  await dialog(page).getByLabel(/Amount/).fill('1000');
  await dialog(page).getByLabel('Cash').check();
  await dialog(page).getByRole('button', { name: 'Record payment' }).click();
  await expect(dialog(page).getByText(/RCP-/)).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Done' }).click();
  let now = (await rows(page, 'fee_records')).find((f) => f.id === target.id)!;
  expect(now.payload.paidAmount).toBe(before + 100000);

  await page.locator('tr', { hasText: target.payload.studentName }).getByRole('button', { name: 'Collect' }).click();
  await dialog(page).getByLabel(/Amount/).fill('500');
  await dialog(page).getByLabel('Cheque', { exact: true }).check();
  await dialog(page).getByLabel('Cheque number').fill(`00${stamp}`.slice(0, 6).replace(/\D/g, '1').padEnd(6, '1'));
  await dialog(page).getByLabel('Bank').fill('State Bank of India');
  await dialog(page).getByLabel('Cheque date').fill('2026-12-09');
  await dialog(page).getByRole('button', { name: 'Record payment' }).click();
  await expect(dialog(page).getByText(/RCP-/)).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Done' }).click();
  now = (await rows(page, 'fee_records')).find((f) => f.id === target.id)!;
  expect(now.payload.paidAmount).toBe(before + 100000); // cheque not credited yet

  await page.reload();
  await page.getByRole('button', { name: 'Mark cleared' }).first().click();
  await expect.poll(async () => (await rows(page, 'fee_records')).find((f) => f.id === target.id)!.payload.paidAmount).toBe(before + 150000);
  const receipts = (await rows(page, 'offline_fee_receipts')).filter((r) => r.fee_id === target.id);
  expect(receipts.length).toBeGreaterThanOrEqual(2);
  await page.reload();
  for (const r of receipts) await expect(page.getByText(r.receipt_no).first()).toBeVisible();
  // Online gateway receipts are a separate ledger; the page must still load cleanly.
  await page.goto('/receipts');
  await expect(page.getByText(/Online fee receipts/)).toBeVisible();
});

test('faculty: create, edit with reason, history, archive', async ({ page }) => {
  const name = `Meera Iyer ${stamp}`;
  await page.goto('/faculty');
  await page.getByRole('button', { name: 'Add faculty' }).click();
  await dialog(page).getByLabel('Full name (required)').fill(name);
  await dialog(page).getByLabel('Login email (required)').fill(`meera.${stamp}@revenex.demo`);
  await dialog(page).getByLabel('Department').fill('Science');
  await dialog(page).getByLabel('Subjects (comma separated)').fill('Physics, Chemistry');
  await dialog(page).getByRole('button', { name: /Create|Save|Add/ }).last().click();
  await expect(page.getByText(name)).toBeVisible();
  await page.reload();
  await page.getByLabel('Search', { exact: true }).fill(name);
  await page.locator('tr', { hasText: name }).getByRole('button', { name: 'Edit' }).click();
  await dialog(page).getByLabel('Designation').fill('Senior Teacher');
  await dialog(page).getByLabel(/Reason for the change/).fill('Promotion');
  await dialog(page).getByRole('button', { name: /Save/ }).click();
  await expect(page.locator('tr', { hasText: name })).toContainText('Senior Teacher');
  const t = (await rows(page, 'teachers')).find((x) => x.payload?.name === name)!;
  expect(t.payload.designation).toBe('Senior Teacher');
  await page.locator('tr', { hasText: name }).getByRole('button', { name: 'History' }).click();
  await expect(dialog(page)).toContainText('Promotion');
  await page.keyboard.press('Escape');
  await page.locator('tr', { hasText: name }).getByRole('button', { name: /Archive/ }).click();
  const confirm = page.getByRole('dialog', { name: `Archive ${name}?` });
  await confirm.getByLabel(/Reason/).fill('Left the school');
  await confirm.getByRole('button', { name: 'Archive' }).click();
  await expect(page.getByText(/Faculty member archived/)).toBeVisible();
  expect((await rows(page, 'teachers')).find((x) => x.id === t.id)!.payload.status).toBe('ARCHIVED');
  expect((await rows(page, 'section_teachers')).some((s) => s.profile_id === t.profile_id)).toBe(false);
  expect((await rows(page, 'profiles')).find((p) => p.id === t.profile_id)!.deactivated_at).toBeTruthy();
  await page.getByRole('tab', { name: 'Archived' }).click();
  await expect(page.getByRole('cell', { name: new RegExp(name) })).toBeVisible();
});

for (const mod of [
  { route: '/library', add: 'Add book', table: 'library_books', fill: { Title: `Wings of Fire ${stamp}`, Author: 'A. P. J. Abdul Kalam', 'Total copies': '5' }, edit: ['Shelf location', 'B-12'] },
  { route: '/inventory', add: 'Add asset', table: 'inventory', fill: { Item: `Projector ${stamp}`, Quantity: '4', Location: 'Science lab' }, edit: ['Quantity', '3'] },
  { route: '/transport', add: 'Add route', table: 'transport_routes', fill: { 'Route name': `Whitefield ${stamp}`, 'Route number': `R${stamp}`, 'Driver name': 'Ramesh K', 'Seats (capacity)': '40' }, edit: ['Driver phone', '9845012345'] },
  { route: '/calendar', add: 'Add event', table: 'events', fill: { Title: `Science fair ${stamp}`, Date: '2027-01-20', Location: 'Main hall' }, edit: ['Location', 'Auditorium'] },
  { route: '/expense', add: 'Record expense', table: 'expenses', fill: { 'Paid to': `Ace Stationers ${stamp}`, 'Amount (₹)': '2450', Date: '2026-12-08' }, edit: ['Amount (₹)', '2600'] },
]) {
  test(`${mod.route}: add, persist, edit with reason, history`, async ({ page }) => {
    const key = Object.values(mod.fill)[0];
    await page.goto(mod.route);
    await page.getByRole('button', { name: mod.add }).click();
    for (const [label, value] of Object.entries(mod.fill)) {
      const f = dialog(page).getByLabel(label, { exact: true });
      if ((await f.evaluate((el) => el.tagName)) === 'SELECT') await f.selectOption(value); else await f.fill(value);
    }
    for (const sel of await dialog(page).locator('select').all()) {
      if (!(await sel.inputValue())) await sel.selectOption({ index: 1 });
    }
    await dialog(page).getByRole('button', { name: /Save|Add|Record|Create/ }).last().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.reload();
    await page.getByLabel('Search', { exact: true }).fill(key);
    await expect(page.locator('tr', { hasText: key })).toBeVisible();
    const before = JSON.stringify(await rows(page, mod.table)).includes(key);
    expect(before, `${mod.table} row saved`).toBe(true);

    await page.locator('tr', { hasText: key }).getByRole('button', { name: 'Edit' }).click();
    await dialog(page).getByLabel(mod.edit[0], { exact: true }).fill(mod.edit[1]);
    await dialog(page).getByLabel(/Reason for the change/).fill('Corrected after audit');
    await dialog(page).getByRole('button', { name: /Save/ }).last().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const row = (await rows(page, mod.table)).find((r) => JSON.stringify(r).includes(key))!;
    expect(JSON.stringify(row)).toContain(mod.edit[1].replace(/\D/g, '').length ? mod.edit[1].replace(/^(\d+)$/, '$1') : mod.edit[1]);
    await page.reload();
    await page.getByLabel('Search', { exact: true }).fill(key);
    await page.locator('tr', { hasText: key }).getByRole('button', { name: 'History' }).click();
    await expect(dialog(page)).toContainText('Corrected after audit');
  });
}

test('PTA: add member and meeting, edit, delete', async ({ page }) => {
  await page.goto('/pta');
  await page.getByRole('button', { name: 'Add member' }).click();
  await dialog(page).getByLabel('Name').fill(`Kavita Rao ${stamp}`);
  await dialog(page).getByLabel('Role').selectOption({ index: 1 });
  await dialog(page).getByRole('button', { name: /Save|Add/ }).last().click();
  await expect(page.getByText(`Kavita Rao ${stamp}`)).toBeVisible();
  await page.getByRole('button', { name: 'Add meeting' }).click();
  await dialog(page).getByLabel('Title').fill(`Term 2 review ${stamp}`);
  await dialog(page).getByLabel('Date').fill('2027-01-10');
  await dialog(page).getByRole('button', { name: /Save|Add/ }).last().click();
  await page.reload();
  await expect(page.getByText(`Term 2 review ${stamp}`)).toBeVisible();
  expect((await rows(page, 'pta_members')).some((m) => m.payload.name === `Kavita Rao ${stamp}`)).toBe(true);
  await page.locator('tr', { hasText: `Kavita Rao ${stamp}` }).getByRole('button', { name: /Remove|Delete/ }).click();
  await page.getByRole('dialog').getByRole('button', { name: /Remove|Delete/ }).last().click();
  await expect(page.getByText(`Kavita Rao ${stamp}`)).toHaveCount(0);
  expect((await rows(page, 'pta_members')).some((m) => m.payload.name === `Kavita Rao ${stamp}`)).toBe(false);
});

test('attendance: mark a full register, save, reload shows the saved marks', async ({ page }) => {
  await page.goto('/attendance');
  await page.getByLabel('Class', { exact: true }).selectOption({ label: '10' });
  const toggles = page.getByRole('checkbox', { name: /^Mark .* absent$/ });
  await expect(toggles.first()).toBeAttached();
  const first = await toggles.first().getAttribute('aria-label');
  if (!(await toggles.first().isChecked())) await toggles.first().locator('xpath=..').click();
  await page.getByRole('button', { name: 'Submit attendance' }).click();
  await expect(page.getByText('Saved to the school records.')).toBeVisible();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
  const saved = (await rows(page, 'attendance')).filter((a) => a.record_date === today && a.section_id === 'sec_10_a');
  expect(saved.length).toBeGreaterThan(1);
  expect(saved.some((a) => a.status === 'ABSENT' && first?.includes(a.payload.studentName))).toBe(true);
  await page.reload();
  await page.getByLabel('Class', { exact: true }).selectOption({ label: '10' });
  await expect(page.getByRole('checkbox', { name: first! })).toBeChecked();
});

test('dashboard figures match backend records', async ({ page }) => {
  const fees = (await rows(page, 'fee_records')).filter((f) => f.session_id === 'demo_2026');
  const pendingLeaves = (await rows(page, 'leave_requests')).filter((l) => (l.payload.status ?? 'PENDING') === 'PENDING').length;
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  const text = await page.locator('main').innerText();
  const collected = fees.reduce((t, f) => t + f.payload.paidAmount, 0) / 100;
  expect(text.replace(/,/g, '')).toContain(String(Math.round(collected)));
  expect(text).toContain(String(pendingLeaves));
});

test('communication: class notice reaches the right inboxes, read state persists, leave rejection notifies the applicant', async ({ page }) => {
  const title = `PTM for 10-A ${stamp}`;
  await page.goto('/notices');
  await page.getByRole('button', { name: /Publish a notice|New notice|Publish/ }).first().click();
  await dialog(page).getByLabel('Title').fill(title);
  await dialog(page).getByLabel('Content').fill('Parent-teacher meeting on Saturday at 10 am in room 12.');
  await dialog(page).getByLabel('Audience').selectOption('Class');
  await dialog(page).getByLabel('Class', { exact: true }).selectOption({ index: 1 });
  await dialog(page).getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByRole('cell', { name: title }).or(page.getByText(title)).first()).toBeVisible();

  const notice = (await rows(page, 'notices')).find((n) => n.payload.title === title)!;
  expect(notice.audience).toBe('Class');
  expect(notice.payload.authorName).toBe('Demo Principal');
  const delivered = (await rows(page, 'notifications')).filter((n) => n.actionable_id === notice.id).map((n) => n.recipient_id).sort();
  // Section teacher (p3), linked parents of 10-A students, both admins; never the accountant (p4).
  expect(delivered).toContain('p3');
  expect(delivered).toContain('p2');
  expect(delivered).not.toContain('p4');

  await page.goto('/notifications');
  const item = page.locator('li, tr, .card', { hasText: title }).last();
  await expect(item).toBeVisible();
  await item.getByRole('button', { name: 'Mark read' }).click();
  await expect.poll(async () => (await rows(page, 'notifications')).find((n) => n.actionable_id === notice.id && n.recipient_id === 'p2')!.is_read).toBe(true);
  await page.reload();
  await expect(page.locator('li, tr, .card', { hasText: title }).last().getByRole('button', { name: 'Mark read' })).toHaveCount(0);

  // A pending leave from the fixtures (teacher p3) is rejected with a reason.
  await page.goto('/approvals');
  const review = page.getByRole('button', { name: 'Review' });
  if (await review.count()) {
    const leaveRow = (await rows(page, 'leave_requests')).find((l) => (l.payload.status ?? 'PENDING') === 'PENDING')!;
    await review.first().click();
    await dialog(page).locator('textarea').fill('Exams week, please reschedule');
    await dialog(page).getByRole('button', { name: 'Reject' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: /^Rejected/ }).click();
    await expect(page.getByText('Exams week, please reschedule').first()).toBeVisible();
    const toApplicant = (await rows(page, 'notifications')).filter((n) => n.recipient_id === leaveRow.owner_id && /rejected/i.test(n.title));
    expect(toApplicant.length).toBeGreaterThan(0);
  }
});

test('live sync: a change made outside the panel (Android app / Supabase dashboard) appears without reload', async ({ page }) => {
  await page.goto('/library');
  const book = (await rows(page, 'library_books'))[0];
  const newTitle = `Realtime edition ${stamp}`;
  await expect(page.getByText(book.payload.title).first()).toBeVisible();
  // Another client writes straight to the table (no panel code involved).
  const r = await page.request.patch(`${MOCK}/rest/v1/library_books?id=eq.${book.id}`, {
    data: { payload: { ...book.payload, title: newTitle } }, headers: { 'content-type': 'application/json' },
  });
  expect(r.ok()).toBe(true);
  await expect(page.getByText(newTitle)).toBeVisible({ timeout: 10_000 });

  // A leave filed from the Android app shows up on the open approvals page.
  await page.goto('/approvals');
  await page.waitForLoadState('networkidle');
  const id = `leave_rt_${stamp}`;
  const post = await page.request.post(`${MOCK}/rest/v1/leave_requests`, {
    data: { id, school_id: 'revenex_demo', session_id: 'demo_2026', owner_id: 'p3', payload: { id, applicantId: 'p3', applicantName: `Realtime Teacher ${stamp}`,
      applicantRole: 'TEACHER', leaveType: 'Medical Leave', startDate: '15 Dec 2026', endDate: '15 Dec 2026', daysCount: 1, reason: 'Fever', appliedDate: '10 Dec 2026', status: 'PENDING' } },
    headers: { 'content-type': 'application/json' },
  });
  expect(post.ok()).toBe(true);
  await expect(page.getByText(`Realtime Teacher ${stamp}`)).toBeVisible({ timeout: 10_000 });
});

test('accounts: create a parent login linked to a student, reset password, deactivate, reactivate', async ({ page }) => {
  const email = `parent.${stamp}@revenex.demo`;
  await page.goto('/accounts');
  await page.getByRole('button', { name: 'New account' }).click();
  await dialog(page).getByLabel('Role').selectOption('PARENT');
  await dialog(page).getByLabel('Full name (required)').fill(`Anil Kapoor ${stamp}`);
  await dialog(page).getByLabel('Email (required)').fill(email);
  const student = dialog(page).getByLabel('Student', { exact: true });
  if (await student.count()) await student.selectOption({ index: 1 });
  await dialog(page).getByLabel('Account setup').selectOption('create');
  await dialog(page).getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(dialog(page).getByText(/Stub-Temp-1234|temporary password/i).first()).toBeVisible();
  await dialog(page).getByRole('button', { name: 'Done' }).click();
  const prof = (await rows(page, 'profiles')).find((p) => p.email === email)!;
  expect(prof.role).toBe('PARENT');
  expect((await rows(page, 'parent_student_links')).some((l) => l.parent_id === prof.id)).toBe(true);

  await page.reload();
  await page.getByLabel('Search', { exact: true }).fill(email);
  const row = page.locator('tr', { hasText: email });
  await row.getByRole('button', { name: 'Reset password' }).click();
  const confirmReset = page.getByRole('dialog').getByRole('button', { name: /Reset/ });
  if (await confirmReset.count()) await confirmReset.last().click();
  await expect(page.getByText(/Stub-Temp-1234/).first()).toBeVisible();
  const done = page.getByRole('dialog').getByRole('button', { name: /Done|Close/ });
  if (await done.count()) await done.first().click();
  await row.getByRole('button', { name: 'Deactivate' }).click();
  const confirmDeact = page.getByRole('dialog').getByRole('button', { name: 'Deactivate' });
  if (await confirmDeact.count()) await confirmDeact.click();
  await expect.poll(async () => !!(await rows(page, 'profiles')).find((p) => p.id === prof.id)!.deactivated_at).toBe(true);
  await page.reload();
  await page.getByLabel('Search', { exact: true }).fill(email);
  await page.locator('tr', { hasText: email }).getByRole('button', { name: 'Reactivate' }).click();
  const confirmReact = page.getByRole('dialog').getByRole('button', { name: 'Reactivate' });
  if (await confirmReact.count()) await confirmReact.click();
  await expect.poll(async () => (await rows(page, 'profiles')).find((p) => p.id === prof.id)!.deactivated_at).toBeNull();
});

test('class setup: add class, section and subject, rename, timetable slot, remove', async ({ page }) => {
  const grade = String(20 + (parseInt(stamp, 36) % 70));
  await page.goto('/structure');
  await page.getByRole('button', { name: 'Add class' }).first().click();
  await dialog(page).getByLabel('Grade (e.g. 10)').fill(grade);
  await dialog(page).getByRole('button', { name: 'Add class' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const cls = (await rows(page, 'classes')).find((c) => c.grade === grade)!;
  expect(cls).toBeTruthy();
  await page.getByRole('button', { name: 'Add section' }).first().click();
  await dialog(page).getByLabel('Class').selectOption(cls.id);
  await dialog(page).getByLabel('Division (e.g. A)').fill('B');
  await dialog(page).getByRole('button', { name: 'Add section' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  const sec = (await rows(page, 'sections')).find((s) => s.class_id === cls.id && s.division === 'B')!;
  expect(sec).toBeTruthy();
  await page.getByRole('button', { name: `Rename section ${grade}-B` }).click();
  await dialog(page).locator('input').first().fill('C');
  await dialog(page).getByRole('button', { name: /Rename|Save/ }).last().click();
  await expect.poll(async () => (await rows(page, 'sections')).find((s) => s.id === sec.id)!.division).toBe('C');

  await page.getByRole('button', { name: 'Subjects', exact: true }).click();
  await page.getByRole('button', { name: 'Add subject' }).first().click();
  await dialog(page).getByLabel('Subject name').fill(`Robotics ${stamp}`);
  await dialog(page).getByRole('button', { name: 'Add subject' }).click();
  await expect(page.getByText(`Robotics ${stamp}`)).toBeVisible();

  await page.getByRole('button', { name: 'Timetable', exact: true }).click();
  await page.getByRole('button', { name: 'Add slot' }).first().click();
  await dialog(page).getByLabel('Section').selectOption(sec.id);
  await dialog(page).getByLabel('Period number').fill('3');
  await dialog(page).getByLabel('Start time').fill('10:00');
  await dialog(page).getByLabel('End time').fill('10:40');
  await dialog(page).getByLabel('Subject').fill(`Robotics ${stamp}`);
  await dialog(page).getByLabel('Teacher name').fill('Demo Teacher');
  await dialog(page).getByRole('button', { name: /Add slot|Save/ }).last().click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect((await rows(page, 'timetables')).some((t) => t.section_id === sec.id && t.payload.subject === `Robotics ${stamp}`)).toBe(true);
  await page.goto('/timetable');
  await page.getByLabel('Class').selectOption(sec.id);
  await expect(page.getByText(`Robotics ${stamp}`).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: new RegExp(`Class ${grade}-C`) })).toBeVisible();
});

test('fees and scholarship: adjust a fee head, assign a scholarship, totals recalculate, paid fields untouched', async ({ page }) => {
  const all = (await rows(page, 'fee_records')).filter((f) => f.session_id === 'demo_2026');
  const target = all.find((f) => f.payload.paidAmount > 0 && f.payload.totalFee - f.payload.paidAmount > 600000)!;
  const fullyPaid = all.find((f) => f.payload.paidAmount >= f.payload.totalFee && f.payload.totalFee > 0 && f.id !== target.id);
  const paid = target.payload.paidAmount;
  const txns = JSON.stringify(target.payload.transactions);
  await page.goto('/fees');
  await page.getByLabel('Search', { exact: true }).fill(target.payload.studentName);
  await page.locator('tr', { hasText: target.payload.studentName }).getByRole('button').first().click();
  await dialog(page).getByLabel('Exam (₹)').fill('3000');
  await dialog(page).getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  let now = (await rows(page, 'fee_records')).find((f) => f.id === target.id)!;
  expect(now.payload.examFee).toBe(300000);
  expect(now.payload.totalFee).toBe(now.payload.tuitionFee + 300000 + now.payload.transportFee + now.payload.labLibraryFee - (now.payload.discountScholarship ?? 0));
  expect(now.payload.paidAmount).toBe(paid);
  expect(JSON.stringify(now.payload.transactions)).toBe(txns);

  await page.goto('/scholarship');
  await page.getByLabel('Search', { exact: true }).fill(target.payload.studentName);
  await page.locator('tr', { hasText: target.payload.studentName }).getByRole('button', { name: /Assign|Edit/ }).click();
  await dialog(page).getByLabel('Scholarship name').fill('Merit scholarship');
  await dialog(page).getByLabel('Discount (₹)').fill('5000');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  now = (await rows(page, 'fee_records')).find((f) => f.id === target.id)!;
  expect(now.payload.discountScholarship).toBe(500000);
  expect(now.payload.scholarshipName).toBe('Merit scholarship');
  expect(now.payload.paidAmount).toBe(paid);
  // Business rule: a discount may not push the total below what was already paid.
  if (fullyPaid) {
    await page.getByLabel('Search', { exact: true }).fill(fullyPaid.payload.studentName);
    await page.locator('tr', { hasText: fullyPaid.payload.studentName }).getByRole('button', { name: /Assign|Edit/ }).click();
    await dialog(page).getByLabel('Scholarship name').fill('Sibling Discount');
    await dialog(page).getByLabel('Discount (₹)').fill('1000');
    await dialog(page).getByRole('button', { name: 'Save' }).click();
    await expect(dialog(page).getByText(/cannot push the fee total below what is paid/)).toBeVisible();
    await dialog(page).getByRole('button', { name: 'Cancel' }).click();
  }
  await page.goto('/counter-billing');
  await page.getByLabel('Search', { exact: true }).fill(target.payload.studentName);
  const net = now.payload.totalFee - now.payload.paidAmount;
  await expect(page.locator('tr', { hasText: target.payload.studentName })).toContainText((net / 100).toLocaleString('en-IN'));
});

test('settings: school profile, session dates and admissions policy save and persist', async ({ page }) => {
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Edit' }).first().click();
  await dialog(page).getByLabel('Phone').fill('080-4123-5678');
  await dialog(page).getByLabel('Address').fill(`12 MG Road, Bengaluru ${stamp}`);
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit dates' }).click();
  await dialog(page).getByLabel('Start date').fill('2026-06-01');
  await dialog(page).getByLabel('End date').fill('2027-03-31');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.getByRole('button', { name: 'Edit' }).last().click();
  await dialog(page).getByLabel('Students per section (0 = no limit)').fill('40');
  await dialog(page).getByRole('button', { name: 'Save' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText(`12 MG Road, Bengaluru ${stamp}`)).toBeVisible();
  const prof = (await rows(page, 'school_profile'))[0];
  expect(prof.payload.phone).toBe('080-4123-5678');
  expect(prof.payload.policy?.sectionCapacity).toBe(40);
  const ses = (await rows(page, 'academic_sessions')).find((s) => s.id === 'demo_2026')!;
  expect([ses.starts_on, ses.ends_on]).toEqual(['2026-06-01', '2027-03-31']);
  await page.goto('/school');
  await expect(page.locator('main')).toContainText(/Revenex Demo School/);
});

test('documents: upload a PDF, it is listed, opens via a signed link, delete removes it', async ({ page }) => {
  await page.goto('/documents');
  const name = `circular-${stamp}.pdf`;
  await page.getByLabel(/Upload/).setInputFiles({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF') });
  await expect(page.getByRole('cell', { name })).toBeVisible();
  expect((await rows(page, 'file_metadata')).some((f) => f.name === name)).toBe(true);
  await page.reload();
  const row = page.locator('tr', { hasText: name });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Delete' }).click();
  const confirm = page.getByRole('dialog').getByRole('button', { name: 'Delete' });
  if (await confirm.count()) await confirm.click();
  await expect(page.getByRole('cell', { name })).toHaveCount(0);
  expect((await rows(page, 'file_metadata')).some((f) => f.name === name)).toBe(false);
});

test('reports and activity log reflect the records created in this run', async ({ page }) => {
  await page.goto('/reports');
  await page.waitForLoadState('networkidle');
  // Attendance tab: per-section counts equal the attendance rows in the backend.
  const att = (await rows(page, 'attendance')).filter((a) => a.session_id === 'demo_2026' && a.section_id === 'sec_10_a').length;
  await expect(page.locator('tr', { hasText: '10-A' }).first()).toContainText(String(att));
  await page.getByRole('button', { name: 'Fee collection' }).or(page.getByRole('tab', { name: 'Fee collection' })).first().click();
  const fees = (await rows(page, 'fee_records')).filter((f) => f.session_id === 'demo_2026');
  const paid = fees.reduce((t, f) => t + f.payload.paidAmount, 0) / 100;
  const collected10 = fees.filter((f) => f.payload.classGrade === '10' && f.payload.division === 'A').reduce((t, f) => t + f.payload.paidAmount, 0) / 100;
  await expect(page.locator('tr', { hasText: '10-A' }).first()).toContainText(collected10.toLocaleString('en-IN'));
  expect(paid).toBeGreaterThan(0);
  await page.goto('/activity');
  await page.waitForLoadState('networkidle');
  await expect(page.locator('main tbody tr').first()).toBeVisible();
});
