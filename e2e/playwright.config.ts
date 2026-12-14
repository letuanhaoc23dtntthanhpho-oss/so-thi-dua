import { join } from 'node:path'
import { defineConfig, devices } from '@playwright/test'
import {
  API_URL,
  BASE_URL,
  CACHE_DIR,
  E2E_API_PORT,
  E2E_DATABASE_URL,
  E2E_WEB_PORT,
  MAIL_DIR,
  STORAGE_DIR,
  WEB_OUT_DIR
} from './support/env'

const withSetup = { dependencies: ['setup'], testIgnore: /auth\.setup\.ts/ }

export default defineConfig({
  testDir: 'specs',
  workers: 1,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never', outputFolder: join(CACHE_DIR, 'report') }]],
  outputDir: join(CACHE_DIR, 'results'),
  use: {
    baseURL: BASE_URL,
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure'
  },
  projects: [
    { name: 'setup', testMatch: /auth\.setup\.ts/ },
    {
      name: 'mobile',
      ...withSetup,
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        deviceScaleFactor: 3,
        userAgent: devices['Pixel 7'].userAgent
      }
    },
    {
      name: 'tablet',
      ...withSetup,
      use: { viewport: { width: 820, height: 1180 }, hasTouch: true }
    },
    { name: 'desktop', ...withSetup, use: { viewport: { width: 1440, height: 900 } } },
    {
      name: 'webkit-mobile',
      ...withSetup,
      testMatch: /(smoke|leave-flow)\.spec\.ts/,
      use: {
        browserName: 'webkit',
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true
      }
    }
  ],
  webServer: [
    {
      command: 'pnpm --filter @sotd/api exec tsx src/server.ts',
      url: `${API_URL}/api/v1/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        NODE_ENV: 'development',
        PORT: String(E2E_API_PORT),
        DATABASE_URL: E2E_DATABASE_URL,
        AI_PROVIDER: 'fake',
        MAIL_OUTBOX_DIR: MAIL_DIR,
        STORAGE_DIR,
        OTP_SECRET: 'e2e-otp-secret-0123456789',
        FILE_URL_SECRET: 'e2e-file-url-secret-0123456789abcdef',
        SESSION_COOKIE_SECURE: 'false',
        TRUST_PROXY: 'false',
        LOGIN_IP_LIMIT_MAX: '100000',
        APP_ORIGIN: BASE_URL,
        E2E_FAKE_GOOGLE: '1',
        E2E_FAKE_ASSISTANT: '1',
        E2E_FAKE_CONVERTER: '1'
      }
    },
    {
      command: `pnpm --filter @sotd/web exec vite build --outDir "${WEB_OUT_DIR}" --emptyOutDir && pnpm --filter @sotd/web exec vite preview --outDir "${WEB_OUT_DIR}" --port ${E2E_WEB_PORT} --strictPort`,
      url: BASE_URL,
      reuseExistingServer: false,
      timeout: 180_000,
      env: { SOTD_API_PROXY: API_URL }
    }
  ]
})
