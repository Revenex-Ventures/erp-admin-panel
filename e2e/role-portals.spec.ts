import { expect, test } from '@playwright/test';
import { passMfa } from './helpers';
import type { Page } from '@playwright/test';

async function signInAt(page: Page, email: string, path: string, requiresMfa: boolean) {
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill('DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  if (requiresMfa) await passMfa(page, email);
  await expect(page).toHaveURL(new RegExp(`${path}$`));
  if (!requiresMfa) await expect(page.getByLabel('Authenticator code')).toHaveCount(0);
}

test('Accountant reads only finance screens and cannot enter Admin routes', async ({ page }) => {
  await signInAt(page, 'accounts@revenex.demo', '/accountant', true);
  await expect(page.getByRole('heading', { name: 'Accountant portal' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Adjust', exact: true })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Export this page' })).toBeEnabled();
  await page.goto('/counter-billing');
  await expect(page).toHaveURL(/\/accountant$/);
  await page.getByRole('link', { name: 'Online receipts' }).click();
  await expect(page.getByRole('button', { name: 'Payment reconciliation' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Refunds' })).toHaveCount(1);
  await page.getByRole('button', { name: /^Refunds for / }).first().click();
  await expect(page.getByText('Refund history is read-only for this role.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Request refund' })).toHaveCount(0);
});

test('Parent uses only linked student IDs and is redirected away from finance and Admin', async ({ page }) => {
  await page.route('**/rest/v1/parent_student_links?**', async route => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get('parent_id')).toBe('eq.p5');
    await route.fulfill({ json: [{ student_id: 'child-a' }, { student_id: 'child-b' }] });
  });
  await page.route('**/rest/v1/students?**', async route => {
    const query = new URL(route.request().url()).searchParams;
    expect(query.get('id')).toBe('in.(child-a,child-b)');
    await route.fulfill({ json: [
      { id: 'child-a', section_id: 'section-a', payload: { name: 'Synthetic Child A' } },
      { id: 'child-b', section_id: 'section-b', payload: { name: 'Synthetic Child B' } },
    ] });
  });
  const attendanceScopes: string[] = [];
  await page.route('**/rest/v1/attendance?**', async route => {
    const query = new URL(route.request().url()).searchParams;
    attendanceScopes.push(query.get('student_id') ?? '');
    await route.fulfill({ json: [], headers: { 'content-range': '*/0' } });
  });
  await signInAt(page, 'parent@revenex.demo', '/parent', false);
  await expect(page.getByLabel('Child')).toHaveValue('child-a');
  await expect.poll(() => attendanceScopes.includes('eq.child-a')).toBe(true);
  await page.getByLabel('Child').selectOption('child-b');
  await expect.poll(() => attendanceScopes.includes('eq.child-b')).toBe(true);
  expect(attendanceScopes.every(value => ['eq.child-a', 'eq.child-b'].includes(value))).toBe(true);
  await page.goto('/accountant/receipts');
  await expect(page).toHaveURL(/\/parent$/);
  await page.goto('/accounts');
  await expect(page).toHaveURL(/\/parent$/);
});
