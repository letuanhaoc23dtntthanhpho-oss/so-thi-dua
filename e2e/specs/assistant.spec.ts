import { expect, test } from '../support/fixtures'
import { E2E_PASSWORD } from '../support/env'
import { guestPage } from '../support/guest'

// Giáo viên phụ trách nề nếp (lane.discipline) dùng robot; mặc định chỉ nhân sự (không phải học sinh) được dùng.
// Mô hình giả (E2E_FAKE_ASSISTANT=1) trả lộ trình cố định: câu hỏi có "đăng ký" → trang Đăng ký;
// còn lại → Quản lý nề nếp → Chấm điểm → chọn đối tượng.

type Page = import('@playwright/test').Page

/** Bấm vào giữa khung viền đang tô (viền không chặn bấm nên cú bấm rơi xuống đúng phần tử). */
async function clickHighlight(page: Page) {
  const highlight = page.getByTestId('tour-highlight')
  // Chờ khung đứng yên (trang còn cuộn/bố cục đang ổn định) rồi mới bấm.
  let box = await highlight.boundingBox()
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(150)
    const again = await highlight.boundingBox()
    const same =
      box && again && box.x === again.x && box.y === again.y && box.height === again.height
    box = again
    if (same) break
  }
  if (!box) throw new Error('Không có khung viền')
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
}

async function ask(page: Page, question: string) {
  await page.getByRole('button', { name: 'Mở trợ lý robot' }).click()
  await page.getByLabel('Câu hỏi cho trợ lý').fill(question)
  await page.getByRole('button', { name: 'Gửi', exact: true }).click()
}

const stepOf = (page: Page, total: number) =>
  page.getByRole('dialog', { name: new RegExp(`^Bước \\d/${total}$`) })

test('Robot dẫn đường: hỏi → Bắt đầu → viền ở menu → bấm menu sang trang → bước trong trang', async ({
  pageAs,
  lane
}) => {
  const page = await pageAs(lane.discipline)
  await page.goto('/ne-nep/xem-lai')
  await ask(page, 'Chấm điểm một phòng thế nào?')
  await expect(page.getByText('Lộ trình chỉ dẫn 3 bước')).toBeVisible()
  await page.getByRole('button', { name: 'Bắt đầu' }).click()
  // Khung chat (tấm trượt trên điện thoại) phải đóng hẳn, kẻo lớp phủ của nó nuốt cú bấm.
  await expect(page.getByLabel('Câu hỏi cho trợ lý')).toBeHidden()

  const highlight = page.getByTestId('tour-highlight')
  await expect(highlight).toBeVisible()
  await expect(highlight).toHaveCSS('pointer-events', 'none')
  const step = stepOf(page, 3)
  // Bước 1 (mở nhóm menu) tự bỏ qua trên máy tính khi menu đã mở sẵn.
  if ((await step.getAttribute('aria-label')) === 'Bước 1/3') {
    await clickHighlight(page)
  }
  await expect(step).toHaveAttribute('aria-label', 'Bước 2/3')
  await expect(highlight).toBeVisible()

  // Bấm đúng menu Chấm điểm → tự sang trang và sang bước 3.
  await clickHighlight(page)
  await expect(page).toHaveURL(/\/ne-nep\/cham-diem/)
  await expect(step).toHaveAttribute('aria-label', 'Bước 3/3')
  await expect(highlight).toBeVisible()

  // Bấm đối tượng → mở phiếu chấm (ngăn kéo), tour hoàn tất.
  await clickHighlight(page)
  await expect(page.getByTestId('tour-root')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /Lưu phiếu|Không vi phạm/ })).toBeVisible()
})

test('Nhấn Esc thì tour kết thúc', async ({ pageAs, lane }) => {
  const page = await pageAs(lane.discipline)
  await page.goto('/ne-nep/xem-lai')
  await ask(page, 'chấm điểm')
  await page.getByRole('button', { name: 'Bắt đầu' }).click()
  await expect(page.getByTestId('tour-root')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('tour-root')).toHaveCount(0)
})

// Mặc định ASSISTANT_AUDIENCE=staff (Gemini yêu cầu người dùng từ 18 tuổi): khách và học sinh không thấy robot.
const robot = (page: Page) => page.getByRole('button', { name: 'Mở trợ lý robot' })

test('Khách và học sinh không thấy robot; /assistant/chat trả 403', async ({
  browser,
  pageAs,
  lane
}, testInfo) => {
  const { page: guest, close } = await guestPage(browser, testInfo)
  await guest.goto('/dang-nhap')
  await expect(guest.getByRole('button', { name: 'Đăng nhập' })).toBeVisible()
  await guest.waitForLoadState('networkidle')
  await guest.waitForTimeout(300)
  await expect(robot(guest)).toHaveCount(0)
  const res = await guest.request.post('/api/v1/assistant/chat', {
    headers: { 'x-app': 'sotd' },
    data: { message: 'xin chào', history: [], page: '/' }
  })
  expect(res.status()).toBe(403)
  expect((await res.json()).error.code).toBe('assistant_forbidden')
  await close()

  const student = await pageAs(lane.redFlag)
  await student.goto('/ne-nep/cham-diem')
  await expect(student.getByRole('button', { name: 'Tài khoản', exact: true })).toBeVisible()
  await student.waitForTimeout(300)
  await expect(robot(student)).toHaveCount(0)
})

test('Đăng nhập giáo viên thì robot hiện (không cần tải lại); đăng xuất thì robot biến mất', async ({
  browser,
  lane
}, testInfo) => {
  const { page, close } = await guestPage(browser, testInfo)
  await page.goto('/dang-nhap')
  await page.waitForTimeout(300)
  await expect(robot(page)).toHaveCount(0)
  await page.getByLabel('Email').fill(lane.discipline.email)
  await page.getByLabel('Mật khẩu').fill(E2E_PASSWORD)
  await page.getByRole('button', { name: 'Đăng nhập' }).click()
  await expect(page).toHaveURL(/\/ne-nep\//)
  await expect(robot(page)).toBeVisible()
  await page.getByRole('button', { name: 'Tài khoản', exact: true }).click()
  await page.getByRole('button', { name: 'Đăng xuất' }).click()
  await expect(page).toHaveURL(/\/dang-nhap/)
  await expect(robot(page)).toHaveCount(0)
  await close()
})
