import { horizontalOverflow } from '../support/axe'
import { expect, test } from '../support/fixtures'
import { PAGES, settle } from '../support/pages'

test.describe('Không tràn ngang', () => {
  for (const entry of PAGES) {
    for (const route of entry.routes) {
      test(`không tràn ngang: ${entry.role} ${route}`, async ({
        pageAs,
        manifest,
        lane,
        browser
      }, testInfo) => {
        const actor = entry.actor(manifest, lane)
        let page
        if (actor) {
          page = await pageAs(actor)
        } else {
          const u = testInfo.project.use
          const ctx = await browser.newContext({
            ...(u.viewport ? { viewport: u.viewport } : {}),
            ...(u.isMobile !== undefined ? { isMobile: u.isMobile } : {}),
            locale: 'vi-VN',
            baseURL: u.baseURL as string
          })
          page = await ctx.newPage()
        }
        await page.goto(route)
        await settle(page)
        expect(await horizontalOverflow(page)).toBeLessThanOrEqual(1)
        if (!actor) await page.context().close()
      })
    }
  }
})
