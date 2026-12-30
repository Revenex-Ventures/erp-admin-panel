// Real Chromium against the isolated local stack. Passwords remain in .local.
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { chromium } from '@playwright/test';

const passwords = JSON.parse(await readFile('.local/revenex-acceptance-accounts.json', 'utf8'));
const base = 'http://127.0.0.1:3000';
const roles = { principal: '/', admin: '/', parent: '/parent', accountant: '/accountant' };
await mkdir('.local/demo-evidence', { recursive: true });
const browser = await chromium.launch();
let passed = 0;
try {
  for (const [role, route] of Object.entries(roles)) {
    for (const method of ['email', 'school-id']) {
      const page = await browser.newPage();
      try {
        await page.goto(base + '/login');
        if (method === 'school-id') {
          await page.getByRole('button', { name: 'Sign in with school ID' }).click();
          await page.getByLabel('Login ID').fill(role.toUpperCase());
        } else {
          await page.getByLabel('Email', { exact: true }).fill(role + '@revenex.test');
        }
        await page.getByLabel('Password', { exact: true }).fill(passwords[role + '@revenex.test']);
        await page.getByRole('button', { name: 'Sign in', exact: true }).click();
        await page.waitForURL(base + route, { timeout: 18000 });
        assert.equal(await page.getByLabel('Authenticator code').count(), 0);
        await page.getByRole('button', { name: 'Sign out', exact: true }).waitFor({ timeout: 12000 });
        await page.reload();
        await page.getByRole('button', { name: 'Sign out', exact: true }).waitFor({ timeout: 12000 });
        const screenshot = `.local/demo-evidence/erp-${role}-${method}.png`;
        await page.screenshot({ path: screenshot });
        const png = await readFile(screenshot);
        assert.equal(png.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
        console.log(`PASS ${role} ${method}: dashboard, reload, no authenticator, valid PNG`);
        passed++;
        await page.getByRole('button', { name: 'Sign out', exact: true }).click();
        await page.waitForURL(base + '/login', { timeout: 12000 });
      } catch (error) {
        console.error(`FAIL ${role} ${method}: URL ${page.url()}; view ${JSON.stringify((await page.locator('body').innerText()).slice(0, 500))}`);
        throw error;
      } finally {
        await page.close();
      }
    }
  }
} finally {
  await browser.close();
}
console.log(`${passed}/${Object.keys(roles).length * 2} ERP demo browser journeys passed`);
