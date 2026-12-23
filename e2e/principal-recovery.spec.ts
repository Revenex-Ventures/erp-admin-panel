import { expect, test } from '@playwright/test';
import { login } from './helpers';

test('an assigned Administrator must confirm independent review before issuing a Principal reset', async ({ page }) => {
  const caseId = '10000000-0000-0000-0000-000000000036';
  let state = 'PENDING';
  const approvals: string[] = [];
  await page.route('**/functions/v1/admin-accounts', async (route) => {
    const body = route.request().postDataJSON();
    if (body.action === 'recovery_list') {
      return route.fulfill({ json: {
        authority: 'APPROVE',
        cases: [{ id: caseId, target_id: 'p1', verifier_id: 'verifier', approver_id: null,
          evidence_ref: 'SYNTH_CASE_36', state, expires_at: '2026-12-13T23:59:00Z' }],
      } });
    }
    expect(body.action).toBe('recovery_approve');
    approvals.push(body.case_id);
    state = 'COMPLETE';
    return route.fulfill({ json: { id: caseId, state } });
  });
  await login(page, 'admin@revenex.demo');
  await page.goto('/accounts');
  await page.getByRole('button', { name: 'Principal MFA recovery' }).click();
  const modal = page.getByRole('dialog', { name: 'Principal MFA recovery' });
  await expect(modal.getByText('SYNTH_CASE_36')).toBeVisible();
  await modal.getByRole('button', { name: 'Approve reset' }).click();
  const confirm = modal.getByRole('button', { name: 'Confirm reset' });
  await expect(confirm).toBeDisabled();
  expect(approvals).toEqual([]);
  await modal.getByRole('checkbox').check();
  await confirm.click();
  await expect(modal.getByText('Authenticator reset complete', { exact: true })).toBeVisible();
  expect(approvals).toEqual([caseId]);
});
