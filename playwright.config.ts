import { resolve } from 'node:path';
import { mkdirSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

const browserRunRoot = resolve('.local/playwright-runs', `${Date.now()}-${process.pid}`);
mkdirSync(browserRunRoot, { recursive: true });

// Browser E2E against the mock backend. Uses its own ports (mock :9998, app :5174) and a fresh
// state file so it never touches the dev mock's persisted data. MFA is required, as in production.
// Run: npm run test:e2e
export default defineConfig({
  testDir: './e2e',
  outputDir: resolve(browserRunRoot, 'artifacts'),
  timeout: 90_000,
  workers: 1,
  reporter: [['list']],
  use: { baseURL: 'http://localhost:5174', headless: true, viewport: { width: 1366, height: 800 } },
  webServer: [
    {
      command: 'node mock/supabase.mjs --fresh',
      port: 9998,
      reuseExistingServer: false,
      env: { MOCK_PORT: '9998', MOCK_STATE: resolve(browserRunRoot, 'mock-state.json') },
      timeout: 30_000,
    },
    {
      command: 'npx vite --port 5174 --strictPort',
      port: 5174,
      reuseExistingServer: false,
      env: { VITE_SUPABASE_URL: 'http://localhost:9998', VITE_SUPABASE_PUBLISHABLE_KEY: 'e2e-mock', VITE_REQUIRE_MFA: 'true' },
      timeout: 60_000,
    },
  ],
});
