import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const projectRoot = import.meta.dirname;
const port = Number(process.env.E2E_PORT || 4173);
const baseURL = `http://127.0.0.1:${port}`;

export default defineConfig({
  testDir: path.join(projectRoot, 'tests/e2e'),
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  expect: {
    timeout: 10_000,
  },
  reporter: [['list'], ['html', { outputFolder: 'playwright-report', open: 'never' }]],
  use: {
    baseURL,
    browserName: 'chromium',
    headless: true,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: {
    command: 'bun run scripts/e2e-server.ts',
    url: `${baseURL}/api/ready`,
    reuseExistingServer: false,
    timeout: 120_000,
    stdout: 'ignore',
    stderr: 'ignore',
    env: {
      NODE_ENV: 'test',
      E2E_PORT: String(port),
      SESSION_SECRET:
        'e2e-session-secret-that-is-at-least-32-characters-long',
      DEPLOYMENT_MODE: 'dedicated',
      BROKER_ADMIN_PASSCODE: '',
      TENANT_INVITE_CODE: '',
      SUPABASE_URL: '',
      SUPABASE_SERVICE_ROLE_KEY: '',
    },
  },
});
