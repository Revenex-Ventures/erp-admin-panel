import { expect, test } from '@playwright/test';

const accessToken = 'header.payload.signature';
const refreshToken = 'synthetic_refresh_token_value_123456';
const tokenHash = 'synthetic_account_link_token_hash';

test('implicit recovery callback at the site root shows the password form and is scrubbed', async ({ page }) => {
  await page.goto(`/#access_token=${accessToken}&refresh_token=${refreshToken}&expires_in=3600&token_type=bearer&type=recovery`);
  await expect(page).toHaveURL(/\/auth\/account$/);
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
  await expect(page.getByLabel('New password', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => `${window.location.search}${window.location.hash}`)).toBe('');
});

test('hosted recovery session shape with short refresh token shows the password form', async ({ page }) => {
  await page.goto('/auth/account#access_token=header.payload.signature&expires_at=1800000000&expires_in=3600&refresh_token=abc123DEF456&sb=1&token_type=bearer&type=recovery', { waitUntil: 'domcontentloaded' });
  await expect(page.getByRole('heading', { name: 'Reset your password' })).toBeVisible();
  await expect(page.getByLabel('New password', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => window.location.hash)).toBe('');
});

test('token-hash callback delivered in the query string is accepted and scrubbed', async ({ page }) => {
  await page.goto(`/auth/account?type=invite&token_hash=${tokenHash}`);
  await expect(page).toHaveURL(/\/auth\/account$/);
  await expect(page.getByRole('heading', { name: 'Accept your school invitation' })).toBeVisible();
  await expect(page.getByLabel('Confirm password')).toBeVisible();
  expect(await page.evaluate(() => `${window.location.search}${window.location.hash}`)).toBe('');
});

test('expired or already-used link shows a safe message instead of the form', async ({ page }) => {
  await page.goto('/#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid');
  await expect(page).toHaveURL(/\/auth\/account$/);
  await expect(page.getByText(/expired or was already used/)).toBeVisible();
  await expect(page.getByLabel('New password')).toHaveCount(0);
  await page.getByRole('link', { name: 'Request a new password reset' }).click();
  await page.waitForURL('**/auth/forgot');
  await expect(page.getByRole('heading', { name: 'Password recovery' })).toBeVisible({ timeout: 20000 });
  await page.getByRole('link', { name: 'Go to sign-in' }).click();
  await page.waitForURL('**/login');
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible({ timeout: 20000 });
});
