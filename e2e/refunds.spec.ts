import { expect, test } from '@playwright/test';
import { login } from './helpers';

test('Receipts submits an approved TEST refund and refreshes the existing reference', async ({ page }) => {
  const reference = '10000000-0000-0000-0000-000000000001';
  const receiptId = '20000000-0000-0000-0000-000000000001';
  let status = 'APPROVED';
  const actions: string[] = [];

  await page.route('**/rest/v1/fee_payment_receipts?**', route => route.fulfill({
    json: [{
      id: receiptId, order_id: '30000000-0000-0000-0000-000000000001', receipt_no: 'TEST-REFUND-E2E',
      payment_id: 'pay_E2E', amount: 10000, created_at: '2026-12-13',
    }],
    headers: { 'content-range': '0-0/1' },
  }));
  await page.route('**/rest/v1/fee_refunds?**', route => {
    expect(new URL(route.request().url()).searchParams.get('receipt_id')).toBe(`eq.${receiptId}`);
    return route.fulfill({
      json: [{ id: reference, amount: 5000, reason: 'Duplicate collection', status, requested_by: 'another-admin' }],
    });
  });
  await page.route('**/functions/v1/payment-refunds', async route => {
    const body = route.request().postDataJSON();
    expect(body.reference).toBe(reference);
    actions.push(body.action);
    status = body.action === 'execute' ? 'PENDING' : 'PROCESSED';
    await route.fulfill({ json: { reference, status } });
  });

  await login(page);
  await page.goto('/receipts');
  await page.getByRole('button', { name: 'Refunds for TEST-REFUND-E2E' }).click();
  const dialog = page.getByRole('dialog', { name: /TEST refunds/ });
  await dialog.getByRole('button', { name: 'Submit TEST refund' }).click();
  expect(actions).toEqual([]);
  await dialog.getByRole('button', { name: 'Confirm', exact: true }).click();
  await expect(dialog.getByText('PENDING', { exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Refresh provider status' }).click();
  await expect(dialog.getByText('PROCESSED', { exact: true })).toBeVisible();
  expect(actions).toEqual(['execute', 'status']);
});
