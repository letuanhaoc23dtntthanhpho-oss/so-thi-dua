import { describe, expect, it } from 'vitest'
import { AI_PROVIDERS, AI_PROVIDER_LABEL, PRIVACY_PATH } from '../src/privacy'

describe('privacy', () => {
  it('hằng số', () => {
    expect(AI_PROVIDERS).toEqual(['gemini', 'claude', 'fake'])
    expect(AI_PROVIDER_LABEL.claude).toBe('Anthropic Claude')
    expect(AI_PROVIDER_LABEL.gemini).toBe('Google Gemini')
    expect(PRIVACY_PATH).toBe('/quyen-rieng-tu')
  })
})
