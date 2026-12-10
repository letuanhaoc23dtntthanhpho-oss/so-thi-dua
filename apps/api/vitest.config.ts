import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    fileParallelism: false,
    globalSetup: ['test/helpers/global-setup.ts'],
    env: {
      DATABASE_URL:
        process.env.DATABASE_URL_TEST ?? 'postgresql://sotd:sotd@localhost:5432/sotd_test',
      AI_PROVIDER: 'fake',
      OTP_SECRET: 'test-otp-secret-0123456789',
      LOGIN_IP_LIMIT_MAX: '100000',
      FILE_URL_SECRET: 'test-file-url-secret-0123456789abcdef'
    }
  }
})
