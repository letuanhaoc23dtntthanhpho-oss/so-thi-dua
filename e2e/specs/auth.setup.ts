import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { expect, request, test as setup } from '@playwright/test'
import { BASE_URL, E2E_PASSWORD } from '../support/env'
import { allActors, authFile, readManifest } from '../support/manifest'

setup('đăng nhập sẵn mọi tài khoản', async () => {
  for (const actor of allActors(readManifest())) {
    const ctx = await request.newContext({ baseURL: BASE_URL })
    const res = await ctx.post('/api/v1/auth/login', {
      headers: { 'X-App': 'sotd' },
      data: { email: actor.email, password: E2E_PASSWORD }
    })
    expect(res.status(), `đăng nhập ${actor.email}`).toBe(200)
    const file = authFile(actor)
    mkdirSync(dirname(file), { recursive: true })
    await ctx.storageState({ path: file })
    await ctx.dispose()
  }
})
