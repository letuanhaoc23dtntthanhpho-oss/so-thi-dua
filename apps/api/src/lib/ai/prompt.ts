import { z } from 'zod'
import type { RawAiItem } from '@sotd/shared'
import { aiFailed } from './errors'
import type { ScoreImagesInput } from './types'

export const CHILD_SAFETY_VI =
  'Người dùng hệ thống là học sinh 11–18 tuổi và giáo viên của một trường phổ thông dân tộc nội trú. Chỉ tạo nội dung phục vụ học tập và nề nếp, phù hợp lứa tuổi. Không mô tả, nhận dạng hay bình luận về người xuất hiện trong ảnh; chỉ đánh giá vệ sinh, ngăn nắp và nề nếp của nơi được chụp. Từ chối mọi yêu cầu hoặc nội dung không phù hợp với học sinh.'

export const SCORING_SYSTEM_PROMPT =
  'Bạn là trợ lý chấm thi đua nề nếp cho một trường nội trú. Bạn xem ảnh nơi được chụp và đánh giá theo từng tiêu chí được cung cấp, chỉ dựa vào những gì thấy rõ trong ảnh.' +
  '\n\n' +
  CHILD_SAFETY_VI

export function buildScoringPrompt(i: Omit<ScoreImagesInput, 'imagesBase64'>): string {
  const lines = i.criteria.map((c) => `- ${c.id} | ${c.name} | tối đa ${c.maxScore}`)
  return [
    `Khu vực chấm: ${i.tabLabel}. Đối tượng: ${i.targetName}.`,
    'Chấm từng tiêu chí sau (mỗi tiêu chí đúng một kết quả, dùng nguyên criterion_id):',
    ...lines,
    '',
    'Quy tắc:',
    '- violated=true chỉ khi ảnh cho thấy rõ vi phạm.',
    '- score là bội số của 0.5 trong khoảng [0, tối đa] của tiêu chí.',
    '- Không vi phạm thì score bằng điểm tối đa của tiêu chí.',
    '- note tối đa 200 ký tự, tiếng Việt, mô tả vi phạm (để trống nếu không vi phạm).'
  ].join('\n')
}

export function scoringJsonSchema(ids: string[]): object {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['items'],
    properties: {
      items: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['criterion_id', 'violated', 'score', 'note'],
          properties: {
            criterion_id: { type: 'string', enum: ids },
            violated: { type: 'boolean' },
            score: { type: 'number' },
            note: { type: 'string' }
          }
        }
      }
    }
  }
}

const aiResultSchema = z.object({
  items: z.array(
    z.object({
      criterion_id: z.string(),
      violated: z.boolean(),
      score: z.number(),
      note: z.string()
    })
  )
})

export function parseAiScoringJson(text: string): RawAiItem[] {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw aiFailed()
  }
  const parsed = aiResultSchema.safeParse(raw)
  if (!parsed.success) throw aiFailed()
  return parsed.data.items
}
