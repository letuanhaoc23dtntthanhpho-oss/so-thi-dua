import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import type { Locator, Page, TestInfo } from '@playwright/test'
import { horizontalOverflow, seriousViolations } from '../support/axe'
import { expect, test } from '../support/fixtures'
import type { E2eActor, E2eLane } from '../support/manifest'
import { rowOrCard, settle } from '../support/pages'

// Đánh giá nhân sự (D-125). Mỗi làn có tổ riêng (1 tổ trưởng, 2 thành viên); Hiệu trưởng dùng chung.
// Ảnh chụp từng màn: đặt E2E_SHOTS_DIR để ghi ra thư mục đó (mặc định không chụp).

const SHOTS = process.env.E2E_SHOTS_DIR
const CRITERIA = ['I.1', 'I.2', 'II.1', 'II.2', 'II.3', 'II.4', 'III.1', 'III.2', 'III.3', 'III.4']
const API = { 'X-App': 'sotd' }

const monthNow = (): string => new Date(Date.now() + 7 * 3_600_000).toISOString().slice(0, 7)

async function shot(page: Page, info: TestInfo, name: string, focus?: Locator): Promise<void> {
  if (!SHOTS) return
  mkdirSync(SHOTS, { recursive: true })
  const path = join(SHOTS, `${info.project.name}-${name}.png`)
  if (focus) {
    await focus.scrollIntoViewIfNeeded()
    await page.screenshot({ path })
  } else {
    await page.screenshot({ path, fullPage: info.project.name !== 'mobile' })
  }
}

async function pickLevel(page: Page, key: string, level: number): Promise<void> {
  await page
    .getByTestId(`criterion-${key}`)
    .locator('label')
    .filter({ hasText: new RegExp(`^Mức ${level} \\(`) })
    .click()
}

async function fillAllLevel1(page: Page): Promise<void> {
  for (const k of CRITERIA) await pickLevel(page, k, 1)
}

/** Tổ trưởng giao việc qua API (dùng cho điện thoại, nơi màn Giao việc chỉ hiện lời nhắn). */
async function assignViaApi(
  page: Page,
  member: E2eActor,
  tasks: { name: string; unit: string; assigned: number }[]
): Promise<void> {
  const res = await page.request.put('/api/v1/staff-eval/assignments', {
    headers: API,
    data: {
      month: monthNow(),
      members: [
        {
          userId: member.id,
          baseRevision: null,
          excludedReason: null,
          tasks: tasks.map((t) => ({ workItemId: null, coefficient: 1, note: null, ...t }))
        }
      ]
    }
  })
  expect(res.status(), await res.text()).toBe(200)
}

