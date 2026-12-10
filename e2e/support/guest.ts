import type { Browser, Page, TestInfo } from '@playwright/test'

/** Trang khách (chưa đăng nhập) theo đúng khung nhìn của project hiện tại. */
export async function guestPage(
  browser: Browser,
  testInfo: TestInfo
): Promise<{ page: Page; close: () => Promise<void> }> {
  const u = testInfo.project.use
  const context = await browser.newContext({
    ...(u.viewport ? { viewport: u.viewport } : {}),
    ...(u.isMobile !== undefined ? { isMobile: u.isMobile } : {}),
    ...(u.hasTouch !== undefined ? { hasTouch: u.hasTouch } : {}),
    ...(u.deviceScaleFactor !== undefined ? { deviceScaleFactor: u.deviceScaleFactor } : {}),
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    baseURL: u.baseURL as string
  })
  return { page: await context.newPage(), close: () => context.close() }
}
