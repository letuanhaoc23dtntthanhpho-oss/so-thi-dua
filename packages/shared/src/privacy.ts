export const AI_PROVIDERS = ['gemini', 'claude', 'fake'] as const
export type AiProvider = (typeof AI_PROVIDERS)[number]

export const AI_PROVIDER_LABEL: Record<AiProvider, string> = {
  gemini: 'Google Gemini',
  claude: 'Anthropic Claude',
  fake: 'Chưa bật (chế độ thử, không gửi ảnh ra ngoài)'
}

/** Thông tin công khai cho trang Quyền riêng tư (`GET /public/app-info`). */
export type AppInfoDto = { aiProvider: AiProvider; privacyContact: string | null }

export const PRIVACY_PATH = '/quyen-rieng-tu'
