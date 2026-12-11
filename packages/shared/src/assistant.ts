import { z } from 'zod'
import type { Capabilities } from './permissions'
import {
  GUIDE_TARGETS,
  isGuideTargetId,
  type GuideTargetDef,
  type GuideTargetId
} from './guide-targets'

export const ASSISTANT_MESSAGE_MAX = 500
export const ASSISTANT_HISTORY_MAX = 6
export const ASSISTANT_HISTORY_TEXT_MAX = 1000
export const ASSISTANT_PAGE_MAX = 200
export const ASSISTANT_ANSWER_MAX = 1200
export const ASSISTANT_MAX_STEPS = 8
export const GUIDE_STEP_TEXT_MAX = 60
export const GUIDE_STEP_TITLE_MAX = 80
export const GUIDE_STEP_BODY_MAX = 300

/** Bước của lộ trình (đầu ra mô hình, dạng thô trước khi lọc). */
export const guideStepSchema = z.object({
  target: z.string(),
  text: z.string().max(GUIDE_STEP_TEXT_MAX).optional(),
  title: z.string().min(1).max(GUIDE_STEP_TITLE_MAX),
  body: z.string().max(GUIDE_STEP_BODY_MAX)
})
/** Bước đã qua `filterSteps`: `target` là id có trong catalog. */
export type GuideStep = Omit<z.infer<typeof guideStepSchema>, 'target'> & { target: GuideTargetId }

export const assistantChatSchema = z.object({
  message: z.string().trim().min(1).max(ASSISTANT_MESSAGE_MAX),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        text: z.string().max(ASSISTANT_HISTORY_TEXT_MAX)
      })
    )
    .max(ASSISTANT_HISTORY_MAX)
    .default([]),
  page: z.string().max(ASSISTANT_PAGE_MAX).default('/')
})
export type AssistantChatInput = z.infer<typeof assistantChatSchema>

export type AssistantReply = {
  kind: 'chat' | 'guide'
  answer: string
  steps: GuideStep[]
}

const EMAIL_RE = /[^\s@<>()[\]",;:]+@[^\s@<>()[\]",;:]+\.[^\s@<>()[\]",;:]+/g
// Dãy từ 9 chữ số liền trở lên, cho phép một dấu cách/chấm giữa các chữ số (SĐT, CCCD).
const LONG_NUMBER_RE = /(?<!\d)\d(?:[ .]?\d){8,}(?!\d)/g

/** Che email và dãy số dài trước khi gửi cho mô hình AI bên ngoài. */
export function redactForAi(text: string): string {
  return text.replace(EMAIL_RE, '[email]').replace(LONG_NUMBER_RE, '[số]')
}

export type GuideViewer = {
  guest: boolean
  /** Quyền của người đăng nhập; `null` khi khách (hoặc chưa rõ). */
  capabilities: Capabilities | null
}

function allowedFor(def: GuideTargetDef, viewer: GuideViewer): boolean {
  const guestTarget = 'guest' in def && def.guest === true
  if (viewer.guest) return guestTarget
  if (guestTarget) return false
  // Đã đăng nhập nhưng chưa dùng được app (chờ duyệt...): không có quyền ⇒ không có bước nào.
  const caps = viewer.capabilities
  if (!caps) return false
  if (!def.capability) return true
  const need: readonly (keyof Capabilities)[] = Array.isArray(def.capability)
    ? def.capability
    : [def.capability as keyof Capabilities]
  return need.some((k) => caps[k] === true)
}

/**
 * Lọc và chuẩn hóa bước do mô hình đề xuất: bỏ id lạ, bỏ bước người hỏi không thấy được
 * (thiếu quyền; trang khách với người đã đăng nhập và ngược lại), sửa trường thiếu/quá dài, cắt còn 8.
 */
export function filterSteps(steps: unknown[], viewer: GuideViewer): GuideStep[] {
  const out: GuideStep[] = []
  for (const raw of steps) {
    if (out.length >= ASSISTANT_MAX_STEPS) break
    if (!raw || typeof raw !== 'object') continue
    const r = raw as Record<string, unknown>
    if (!isGuideTargetId(r.target)) continue
    const def: GuideTargetDef = GUIDE_TARGETS[r.target]
    if (!allowedFor(def, viewer)) continue
    const str = (v: unknown, max: number): string =>
      typeof v === 'string' ? v.trim().slice(0, max) : ''
    const text = str(r.text, GUIDE_STEP_TEXT_MAX)
    out.push({
      target: r.target,
      ...(text ? { text } : {}),
      title: str(r.title, GUIDE_STEP_TITLE_MAX) || def.label.slice(0, GUIDE_STEP_TITLE_MAX),
      body: str(r.body, GUIDE_STEP_BODY_MAX)
    })
  }
  return out
}
