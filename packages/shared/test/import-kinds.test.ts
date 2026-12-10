import { describe, expect, it } from 'vitest'
import {
  computeCapabilities,
  IMPORT_KINDS,
  IMPORT_KIND_CAP,
  IMPORT_KIND_LABEL,
  importKindSchema
} from '../src'

describe('import kinds', () => {
  it('8 loại, mỗi loại có quyền và nhãn; quyền là capability có thật', () => {
    expect(IMPORT_KINDS).toHaveLength(8)
    const caps = Object.keys(
      computeCapabilities({
        role: 'ADMIN',
        isRedFlag: false,
        isDisciplineTeacher: false,
        homeroomClassIds: [],
        leadDepartmentId: null,
        monitorClassId: null
      } as never)
    )
    for (const k of IMPORT_KINDS) {
      expect(caps).toContain(IMPORT_KIND_CAP[k])
      expect(IMPORT_KIND_LABEL[k]).toBeTruthy()
      expect(importKindSchema.parse(k)).toBe(k)
    }
    expect(importKindSchema.safeParse('nope').success).toBe(false)
  })
})
