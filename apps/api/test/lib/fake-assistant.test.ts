import { describe, expect, it } from 'vitest'
import { fakeAssistantFromEnv } from '../../src/lib/fake-assistant'

const DB = 'postgresql://u:p@localhost:5432'

describe('fakeAssistantFromEnv', () => {
  it('không bật khi thiếu E2E_FAKE_ASSISTANT', () => {
    expect(fakeAssistantFromEnv({ DATABASE_URL: `${DB}/sotd_e2e` })).toBeNull()
  })
  it('bật với DB *_e2e và trả lộ trình cố định', async () => {
    const m = fakeAssistantFromEnv({ E2E_FAKE_ASSISTANT: '1', DATABASE_URL: `${DB}/sotd_e2e` })!
    const out = (await m.generate({ system: '', history: [], message: 'chấm điểm' })) as {
      steps: unknown[]
    }
    expect(out.steps).toHaveLength(3)
  })
  it('từ chối ở production', () => {
    expect(() =>
      fakeAssistantFromEnv({
        E2E_FAKE_ASSISTANT: '1',
        NODE_ENV: 'production',
        DATABASE_URL: `${DB}/sotd_e2e`
      })
    ).toThrow(/production/)
  })
  it('từ chối khi DB không phải *_e2e', () => {
    expect(() =>
      fakeAssistantFromEnv({ E2E_FAKE_ASSISTANT: '1', DATABASE_URL: `${DB}/sotd` })
    ).toThrow(/_e2e/)
  })
})
