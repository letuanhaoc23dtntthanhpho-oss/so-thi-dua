import { roundHalf, type RawAiItem } from '@sotd/shared'
import type { AiClient, ScoreImagesInput } from './types'

export class FakeAiClient implements AiClient {
  calls: ScoreImagesInput[] = []
  private pending: Array<RawAiItem[] | Error> = []

  queue(next: RawAiItem[] | Error): void {
    this.pending.push(next)
  }

  async scoreImages(input: ScoreImagesInput): Promise<RawAiItem[]> {
    this.calls.push(input)
    const next = this.pending.shift()
    if (next instanceof Error) throw next
    if (next) return next
    return input.criteria.map((c, i) =>
      i === 0
        ? {
            criterion_id: c.id,
            violated: true,
            score: roundHalf(c.maxScore / 2),
            note: 'Mẫu: có vi phạm (AI giả lập)'
          }
        : { criterion_id: c.id, violated: false, score: c.maxScore, note: '' }
    )
  }
}
