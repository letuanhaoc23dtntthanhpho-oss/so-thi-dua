import { expect, test, MOBILE_CONTEXT } from '../support/fixtures'
import { authFile } from '../support/manifest'

test('@perf màn cổng tải ≤ 5 s trên Slow 4G', async ({ browser, manifest }, testInfo) => {
  const context = await browser.newContext({
    ...MOBILE_CONTEXT,
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    baseURL: testInfo.project.use.baseURL as string,
    storageState: authFile(manifest.guard)
  })
  const page = await context.newPage()
  const uncompressed: string[] = []
  page.on('response', (r) => {
    const url = r.url()
    if (/\.js(\?|$)/.test(url)) {
      const enc = r.headers()['content-encoding']
      if (enc !== 'gzip' && enc !== 'br') uncompressed.push(url)
    }
  })
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 150,
    downloadThroughput: (1.6 * 1024 * 1024) / 8,
    uploadThroughput: (750 * 1024) / 8
  })
  const t0 = Date.now()
  await page.goto('/hoc-vu/ra-vao-truong')
  await expect(page.getByLabel('Tìm học sinh hoặc lớp')).toBeVisible({ timeout: 15_000 })
  const elapsed = Date.now() - t0
  testInfo.annotations.push({ type: 'gate-load-ms', description: String(elapsed) })
  console.log(`gate-load-ms=${elapsed}`)
  expect(uncompressed, 'vite preview không nén; số đo không đại diện cho production').toEqual([])
  expect(elapsed).toBeLessThan(5000)
  await context.close()
})
