import { defineConfig, devices } from '@playwright/test';

/**
 * E2E contra el backend real y una BD propia (`cityfix_e2e`) que debe existir antes de empezar; el setup aplica migraciones y siembra sin borrar datos.
 * Variables: E2E_DATABASE_URL, E2E_API_PORT (3100), E2E_WEB_PORT (5190).
 */
const API_PORT = Number(process.env.E2E_API_PORT ?? 3100);
const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 5190);
export const E2E_DATABASE_URL = process.env.E2E_DATABASE_URL ?? 'postgresql://cityfix:cityfix@localhost:5432/cityfix_e2e';
export const API_URL = `http://localhost:${API_PORT}/api`;

export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  fullyParallel: false,
  workers: 1, // todos los tests comparten la misma BD
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    locale: 'es-MX',
    timezoneId: 'America/Mexico_City',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'npx prisma migrate deploy && npx tsx src/server.ts',
      cwd: '../backend',
      url: `${API_URL}/health`,
      reuseExistingServer: !process.env.CI,
      env: {
        PORT: String(API_PORT),
        DATABASE_URL: E2E_DATABASE_URL,
        JWT_ACCESS_SECRET: 'e2e-secret-e2e-secret-e2e-secret-1234',
        AUTH_RATE_LIMIT_MAX: '1000',
        API_RATE_LIMIT_MAX: '100000',
        UPLOAD_DIR: 'uploads/e2e',
      },
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort`,
      url: `http://localhost:${WEB_PORT}`,
      reuseExistingServer: !process.env.CI,
      env: { API_PROXY_TARGET: `http://localhost:${API_PORT}` },
    },
  ],
});
