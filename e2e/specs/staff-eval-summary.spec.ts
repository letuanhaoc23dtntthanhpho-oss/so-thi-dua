import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Locator, Page, TestInfo } from '@playwright/test'
import { horizontalOverflow, seriousViolations } from '../support/axe'
import { expect, test } from '../support/fixtures'
import type { E2eActor, E2eLane, E2eManifest } from '../support/manifest'
import { settle } from '../support/pages'

// Đánh giá nhân sự, Đợt 2 (D-126): xếp loại quý/năm, kiến nghị, in phiếu, xuất Excel.
// Dữ liệu: quý đã kết thúc gần nhất (lane.summaryPeriod), 3 tháng đã duyệt, điểm mức Tốt (70–89).
// Mỗi làn có hai người ở hai tổ riêng (staffRankA, staffRankB) để chốt không giẫm nhau.
// Ảnh chụp từng màn: đặt E2E_SHOTS_DIR (mặc định không chụp).

const SHOTS = process.env.E2E_SHOTS_DIR
const GOOD = 'Hoàn thành tốt nhiệm vụ'
const COMPLETED = 'Hoàn thành nhiệm vụ'
const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
const API = { 'X-App': 'sotd' }
const ROMAN = ['I', 'II', 'III', 'IV']

/** Hàng bảng (máy tính) hoặc thẻ (điện thoại; thẻ ở đây không nằm trong thẻ khác). */
const rowOrCard = (page: Page, name: RegExp | string): Locator =>
  (page.viewportSize()?.width ?? 0) >= 768
    ? page.locator('tr.ant-table-row').filter({ hasText: name })
    : page
        .locator('.ant-card')
        .filter({ hasText: name })
        .filter({ hasNot: page.locator('.ant-card') })

const yearOf = (period: string): string => period.slice(0, 4)
const quarterLabel = (period: string): string =>
  `Quý ${ROMAN[Number(period.slice(6)) - 1]} năm ${yearOf(period)}`
const summaryUrl = (lane: E2eLane, departmentId?: string): string =>
  `/danh-gia/xep-loai?ky=${lane.summaryPeriod}${departmentId ? `&to=${departmentId}` : ''}`

async function shot(page: Page, info: TestInfo, name: string): Promise<void> {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  await page.screenshot({
    path: join(SHOTS, `${info.project.name}-${name}.png`),
    fullPage: info.project.name !== 'mobile'
  })
}

async function open(page: Page, path: string, ready?: RegExp | string): Promise<void> {
  await page.goto(path)
  await settle(page)
  if (ready) await expect(page.getByText(ready).first()).toBeVisible()
}

