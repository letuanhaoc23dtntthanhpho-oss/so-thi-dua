import { expect, it } from 'vitest'
import { routeForUser } from '../../src/auth/route-for-user'
import { makeMe } from '../fixtures/me'

it.each([
  [null, '/dang-nhap'],
  [makeMe({ user: { status: 'UNVERIFIED', emailVerifiedAt: null } }), '/xac-nhan-email'],
  [makeMe({ user: { status: 'PENDING' } }), '/cho-duyet'],
  [makeMe({ user: { status: 'REJECTED' } }), '/cho-duyet'],
  [makeMe({ user: { status: 'ACTIVE', deletedAt: '2026-12-01T00:00:00Z' } }), '/cho-duyet'],
  [makeMe({ user: { status: 'ACTIVE' } }), null]
])('%#', (me, expected) => expect(routeForUser(me)).toBe(expected))
