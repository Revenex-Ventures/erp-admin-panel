import { expect, test } from '@playwright/test';
import { login, MOCK } from './helpers';

test('Admin can allocate and release a student without changing reserved seat count', async ({ page }) => {
  await login(page);
  await page.goto('/transport');
  const north = page.getByRole('row').filter({ hasText: 'North Loop' });
  await expect(north).toContainText('32/40');
  await north.getByRole('button', { name: 'Students', exact: true }).click();
  const panel = page.getByRole('dialog', { name: /Student allocations/ });
  await panel.getByLabel('Find student').fill('DEMO-001');
  const candidate = panel.getByRole('listitem').filter({ hasText: 'Demo Student' });
  await candidate.getByRole('button', { name: 'Select', exact: true }).click();
  await panel.getByLabel('Reason for change').fill('Synthetic allocation verification');
  await panel.getByRole('button', { name: 'Save allocation' }).click();
  await expect(panel.getByRole('button', { name: 'Move or remove' })).toBeVisible();
  await expect(north).toContainText('33/40');
  await panel.getByRole('button', { name: 'Move or remove' }).click();
  await panel.getByLabel('Reason for change').fill('Synthetic allocation released');
  await panel.getByRole('button', { name: 'Remove allocation' }).click();
  await expect(north).toContainText('32/40');
  const response = await page.request.get(`${MOCK}/rest/v1/transport_allocations?select=*`);
  expect(await response.json()).toEqual([]);
});
