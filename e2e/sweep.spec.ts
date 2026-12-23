import { expect, test } from '@playwright/test';
import { ROUTES, login } from './helpers';

test('every route opens without console errors or failed requests', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('response', (r) => {
    if (r.status() >= 400 && r.url().includes(':9998')) problems.push(`HTTP ${r.status()} ${r.request().method()} ${r.url().replace('http://localhost:9998', '')}`);
  });
  await login(page);
  for (const route of ROUTES) {
    const before = problems.length;
    await page.goto(route);
    await page.waitForLoadState('networkidle');
    await expect(page).not.toHaveURL(/\/login/);
    const body = (await page.locator('main, body').first().innerText()).trim();
    if (body.length < 20) problems.push(`${route}: page looks blank`);
    const bad = body.match(/something went wrong|failed to load|\bundefined\b|\bNaN\b|\[object/i);
    if (bad) problems.push(`${route}: suspicious text '${bad[0]}'`);
    if (problems.length > before) problems.splice(before, 0, `--- ${route}`);
  }
  expect(problems, problems.join('\n')).toEqual([]);
});

test('small screens: every route renders without horizontal page overflow', async ({ page }) => {
  await login(page);
  await page.setViewportSize({ width: 390, height: 844 });
  const overflow: string[] = [];
  for (const route of ROUTES) {
    await page.goto(route);
    await page.waitForLoadState('networkidle');
    const w = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (w > 4) overflow.push(`${route}: ${w}px wider than viewport`);
  }
  expect(overflow, overflow.join('\n')).toEqual([]);
});
