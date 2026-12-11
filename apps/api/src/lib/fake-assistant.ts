import type { AssistantModel } from './assistant-model'

/**
 * Trợ lý giả CHỈ cho e2e (E2E_FAKE_ASSISTANT=1): trả lộ trình cố định, không gọi mạng.
 * Câu hỏi có "đăng ký" → lộ trình trang Đăng ký; còn lại → lộ trình Chấm điểm.
 */
export function createFakeAssistant(): AssistantModel {
  return {
    async generate({ message }) {
      if (/đăng ký|dang ky/i.test(message)) {
        return {
          kind: 'guide',
          answer: 'Mình chỉ bạn cách đăng ký nhé.',
          steps: [
            {
              target: 'register.email',
              title: 'Nhập email',
              body: 'Nhập email của bạn vào ô này.'
            },
            { target: 'register.send-code', title: 'Gửi mã', body: 'Bấm để nhận mã xác minh.' }
          ]
        }
      }
      return {
        kind: 'guide',
        answer: 'Mình chỉ bạn cách chấm điểm nhé.',
        steps: [
          { target: 'nav.discipline', title: 'Mở Quản lý nề nếp', body: 'Mở nhóm nề nếp.' },
          { target: 'nav.scoring', title: 'Mở Chấm điểm', body: 'Bấm vào mục Chấm điểm.' },
          {
            target: 'scoring.target',
            title: 'Chọn đối tượng',
            body: 'Bấm một đối tượng để mở phiếu chấm.'
          }
        ]
      }
    }
  }
}

/** Trợ lý giả nếu bật; ném lỗi khi bật nhầm (production hoặc DB không phải *_e2e). */
export function fakeAssistantFromEnv(
  e: Record<string, string | undefined> = process.env
): AssistantModel | null {
  if (e.E2E_FAKE_ASSISTANT !== '1') return null
  if (e.NODE_ENV === 'production') {
    throw new Error('E2E_FAKE_ASSISTANT=1 không được bật ở production')
  }
  const dbName = /\/([^/?#]+)(?:[?#].*)?$/.exec(e.DATABASE_URL ?? '')?.[1] ?? ''
  if (!dbName.endsWith('_e2e')) {
    throw new Error('E2E_FAKE_ASSISTANT=1 chỉ chạy với cơ sở dữ liệu có tên kết thúc _e2e')
  }
  return createFakeAssistant()
}
