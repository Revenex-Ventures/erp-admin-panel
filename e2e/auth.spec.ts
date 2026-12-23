import { expect, test } from '@playwright/test';
import { MOCK, passMfa } from './helpers';

test('MFA is required: password alone never reaches admin routes', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill('admin@revenex.demo');
  await page.getByLabel('Password').fill('DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByLabel('Authenticator code')).toBeVisible();
  await page.goto('/fees');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel('Authenticator code')).toBeVisible();
});

test('wrong TOTP code is refused, the right one lets the admin in, refresh keeps aal2', async ({ page }) => {
  const email = 'admin@revenex.demo';
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Authenticator code').fill('000000');
  await page.getByRole('button', { name: 'Verify and continue' }).click();
  await expect(page.getByText('Invalid TOTP code entered')).toBeVisible();
  await passMfa(page, email);
  await expect(page).toHaveURL(/:5174\/$/);
  await page.reload();
  await expect(page).toHaveURL(/:5174\/$/);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  // Second sign-in: factor already verified, so it is a challenge (no QR / key shown).
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('DemoPass123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('Enter the 6-digit code from your authenticator app.')).toBeVisible();
  await passMfa(page, email);
  await expect(page).toHaveURL(/:5174\/$/);
});

test('Google sign-in: callback, then MFA, then dashboard', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await expect(page).toHaveURL(new RegExp(`${MOCK}/auth/v1/authorize`));
  await page.getByLabel('Google email').fill('principal@revenex.demo');
  await page.getByRole('button', { name: 'Continue' }).click();
  await passMfa(page, 'principal@revenex.demo');
  await expect(page).toHaveURL(/:5174\/$/);
});

test('Google account with no school profile is rejected and signed out', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Continue with Google' }).click();
  await page.getByLabel('Google email').fill('stranger@gmail.com');
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByText(/No school profile is linked to this account/)).toBeVisible();
  await page.goto('/');
  await expect(page).toHaveURL(/\/login$/);
});

for (const email of ['teacher@revenex.demo']) {
  test('Teacher account is refused at web sign-in', async ({ page }) => {
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password').fill('DemoPass123!');
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByText(/web portal is for Admin, Principal, Accountant and Parent/)).toBeVisible();
    await expect(page.getByLabel('Authenticator code')).toHaveCount(0);
    await page.goto('/notices');
    await expect(page).toHaveURL(/\/login$/);
  });
}
