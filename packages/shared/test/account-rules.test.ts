import { describe, expect, it } from 'vitest'
import { canAssignRole } from '../src/account-rules'
import type { Role } from '../src/enums'

describe('canAssignRole (D-30)', () => {
  it.each([
    ['ADMIN', 'TEACHER', 'ADMIN', true],
    ['ADMIN', 'ADMIN', 'TEACHER', true],
    ['PRINCIPAL', 'TEACHER', 'ADMIN', false],
    ['PRINCIPAL', 'ADMIN', 'TEACHER', false],
    ['PRINCIPAL', 'STUDENT', 'VICE_PRINCIPAL', true],
    ['VICE_PRINCIPAL', 'TEACHER', 'PRINCIPAL', true],
    ['TEACHER', 'STUDENT', 'TEACHER', false],
    ['STUDENT', 'TEACHER', 'STUDENT', false],
    ['VICE_PRINCIPAL', 'TEACHER', 'GUARD', true],
    ['PRINCIPAL', 'GUARD', 'TEACHER', true],
    ['ADMIN', 'GUARD', 'STUDENT', true],
    ['TEACHER', 'TEACHER', 'GUARD', false],
    ['GUARD', 'TEACHER', 'GUARD', false]
  ])('canAssignRole(%s: %s → %s) = %s', (actor, target, next, ok) =>
    expect(canAssignRole(actor as Role, target as Role, next as Role)).toBe(ok)
  )
})
