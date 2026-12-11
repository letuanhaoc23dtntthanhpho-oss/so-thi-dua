import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createPrisma } from '../../src/lib/prisma'
import { loadEnv } from '../../src/config/env'
import { notifyAdmins } from '../../src/cli/notify-admins'
import type { Mailer } from '../../src/lib/mailer'
import { createUser } from '../helpers/factories'
import { resetDb } from '../helpers/db'
import { FakeMailer } from '../helpers/fakes'

describe('notify-admins', () => {
  const prisma = createPrisma(loadEnv().DATABASE_URL)
  beforeEach(async () => {
    await resetDb(prisma)
  })
  afterEach(async () => {
    await prisma.$disconnect()
  })

  it('chỉ gửi cho Quản trị viên ACTIVE chưa xóa', async () => {
    await createUser(prisma, { role: 'ADMIN', email: 'a1@truong.vn' })
    await createUser(prisma, { role: 'ADMIN', email: 'a2@truong.vn' })
    await createUser(prisma, { role: 'ADMIN', email: 'khoa@truong.vn', status: 'PENDING' })
    await createUser(prisma, { role: 'ADMIN', email: 'xoa@truong.vn', deletedAt: new Date() })
    await createUser(prisma, { role: 'PRINCIPAL', email: 'ht@truong.vn' })
    const mailer = new FakeMailer()
    const r = await notifyAdmins(prisma, mailer, 'Sao lưu lỗi', 'Chi tiết')
    expect(r).toEqual({ recipients: 2, sent: 2, failed: 0 })
    expect(mailer.sent.map((m) => m.to)).toEqual(['a1@truong.vn', 'a2@truong.vn'])
    expect(mailer.sent[0]).toMatchObject({ subject: 'Sao lưu lỗi', text: 'Chi tiết' })
  })

  it('một thư lỗi không chặn các thư còn lại', async () => {
    await createUser(prisma, { role: 'ADMIN', email: 'a1@truong.vn' })
    await createUser(prisma, { role: 'ADMIN', email: 'a2@truong.vn' })
    const got: string[] = []
    const mailer: Mailer = {
      async send(m) {
        if (m.to === 'a1@truong.vn') throw new Error('smtp down')
        got.push(m.to)
      }
    }
    const r = await notifyAdmins(prisma, mailer, 's', 't')
    expect(r).toEqual({ recipients: 2, sent: 1, failed: 1 })
    expect(got).toEqual(['a2@truong.vn'])
  })
})
