import { test as base, expect, type Page } from '@playwright/test'
import {
  authFile,
  laneOf,
  readManifest,
  type E2eActor,
  type E2eLane,
  type E2eManifest
} from './manifest'

export const MOBILE_CONTEXT = {
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 3
} as const

type Fixtures = {
  manifest: E2eManifest
  lane: E2eLane
  pageAs: (actor: E2eActor, o?: { mobile?: boolean }) => Promise<Page>
}

export const test = base.extend<Fixtures>({
  // eslint-disable-next-line no-empty-pattern
  manifest: async ({}, use) => {
    await use(readManifest())
  },
  // eslint-disable-next-line no-empty-pattern
  lane: async ({}, use, testInfo) => {
    await use(laneOf(testInfo.project.name))
  },
  pageAs: async ({ browser }, use, testInfo) => {
    const errors: string[] = []
    const contexts: Array<{ close: () => Promise<void> }> = []
    const u = testInfo.project.use
    await use(async (actor, o) => {
      const context = await browser.newContext({
        ...(u.viewport ? { viewport: u.viewport } : {}),
        ...(u.isMobile !== undefined ? { isMobile: u.isMobile } : {}),
        ...(u.hasTouch !== undefined ? { hasTouch: u.hasTouch } : {}),
        ...(u.deviceScaleFactor !== undefined ? { deviceScaleFactor: u.deviceScaleFactor } : {}),
        ...(u.userAgent ? { userAgent: u.userAgent } : {}),
        locale: 'vi-VN',
        timezoneId: 'Asia/Ho_Chi_Minh',
        baseURL: u.baseURL as string,
        storageState: authFile(actor),
        ...(o?.mobile ? MOBILE_CONTEXT : {})
      })
      contexts.push(context)
      const page = await context.newPage()
      page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
      page.on('console', (m) => {
        if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) {
          errors.push(`console: ${m.text()}`)
        }
      })
      return page
    })
    expect(errors).toEqual([])
    for (const c of contexts) await c.close()
  }
})

export { expect }
