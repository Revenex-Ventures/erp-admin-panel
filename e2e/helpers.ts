import { expect, type Page } from '@playwright/test';

export const MOCK = 'http://localhost:9998';

export const ROUTES = [
  '/', '/modules', '/admissions', '/faculty', '/accounts', '/structure', '/fees', '/notices', '/approvals',
  '/reports', '/activity', '/attendance', '/exams', '/assignments', '/timetable', '/receipts', '/counter-billing',
  '/next-year-fees', '/expense', '/scholarship', '/calendar', '/materials', '/notifications', '/parent-links',
  '/documents', '/school', '/inventory', '/transport', '/library', '/settings', '/pta',
];

// Completes the TOTP step (enrol on first sign-in, challenge afterwards) using the mock's code helper.
export async function passMfa(page: Page, email: string) {
  const code = page.getByLabel('Authenticator code');
  await expect(code).toBeVisible();
  await expect(page.getByRole('button', { name: 'Verify and continue' })).toBeVisible();
  await expect.poll(async () => (await page.request.get(`${MOCK}/__mock/totp?email=${encodeURIComponent(email)}`)).status()).toBe(200);
  const { code: otp } = await (await page.request.get(`${MOCK}/__mock/totp?email=${encodeURIComponent(email)}`)).json();
  await code.fill(otp);
  await page.getByRole('button', { name: 'Verify and continue' }).click();
}

export async function login(page: Page, email = 'principal@revenex.demo') {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await passMfa(page, email);
  await expect(page).toHaveURL(/:5174\/$/);
}
