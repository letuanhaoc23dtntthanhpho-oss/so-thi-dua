import type { AiCriterion, RawAiItem } from '@sotd/shared'

export type ScoreImagesInput = {
  tabLabel: string
  targetName: string
  criteria: AiCriterion[]
  imagesBase64: string[]
}

export interface AiClient {
  scoreImages(input: ScoreImagesInput): Promise<RawAiItem[]>
}
