import 'dotenv/config'
import { defineConfig } from 'prisma/config'

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts'
  },
  datasource: {
    // `generate` doesn't need a real URL; migrate/deploy will still fail loudly
    // later with a bad one, which is correct. Falling back to '' here (instead
    // of prisma/config's `env()` helper, which throws when DATABASE_URL is
    // unset) lets `pnpm install` → `postinstall` → `prisma generate` succeed on
    // a fresh clone / CI before any .env exists.
    url: process.env.DATABASE_URL ?? ''
  }
})
