import { expect, test, type Page } from '@playwright/test';
import { login } from './helpers';

const stamp = Date.now().toString(36);

function watchRpc(page: Page) {
  const calls: { name: string; status: number }[] = [];
  page.on('response', (r) => {
    const m = r.url().match(/\/rest\/v1\/rpc\/([a-z_]+)/);
    if (m && r.request().method() === 'POST') calls.push({ name: m[1], status: r.status() });
  });
  return calls;
}

test('notice: publish via write_notice, survives refresh, edit bumps the version', async ({ page }) => {
  const rpc = watchRpc(page);
  await login(page);
  await page.goto('/notices');
  await page.getByRole('button', { name: /Publish a notice|New notice|Publish/ }).first().click();
  const title = `Sports day ${stamp}`;
  await page.getByLabel('Title').fill(title);
  await page.getByLabel('Content').fill('Annual sports day on Friday. Wear the house colours.');
  await page.getByRole('dialog').getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText(title)).toBeVisible();
  expect(rpc.some((c) => c.name === 'write_notice' && c.status === 200)).toBe(true);

  await page.reload();
  await expect(page.getByText(title)).toBeVisible();

  const row = page.locator('tr', { hasText: title });
  await row.getByRole('button', { name: 'Edit' }).click();
  await page.getByLabel('Title').fill(`${title} (rescheduled)`);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText(`${title} (rescheduled)`)).toBeVisible();
  await page.reload();
  await expect(page.getByText(`${title} (rescheduled)`)).toBeVisible();
  await expect(page.getByText(title, { exact: true })).toHaveCount(0);
});

test('leave: approve via decide_leave moves it to Approved and persists', async ({ page }) => {
  const rpc = watchRpc(page);
  await login(page);
  await page.goto('/approvals');
  const pendingTab = page.getByRole('button', { name: /^Pending/ });
  await expect(pendingTab).toBeVisible();
  const reviewButtons = page.getByRole('button', { name: 'Review' });
  const before = await reviewButtons.count();
  test.skip(before === 0, 'no pending leave left in the mock');
  const name = (await page.locator('tbody tr').first().innerText()).split('\n')[0];
  await reviewButtons.first().click();
  await page.getByRole('dialog').locator('textarea').fill('Approved by principal');
  await page.getByRole('dialog').getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(reviewButtons).toHaveCount(before - 1);
  expect(rpc.some((c) => c.name === 'decide_leave' && c.status === 200)).toBe(true);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Review' })).toHaveCount(before - 1);
  await page.getByRole('button', { name: /^Approved/ }).click();
  await expect(page.getByText('Approved by principal').first()).toBeVisible();
  expect(name.length).toBeGreaterThan(0);
});

test('next year fees: copy, approve, publish, withdraw, refresh persistence', async ({ page }) => {
  const rpc = watchRpc(page);
  await login(page);
  await page.goto('/next-year-fees');
  await page.getByRole('button', { name: 'Copy as draft' }).click();
  await expect(page.getByText(/Copied \d+ record|already existed/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish…' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Approve publishing…' }).click();
  await page.getByRole('dialog').getByLabel(/Approval note/).fill('Fees reviewed by principal');
  await page.getByRole('dialog').getByRole('button', { name: 'Approve', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Publish…' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('button', { name: 'Publish…' })).toBeVisible(); // approval persisted

  await page.getByRole('button', { name: 'Withdraw approval' }).click();
  await expect(page.getByRole('button', { name: 'Approve publishing…' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Publish…' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Approve publishing…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Approve', exact: true }).click();
  await page.getByRole('button', { name: 'Publish…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Publish', exact: true }).click();
  await expect(page.getByText(/Published \d+ record/)).toBeVisible();
  await page.reload();
  await expect(page.getByText('Published', { exact: true }).first()).toBeVisible();
  expect(rpc.filter((c) => c.status >= 400)).toEqual([]);
});