async function openRowEvaluation(page: Page, name: string): Promise<void> {
  const row = rowOrCard(page, name)
  await expect(row).toBeVisible()
  await row.getByRole('button', { name: 'Đánh giá' }).click()
  await expect(page).toHaveURL(/\/danh-gia\/phieu\//)
  await settle(page)
}

test.describe('Đánh giá nhân sự', () => {
  test('(a) giao việc, tự chấm, tổ sửa một điểm, Hiệu trưởng duyệt, thành viên thấy 3 cột điểm', async ({
    pageAs,
    lane,
    manifest
  }, info) => {
    const lead = await pageAs(lane.staffLead)
    test.skip((lead.viewportSize()?.width ?? 0) < 768, 'Giao việc chỉ có trên máy tính')
    const member = lane.staffMember
    const task = 'Việc kiểm thử A'

    await test.step('tổ trưởng giao 10 việc, hệ số 1', async () => {
      await lead.goto('/danh-gia/giao-viec')
      await settle(lead)
      await lead.getByRole('button', { name: new RegExp(member.fullName) }).click()
      await lead.getByRole('button', { name: 'Thêm việc tự do' }).click()
      await lead.getByLabel('Tên việc tự do').fill(task)
      await lead.getByLabel(/^Đơn vị:/).fill('việc')
      await lead.getByLabel(/^Số lượng:/).fill('10')
      await shot(lead, info, 'giao-viec')
      await lead.getByRole('button', { name: 'Lưu việc của 1 người' }).click()
      await expect(lead.getByText('Đã lưu việc của 1 người')).toBeVisible()
    })

    const me = await pageAs(member)
    await test.step('thành viên tự chấm và nộp', async () => {
      await me.goto('/danh-gia/phieu-cua-toi')
      await settle(me)
      await expect(me.getByLabel(`Hoàn thành: ${task}`, { exact: true })).toBeVisible()
      await shot(me, info, 'phieu-trong')
      await fillAllLevel1(me)
      await me.getByLabel(`Hoàn thành: ${task}`, { exact: true }).fill('9')
      await me.getByRole('button', { name: `Có sai sót: ${task}` }).click()
      await me.getByLabel(`Số việc chất lượng 75%: ${task}`, { exact: true }).fill('1')
      // Tay: a = 9/10 = 90; b = (8 + 0,75)/10 = 87,5; c = 9/10 = 90; TC2 = (90+87,5+90)/3 × 0,7 = 62,42; TC1 = 30
      const card = me.getByTestId('score-card')
      await expect(card).toContainText('62,42')
      await expect(card).toContainText('92,42')
      await expect(card).toContainText('Hoàn thành xuất sắc nhiệm vụ')
      await shot(me, info, 'tu-cham')
      await me.getByRole('button', { name: 'Nộp phiếu' }).click()
      await me.getByRole('dialog').getByRole('button', { name: 'Nộp phiếu' }).click()
      await expect(me.getByText('Đã nộp phiếu')).toBeVisible()
    })

    await test.step('tổ trưởng sửa tiêu chí I.1 xuống mức 4 kèm lý do, hoàn tất', async () => {
      await lead.goto('/danh-gia/to-cua-toi')
      await settle(lead)
      await shot(lead, info, 'to-cua-toi')
      await openRowEvaluation(lead, member.fullName)
      await pickLevel(lead, 'I.1', 4)
      // I.1 mức 4 = 2 điểm (mất 3): TC1 = 27; tổng 27 + 62,42 = 89,42
      await expect(lead.getByTestId('score-card').filter({ hasText: 'Điểm của tổ' })).toContainText(
        '89,42'
      )
      await lead.locator('#change-reason').fill('Có nhắc nhở về nội quy trong tháng')
      await shot(lead, info, 'to-danh-gia')
      await lead.getByRole('button', { name: 'Hoàn tất đánh giá' }).click()
      await expect(lead.getByText('Đã hoàn tất đánh giá của tổ')).toBeVisible()
    })

    await test.step('Hiệu trưởng duyệt', async () => {
      const ht = await pageAs(manifest.principal)
      await ht.goto(`/danh-gia/to-cua-toi?to=${lane.department.id}`)
      await settle(ht)
      await shot(ht, info, 'toan-truong')
      await openRowEvaluation(ht, member.fullName)
      await shot(ht, info, 'hieu-truong-duyet')
      await ht.getByRole('button', { name: 'Duyệt', exact: true }).click()
      await ht.getByRole('dialog').getByRole('button', { name: 'Duyệt', exact: true }).click()
      await expect(ht.getByText('Đã duyệt phiếu')).toBeVisible()
    })

    await test.step('thành viên thấy 3 cột điểm và mức xếp loại', async () => {
      await me.reload()
      await settle(me)
      const result = me.getByTestId('result-columns')
      await expect(result).toBeVisible()
      const cells = (label: string) =>
        result.getByRole('row').filter({ hasText: label }).getByRole('cell').allTextContents()
      expect(await cells('Tiêu chí 1')).toEqual(['Tiêu chí 1 (/30)', '30', '27', '27'])
      expect(await cells('Tiêu chí 2')).toEqual(['Tiêu chí 2 (/70)', '62,42', '62,42', '62,42'])
      expect(await cells('Tổng điểm')).toEqual(['Tổng điểm (/100)', '92,42', '89,42', '89,42'])
      expect(await cells('Xếp loại')).toEqual([
        'Xếp loại',
        'Hoàn thành xuất sắc nhiệm vụ',
        'Hoàn thành tốt nhiệm vụ',
        'Hoàn thành tốt nhiệm vụ'
      ])
      await shot(me, info, 'ket-qua')
    })
  })

  test('(b) điện thoại: thẻ từng việc, không cuộn ngang, nộp được', async ({
    pageAs,
    lane
  }, info) => {
    const lead = await pageAs(lane.staffLead)
    test.skip((lead.viewportSize()?.width ?? 1024) >= 768, 'Chỉ chạy trên điện thoại')
    const member = lane.staffMember
    await assignViaApi(lead, member, [
      { name: 'Việc thẻ 1', unit: 'bài', assigned: 6 },
      { name: 'Việc thẻ 2', unit: 'buổi', assigned: 3 }
    ])
    const me = await pageAs(member)
    await me.goto('/danh-gia/phieu-cua-toi')
    await settle(me)
    await expect(me.getByTestId('task-card')).toHaveCount(2)
    await expect(me.getByRole('table', { name: /Việc được giao/ })).toHaveCount(0)
    expect(await horizontalOverflow(me)).toBeLessThanOrEqual(0)
    await shot(me, info, 'phieu-trong')
    await shot(me, info, 'the-viec', me.getByTestId('task-card').first())
    await fillAllLevel1(me)
    await me.getByLabel('Hoàn thành: Việc thẻ 1', { exact: true }).fill('6')
    await me.getByLabel('Hoàn thành: Việc thẻ 2', { exact: true }).fill('3')
    expect(await horizontalOverflow(me)).toBeLessThanOrEqual(0)
    const card = me.getByTestId('score-card')
    await expect(card).toContainText('100')
    await shot(me, info, 'tu-cham')
    await shot(me, info, 'the-viec-da-nhap', me.getByTestId('task-card').last())
    await me.getByRole('button', { name: 'Nộp phiếu' }).click()
    await me.getByRole('dialog').getByRole('button', { name: 'Nộp phiếu' }).click()
    await expect(me.getByText('Đã nộp phiếu')).toBeVisible()
    await expect(me.getByRole('button', { name: 'Rút lại' })).toBeVisible()
    expect(await horizontalOverflow(me)).toBeLessThanOrEqual(0)
    await shot(me, info, 'da-nop')
    // Màn Giao việc chỉ hiện lời nhắn dùng máy tính
    await lead.goto('/danh-gia/giao-viec')
    await expect(lead.getByText('Giao việc cần dùng máy tính')).toBeVisible()
    await shot(lead, info, 'giao-viec-dien-thoai')
  })

  test('(c) học sinh bị chặn; thành viên không mở được phiếu người khác', async ({
    pageAs,
    lane
  }, info) => {
    const student = await pageAs(lane.studentResults)
    await student.goto('/danh-gia')
    await settle(student)
    await expect(student).not.toHaveURL(/\/danh-gia/)
    await expect(student.getByText('Phiếu của tôi')).toHaveCount(0)
    for (const path of [
      `/api/v1/staff-eval/mine?month=${monthNow()}`,
      `/api/v1/staff-eval/rows?month=${monthNow()}`,
      '/api/v1/staff-eval/config',
      `/api/v1/staff-eval/evaluations/${lane.peerEvaluationId}`
    ]) {
      const res = await student.request.get(path)
      expect(res.status(), path).toBe(403)
    }

    const me = await pageAs(lane.staffMember)
    const api = await me.request.get(`/api/v1/staff-eval/evaluations/${lane.peerEvaluationId}`)
    expect([403, 404]).toContain(api.status())
    expect(await api.text()).not.toContain(lane.staffPeer.fullName)
    await me.goto(`/danh-gia/phieu/${lane.peerEvaluationId}`)
    await settle(me)
    await expect(me.getByText(lane.staffPeer.fullName)).toHaveCount(0)
    await expect(me.getByTestId('score-card')).toHaveCount(0)
    await shot(me, info, 'phieu-nguoi-khac')
    // thành viên không có quyền duyệt hay xem cả tổ
    const rows = await me.request.get(`/api/v1/staff-eval/rows?month=${monthNow()}`)
    expect(rows.status()).toBe(403)
  })

  test('(d) Quản trị thấy tiến độ nhưng không thấy điểm', async ({
    pageAs,
    manifest,
    lane
  }, info) => {
    const admin = await pageAs(manifest.admin)
    const res = await admin.request.get(
      `/api/v1/staff-eval/rows?month=${monthNow()}&departmentId=${lane.department.id}`
    )
    expect(res.status()).toBe(200)
    const body = (await res.json()) as {
      rows: {
        userId: string
        status: string | null
        taskCount: number
        selfTotal: number | null
        teamTotal: number | null
        finalTotal: number | null
        rank: string | null
        canOpen: boolean
        evaluationId: string | null
      }[]
    }
    expect(body.rows.length).toBe(3)
    const peer = body.rows.find((r) => r.userId === lane.staffPeer.id)
    expect(peer?.status).toBe('DRAFT')
    expect(peer?.taskCount).toBe(1)
    for (const r of body.rows) {
      expect([r.selfTotal, r.teamTotal, r.finalTotal, r.rank]).toEqual([null, null, null, null])
      expect(r.canOpen).toBe(false)
    }
    const open = await admin.request.get(`/api/v1/staff-eval/evaluations/${lane.peerEvaluationId}`)
    expect(open.status()).toBe(403)
    await admin.goto(`/danh-gia/phieu/${lane.peerEvaluationId}`)
    await settle(admin)
    await expect(admin.getByTestId('score-card')).toHaveCount(0)
    await admin.goto('/danh-gia')
    await settle(admin)
    // Màn mặc định là Tiến độ nộp: có người và trạng thái, không có cột điểm hay xếp loại.
    await expect(admin).toHaveURL(/\/danh-gia\/tien-do/)
    await expect(admin.getByText('Trạng thái').first()).toBeVisible()
    for (const label of ['Toàn trường', 'Tự chấm', 'Tổ chấm', 'Xếp loại'])
      await expect(admin.getByText(label, { exact: true })).toHaveCount(0)
    await shot(admin, info, 'quan-tri-tien-do')
    await admin.goto('/danh-gia/cau-hinh')
    await settle(admin)
    await shot(admin, info, 'quan-tri-cau-hinh')
  })

  test.describe('(e) axe và bố cục', () => {
    const screens: {
      name: string
      who: (m: import('../support/manifest').E2eManifest, l: E2eLane) => E2eActor
      path: (l: E2eLane) => string
      ready: RegExp | string
    }[] = [
      {
        name: 'phieu-cua-toi',
        who: (_m, l) => l.staffPeer,
        path: () => '/danh-gia/phieu-cua-toi',
        ready: 'Phần I. Tiêu chí chung (30 điểm)'
      },
      {
        name: 'to-cua-toi',
        who: (_m, l) => l.staffLead,
        path: () => '/danh-gia/to-cua-toi',
        ready: /Đã nộp \d+\/\d+/
      },
      {
        name: 'giao-viec',
        who: (_m, l) => l.staffLead,
        path: () => '/danh-gia/giao-viec',
        ready: /Người được giao|Giao việc cần dùng máy tính/
      },
      {
        name: 'phieu-tu-to',
        who: (_m, l) => l.staffLead,
        path: (l) => `/danh-gia/phieu/${l.peerEvaluationId}`,
        ready: 'Phần I. Tiêu chí chung (30 điểm)'
      },
      {
        name: 'toan-truong',
        who: (m) => m.principal,
        path: (l) => `/danh-gia/to-cua-toi?to=${l.department.id}`,
        ready: /Đã nộp \d+\/\d+/
      },
      {
        name: 'cau-hinh',
        who: (m) => m.admin,
        path: () => '/danh-gia/cau-hinh',
        ready: 'Nhân sự'
      }
    ]
    for (const s of screens) {
      test(`axe và không tràn ngang: ${s.name}`, async ({ pageAs, manifest, lane }, info) => {
        const page = await pageAs(s.who(manifest, lane))
        await page.goto(s.path(lane))
        await settle(page)
        await expect(page.getByText(s.ready).first()).toBeVisible()
        expect(await seriousViolations(page)).toEqual([])
        if (info.project.name === 'mobile') {
          expect(await horizontalOverflow(page)).toBeLessThanOrEqual(0)
        }
        await shot(page, info, `a11y-${s.name}`)
      })
    }
  })
})