/** Chọn người trong danh sách đang lọc theo tổ rồi chốt (cách này dùng được cả trên điện thoại). */
async function selectAllAndDecide(page: Page): Promise<void> {
  await page.getByRole('button', { name: /^Chọn tất cả người chốt được \(1\)/ }).click()
  await page.getByRole('button', { name: 'Chốt 1 người', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Chốt 1 người', exact: true }).click()
}

test.describe('Đánh giá nhân sự: xếp loại quý, năm', () => {
  test('(a) chốt theo gợi ý, người đó thấy kết quả, kiến nghị được chấp nhận, kết quả về chưa chốt', async ({
    pageAs,
    lane,
    manifest
  }, info) => {
    const who = lane.staffRankA
    const label = quarterLabel(lane.summaryPeriod)
    const content = `Kiến nghị kiểm thử xếp loại ${lane.code}`
    const reply = `Đồng ý xem lại điểm ${lane.code}`
    const ht = await pageAs(manifest.principal)

    await test.step('Hiệu trưởng mở Xếp loại quý, thấy gợi ý và chốt', async () => {
      await open(ht, summaryUrl(lane, lane.rankDepartment.id), 'Chọn tất cả người chốt được')
      const row = rowOrCard(ht, who.fullName)
      await expect(row).toBeVisible()
      await expect(row).toContainText('Gợi ý: Tốt')
      await expect(row).toContainText('Gợi ý: Tốt')
      await expect(ht.getByRole('button', { name: /^Chốt 0 người/ })).toBeDisabled()
      await shot(ht, info, 'xep-loai-hieu-truong')
      await selectAllAndDecide(ht)
      await expect(ht.getByText('Đã chốt 1 người')).toBeVisible()
      await expect(rowOrCard(ht, who.fullName)).toContainText('Bỏ chốt')
      await shot(ht, info, 'xep-loai-da-chot')
    })

    const me = await pageAs(who)
    await test.step('người được xếp loại thấy kết quả ở Cả năm của tôi và gửi kiến nghị', async () => {
      await open(me, `/danh-gia/ca-nam?nam=${yearOf(lane.summaryPeriod)}`, label)
      const card = me.locator('.ant-card').filter({ hasText: label }).filter({ hasText: GOOD })
      await expect(card.first()).toBeVisible()
      await shot(me, info, 'ca-nam')
      await me.getByRole('button', { name: 'Gửi kiến nghị' }).first().click()
      await me.getByLabel('Nội dung kiến nghị').fill(content)
      await shot(me, info, 'kien-nghi-gui')
      await me.getByRole('dialog').getByRole('button', { name: 'Gửi kiến nghị' }).click()
      await expect(me.getByText('Đã gửi kiến nghị')).toBeVisible()
      await expect(me.getByText(content)).toBeVisible()
      await expect(me.getByText('Chờ trả lời').first()).toBeVisible()
    })

    await test.step('Hiệu trưởng chấp nhận kiến nghị', async () => {
      await open(ht, '/danh-gia/kien-nghi', 'Người gửi')
      const row = rowOrCard(ht, content)
      await expect(row).toBeVisible()
      await shot(ht, info, 'kien-nghi-danh-sach')
      await row.getByRole('button', { name: 'Trả lời' }).click()
      const dialog = ht.getByRole('dialog')
      await dialog.getByLabel('Chấp nhận', { exact: true }).check()
      await expect(dialog.getByText('Kết quả xếp loại sẽ được bỏ chốt để chốt lại.')).toBeVisible()
      await dialog.getByLabel('Nội dung trả lời').fill(reply)
      await shot(ht, info, 'kien-nghi-tra-loi')
      await dialog.getByRole('button', { name: 'Gửi trả lời' }).click()
      await expect(ht.getByText('Đã chấp nhận kiến nghị')).toBeVisible()
    })

    await test.step('kết quả về chưa chốt, người gửi đọc được câu trả lời', async () => {
      await open(ht, summaryUrl(lane, lane.rankDepartment.id), 'Chọn tất cả người chốt được')
      await expect(rowOrCard(ht, who.fullName)).toContainText('Gợi ý: Tốt')
      await expect(rowOrCard(ht, who.fullName)).not.toContainText('Bỏ chốt')
      await me.reload()
      await settle(me)
      await expect(me.getByText(reply)).toBeVisible()
      await expect(me.getByText('Đã chấp nhận').first()).toBeVisible()
      await expect(me.getByText('Chưa chốt').first()).toBeVisible()
      await shot(me, info, 'ca-nam-da-tra-loi')
    })
  })

  test('(b) chốt khác gợi ý phải ghi lý do; mức cao hơn mức theo điểm bị khóa', async ({
    pageAs,
    lane,
    manifest
  }, info) => {
    const who = lane.staffRankB
    const ht = await pageAs(manifest.principal)
    await open(ht, summaryUrl(lane, lane.rankDepartmentB.id), 'Chọn tất cả người chốt được')
    const row = rowOrCard(ht, who.fullName)
    await expect(row).toContainText('Gợi ý: Tốt')

    const picker = row.getByRole('combobox', { name: `Chọn mức cho ${who.fullName}` })
    await picker.click()
    const dropdown = ht.locator('.ant-select-dropdown:not(.ant-select-dropdown-hidden)')
    await expect(
      dropdown.locator('.ant-select-item-option-disabled', {
        hasText: 'Xuất sắc'
      })
    ).toHaveCount(1)
    await dropdown.getByTitle(COMPLETED, { exact: true }).click()
    const reason = row.getByLabel(`Lý do chọn mức khác gợi ý cho ${who.fullName}`)
    await expect(reason).toBeVisible()
    await shot(ht, info, 'xep-loai-khac-goi-y')

    await ht.getByRole('button', { name: /^Chọn tất cả người chốt được \(1\)/ }).click()
    // Chưa có lý do: chặn ngay, không mở hộp xác nhận
    await ht.getByRole('button', { name: 'Chốt 1 người', exact: true }).click()
    await expect(ht.getByText(`Cần ghi lý do cho: ${who.fullName}`)).toBeVisible()
    await expect(row).not.toContainText('Bỏ chốt')

    await reason.fill('Có nhắc nhở nội quy trong quý')
    await ht.getByRole('button', { name: 'Chốt 1 người', exact: true }).click()
    await ht.getByRole('dialog').getByRole('button', { name: 'Chốt 1 người', exact: true }).click()
    await expect(ht.getByText('Đã chốt 1 người')).toBeVisible()
    const done = rowOrCard(ht, who.fullName)
    await expect(done).toContainText('Lý do: Có nhắc nhở nội quy trong quý')
    await expect(done).toContainText('Bỏ chốt')
    await shot(ht, info, 'xep-loai-da-chot-khac-goi-y')
  })

  test('(c) tổ trưởng xem bảng tổ mình, không có phần chốt, tải được file Excel', async ({
    pageAs,
    lane
  }, info) => {
    const lead = await pageAs(lane.staffLead)
    await open(lead, summaryUrl(lane), 'Điểm của kỳ là trung bình')
    await expect(rowOrCard(lead, lane.staffMember.fullName)).toBeVisible()
    await expect(lead.getByText(lane.staffRankA.fullName)).toHaveCount(0)
    await expect(lead.getByText(lane.staffRankB.fullName)).toHaveCount(0)
    for (const text of ['Chọn mức', 'Gợi ý', 'Chỉ tiêu']) {
      await expect(lead.getByText(text, { exact: false })).toHaveCount(0)
    }
    await expect(lead.getByRole('button', { name: /^Chốt/ })).toHaveCount(0)
    await expect(lead.getByRole('button', { name: /^Chọn tất cả/ })).toHaveCount(0)
    await shot(lead, info, 'xep-loai-to-truong')

    const link = lead.getByRole('link', { name: 'Xuất Excel' })
    await expect(link).toBeVisible()
    const href = await link.getAttribute('href')
    expect(href).toContain(`period=${lane.summaryPeriod}`)
    const res = await lead.request.get(href!)
    expect(res.status()).toBe(200)
    expect(res.headers()['content-type']).toContain(XLSX)
    expect((await res.body()).subarray(0, 2).toString()).toBe('PK')
    const [download] = await Promise.all([lead.waitForEvent('download'), link.click()])
    expect(download.suggestedFilename()).toBe(`xep-loai-${lane.summaryPeriod}.xlsx`)

    // Sửa đường dẫn sang người ngoài tổ: bị chặn
    const other = await lead.request.get(
      `/api/v1/staff-eval/summaries/person/${lane.staffRankA.id}?year=${yearOf(lane.summaryPeriod)}`
    )
    expect(other.status()).toBe(403)
    const decide = await lead.request.post('/api/v1/staff-eval/summaries/decide', {
      headers: API,
      data: {
        period: lane.summaryPeriod,
        acceptOverQuota: false,
        items: [{ userId: lane.staffMember.id, rank: 'GOOD', average: 80, reason: null }]
      }
    })
    expect(decide.status()).toBe(403)
  })

  test('(d) trang in Mẫu 01 và Mẫu 02 mở được, đủ tiêu đề, robot không hiện khi in', async ({
    pageAs,
    lane,
    manifest
  }, info) => {
    const ht = await pageAs(manifest.principal)
    // Robot có trên màn thường của Hiệu trưởng
    await open(ht, summaryUrl(lane))
    const robot = ht.getByRole('button', { name: 'Mở trợ lý robot' })
    await expect(robot).toBeVisible()

    await open(ht, `/in/danh-gia/thang?ids=${lane.approvedEvaluationId}`)
    await expect(
      ht.getByRole('heading', { name: 'PHIẾU THEO DÕI, ĐÁNH GIÁ CÁN BỘ, VIÊN CHỨC' })
    ).toBeVisible()
    await expect(ht.getByText('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM')).toBeVisible()
    await expect(ht.getByText(lane.staffMember.fullName).first()).toBeVisible()
    await expect(ht.getByRole('button', { name: 'In', exact: true })).toBeEnabled()
    await expect(ht.getByRole('button', { name: 'Quay lại' })).toBeVisible()
    await shot(ht, info, 'in-mau-01')
    expect(await seriousViolations(ht)).toEqual([])
    if (info.project.name === 'mobile') expect(await horizontalOverflow(ht)).toBeLessThanOrEqual(0)
    await ht.emulateMedia({ media: 'print' })
    await expect(robot).toBeHidden()
    await expect(ht.getByRole('region', { name: 'Công cụ in' })).toBeHidden()
    await expect(
      ht.getByRole('heading', { name: 'PHIẾU THEO DÕI, ĐÁNH GIÁ CÁN BỘ, VIÊN CHỨC' })
    ).toBeVisible()
    await ht.emulateMedia({ media: null })

    await open(
      ht,
      `/in/danh-gia/nam?nam=${yearOf(lane.summaryPeriod)}&nguoi=${lane.staffMember.id}`
    )
    await expect(
      ht.getByRole('heading', { name: 'PHIẾU XẾP LOẠI CHẤT LƯỢNG CÁN BỘ, VIÊN CHỨC' })
    ).toBeVisible()
    await expect(ht.getByText('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM')).toBeVisible()
    await expect(ht.getByText(lane.staffMember.fullName).first()).toBeVisible()
    await shot(ht, info, 'in-mau-02')
    expect(await seriousViolations(ht)).toEqual([])
    if (info.project.name === 'mobile') expect(await horizontalOverflow(ht)).toBeLessThanOrEqual(0)
    await ht.emulateMedia({ media: 'print' })
    await expect(robot).toBeHidden()
    await expect(
      ht.getByRole('heading', { name: 'PHIẾU XẾP LOẠI CHẤT LƯỢNG CÁN BỘ, VIÊN CHỨC' })
    ).toBeVisible()
  })

  test('(e) giáo viên thường bị chuyển khỏi Xếp loại; API trả 403', async ({ pageAs, lane }) => {
    const teacher = await pageAs(lane.staffPeer)
    await teacher.goto('/danh-gia/xep-loai')
    await settle(teacher)
    await expect(teacher).not.toHaveURL(/xep-loai/)
    await expect(teacher).toHaveURL(/\/danh-gia\/phieu-cua-toi/)
    await expect(teacher.getByText('Xếp loại quý, năm')).toHaveCount(0)
    for (const path of [
      `/api/v1/staff-eval/summaries?period=${lane.summaryPeriod}`,
      `/api/v1/staff-eval/export/summary?period=${lane.summaryPeriod}`,
      '/api/v1/staff-eval/appeals?status=OPEN'
    ]) {
      const res = await teacher.request.get(path)
      expect(res.status(), path).toBe(403)
    }
  })

  test('(f) bảng của Hiệu trưởng vừa khung ở 1440 và 1280, không cuộn ngang', async ({
    pageAs,
    lane,
    manifest
  }, info) => {
    test.skip(info.project.name !== 'desktop', 'Chỉ máy tính')
    const ht = await pageAs(manifest.principal)
    for (const width of [1440, 1280]) {
      await ht.setViewportSize({ width, height: 900 })
      for (const [name, path] of [
        ['quy', summaryUrl(lane, lane.rankDepartmentB.id)],
        ['nam', `/danh-gia/xep-loai?ky=${yearOf(lane.summaryPeriod)}&to=${lane.rankDepartmentB.id}`]
      ] as const) {
        await open(ht, path, 'Điểm của kỳ là trung bình')
        await expect(rowOrCard(ht, lane.staffRankB.fullName)).toBeVisible()
        const over = await ht.evaluate(() =>
          Array.from(document.querySelectorAll('.ant-table-content, .ant-table-body')).map(
            (el) => el.scrollWidth - el.clientWidth
          )
        )
        expect(Math.max(0, ...over), `${name} ${width}px`).toBeLessThanOrEqual(1)
        expect(await horizontalOverflow(ht)).toBeLessThanOrEqual(0)
        if (SHOTS) {
          mkdirSync(SHOTS, { recursive: true })
          await ht.screenshot({ path: join(SHOTS, `desktop-${width}-xep-loai-${name}.png`) })
        }
      }
    }
  })

  test.describe('axe và bố cục', () => {
    const screens: {
      name: string
      who: (m: E2eManifest, l: E2eLane) => E2eActor
      path: (l: E2eLane) => string
      ready: RegExp | string
    }[] = [
      {
        name: 'xep-loai-hieu-truong',
        who: (m) => m.principal,
        path: (l) => summaryUrl(l, l.rankDepartmentB.id),
        ready: 'Điểm của kỳ là trung bình'
      },
      {
        name: 'xep-loai-to-truong',
        who: (_m, l) => l.staffLead,
        path: (l) => summaryUrl(l),
        ready: 'Điểm của kỳ là trung bình'
      },
      {
        name: 'xep-loai-nam',
        who: (m) => m.principal,
        path: (l) => `/danh-gia/xep-loai?ky=${yearOf(l.summaryPeriod)}`,
        ready: 'Điểm của kỳ là trung bình'
      },
      {
        name: 'ca-nam',
        who: (_m, l) => l.staffMember,
        path: (l) => `/danh-gia/ca-nam?nam=${yearOf(l.summaryPeriod)}`,
        ready: 'Điểm trung bình cả năm'
      },
      {
        name: 'kien-nghi',
        who: (m) => m.principal,
        path: () => '/danh-gia/kien-nghi',
        ready: 'Kiến nghị chờ trả lời xếp theo hạn'
      }
    ]
    for (const s of screens) {
      test(`axe và không tràn ngang: ${s.name}`, async ({ pageAs, manifest, lane }, info) => {
        const page = await pageAs(s.who(manifest, lane))
        await open(page, s.path(lane), s.ready)
        expect(await seriousViolations(page)).toEqual([])
        expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
        await shot(page, info, `a11y-${s.name}`)
      })
    }
  })
})
