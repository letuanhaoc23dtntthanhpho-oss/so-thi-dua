import { mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { loadEnv } from '../../src/config/env'
import { createFileOutboxMailer, createMailer } from '../../src/lib/mailer'

describe('file outbox mailer', () => {
  it('ghi mỗi thư thành một file json', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'outbox-'))
    const m = createFileOutboxMailer(dir)
    await m.send({ to: 'a@b.vn', subject: 'S1', text: 'Mã: 111111' })
    await m.send({ to: 'c@d.vn', subject: 'S2', text: 'Mã: 222222' })
    const files = (await readdir(dir)).filter((f) => f.endsWith('.json'))
    expect(files).toHaveLength(2)
    const all = await Promise.all(
      files.map(async (f) => JSON.parse(await readFile(join(dir, f), 'utf8')))
    )
    const first = all.find((x) => x.to === 'a@b.vn')
    expect(first).toMatchObject({ subject: 'S1', text: 'Mã: 111111' })
    expect(new Date(first.sentAt).toISOString()).toBe(first.sentAt)
  })

  it('outbox thắng SMTP', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'outbox-'))
    const env = { ...loadEnv(), MAIL_OUTBOX_DIR: dir, SMTP_HOST: 'smtp.x' }
    await createMailer(env).send({ to: 'a@b.vn', subject: 'S', text: 'x' })
    expect(await readdir(dir)).toHaveLength(1)
  })
})
