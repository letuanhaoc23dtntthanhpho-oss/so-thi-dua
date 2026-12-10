import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import {
  aiAnalyzeSchema,
  normalizeAiItems,
  SCORING_TAB_LABEL,
  type AiAnalyzeResultDto
} from '@sotd/shared'
import { HttpError } from '../../lib/http-error'
import { decodeJpegBase64 } from '../../lib/images'
import { reserveAiUsage } from '../../lib/ai-usage'
import { requireCap } from '../../plugins/auth'
import type { ScoringDeps } from './deps'
import { loadTarget } from './targets'

export const AI_SCORING_LIMIT = 20
export const AI_SCORING_WINDOW_MS = 600_000

export function aiAnalyzeRoutes(deps: ScoringDeps): FastifyPluginAsync {
  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()
    app.post(
      '/scoring/ai-analyze',
      {
        schema: { body: aiAnalyzeSchema },
        bodyLimit: 13 * 1024 * 1024,
        preHandler: [requireCap('score')]
      },
      async (req): Promise<AiAnalyzeResultDto> => {
        const actor = req.user!
        const { tab, targetId, images } = req.body
        if (actor.autoScore === false) {
          throw new HttpError(
            403,
            'auto_score_disabled',
            'Hãy bật Chấm tự động ở trang Tài khoản để dùng AI'
          )
        }
        const target = await loadTarget(deps.prisma, tab, targetId)
        const rows = await deps.prisma.criterion.findMany({
          where: { tab },
          orderBy: { createdAt: 'asc' }
        })
        if (rows.length === 0) {
          throw new HttpError(400, 'no_criteria', 'Tab này chưa có tiêu chí')
        }
        const criteria = rows.map((c) => ({
          id: c.id,
          name: c.name,
          maxScore: c.maxScore.toNumber()
        }))
        images.forEach((s) => decodeJpegBase64(s))

        // Ghi lượt trước khi gọi AI, nên lần AI lỗi vẫn bị tính.
        await reserveAiUsage(deps.prisma, {
          userId: actor.id,
          kind: 'SCORING',
          now: deps.clock.now(),
          limit: AI_SCORING_LIMIT,
          windowMs: AI_SCORING_WINDOW_MS
        })

        const raw = await deps.ai.scoreImages({
          tabLabel: SCORING_TAB_LABEL[tab],
          targetName: target.name,
          criteria,
          imagesBase64: images
        })
        return { items: normalizeAiItems(criteria, raw) }
      }
    )
  }
}
