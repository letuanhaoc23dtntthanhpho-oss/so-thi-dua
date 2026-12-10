import { describe, expect, it } from 'vitest'
import { PRIVACY_PATH } from '../src/privacy'

describe('privacy', () => {
  it('hằng số', () => {
    expect(PRIVACY_PATH).toBe('/quyen-rieng-tu')
  })
})
