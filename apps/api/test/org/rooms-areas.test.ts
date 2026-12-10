import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createTestApp } from '../helpers/app'
import { resetDb } from '../helpers/db'
import {
  createArea,
  createBatch,
  createClass,
  createEvaluation,
  createRoom
} from '../helpers/factories'
import { createActor } from '../helpers/http'
import { jpegBase64 } from '../helpers/images'
import { savePhotos } from '../../src/modules/scoring/photos'

describe('rooms & areas', () => {
  let ctx: Awaited<ReturnType<typeof createTestApp>>
  let api: Awaited<ReturnType<typeof createActor>>['api']

  beforeEach(async () => {
    ctx = await createTestApp()
    await resetDb(ctx.prisma)
    ;({ api } = await createActor(ctx.app, ctx.prisma, { role: 'PRINCIPAL' }))
  })
  afterEach(async () => {
    await ctx.app.close()
  })

  describe('/rooms', () => {
    it('tạo (trim), mặc định, trùng không phân biệt hoa thường', async () => {
      const r = await api.post('/rooms', { name: ' P101 ' })
      expect(r.statusCode).toBe(201)
      expect(r.json()).toMatchObject({
        name: 'P101',
        kind: 'DORM',
        scoringEnabled: true,
        classId: null
      })
      const dup = await api.post('/rooms', { name: 'p101' })
      expect(dup.statusCode).toBe(409)
      expect(dup.json().error.code).toBe('name_taken')
      expect((await api.post('/rooms', { name: ' p101 ' })).statusCode).toBe(409)
    })

    it('PATCH giữ nguyên trường khác, gán/bỏ lớp, kind sai, lớp không hợp lệ', async () => {
      const id = (await api.post('/rooms', { name: 'P1' })).json().id
      const p1 = await api.patch(`/rooms/${id}`, { scoringEnabled: false })
      expect(p1.statusCode).toBe(200)
      expect(p1.json()).toMatchObject({
        name: 'P1',
        kind: 'DORM',
        scoringEnabled: false,
        classId: null
      })

      const cls = await createClass(ctx.prisma, '10A')
      const p2 = await api.patch(`/rooms/${id}`, { kind: 'FUNCTIONAL', classId: cls.id })
      expect(p2.statusCode).toBe(200)
      expect(p2.json()).toMatchObject({
        kind: 'FUNCTIONAL',
        classId: cls.id,
        className: '10A',
        classDeleted: false
      })

      expect((await api.patch(`/rooms/${id}`, { kind: 'OTHER' })).statusCode).toBe(400)

      const gone = await createClass(ctx.prisma, 'X', { deletedAt: new Date() })
      for (const classId of [gone.id, '11111111-1111-4111-8111-111111111111']) {
        const bad = await api.patch(`/rooms/${id}`, { classId })
        expect(bad.statusCode).toBe(400)
        expect(bad.json().error.code).toBe('class_not_found')
      }
      const bad2 = await api.post('/rooms', { name: 'P9', classId: gone.id })
      expect(bad2.json().error.code).toBe('class_not_found')

      const p3 = await api.patch(`/rooms/${id}`, { classId: null })
      expect(p3.json()).toMatchObject({ classId: null, className: null })
    })

    it('đổi tên thành tên phòng khác ⇒ 409; đổi hoa/thường tên chính mình được', async () => {
      await api.post('/rooms', { name: 'A1' })
      const id = (await api.post('/rooms', { name: 'A2' })).json().id
      const r = await api.patch(`/rooms/${id}`, { name: 'a1' })
      expect(r.statusCode).toBe(409)
      expect(r.json().error.code).toBe('name_taken')
      expect((await api.patch(`/rooms/${id}`, { name: 'a2' })).statusCode).toBe(200)
    })

    it('lớp bị xóa mềm sau đó ⇒ classDeleted true, classId giữ nguyên', async () => {
      const cls = await createClass(ctx.prisma, '11B')
      const room = await createRoom(ctx.prisma, { name: 'P5', classId: cls.id })
      await ctx.prisma.class.update({ where: { id: cls.id }, data: { deletedAt: new Date() } })
      const list = (await api.get('/rooms')).json()
      expect(list[0]).toMatchObject({
        id: room.id,
        classId: cls.id,
        className: '11B',
        classDeleted: true
      })
    })

    it('sắp xếp số học, xóa 204 rồi 404, delete-impact', async () => {
      await createRoom(ctx.prisma, { name: 'P10' })
      const p2 = await createRoom(ctx.prisma, { name: 'P2' })
      expect((await api.get('/rooms')).json().map((r: { name: string }) => r.name)).toEqual([
        'P2',
        'P10'
      ])
      const imp = await api.get(`/rooms/${p2.id}/delete-impact`)
      expect(imp.statusCode).toBe(200)
      expect(imp.json()).toEqual({ evaluations: 0 })
      expect((await api.delete(`/rooms/${p2.id}`)).statusCode).toBe(204)
      expect((await api.delete(`/rooms/${p2.id}`)).statusCode).toBe(404)
      expect((await api.get(`/rooms/${p2.id}/delete-impact`)).statusCode).toBe(404)
      expect((await api.patch(`/rooms/${p2.id}`, { name: 'Z' })).statusCode).toBe(404)
    })

    it('delete-impact đếm batch khác nhau; xóa phòng dọn dòng và ảnh riêng, giữ ảnh chung', async () => {
      const p2 = await createRoom(ctx.prisma, { name: 'P2' })
      const other = await createRoom(ctx.prisma, { name: 'P3' })
      const [kRieng, kChung, kKhac] = await savePhotos(
        ctx.storage,
        [jpegBase64(), jpegBase64(), jpegBase64()],
        new Date('2026-12-09T02:00:00Z')
      )
      const b1 = await createBatch(ctx.prisma)
      const b2 = await createBatch(ctx.prisma)
      await createEvaluation(ctx.prisma, { roomId: p2.id, batchId: b1.id, photoKeys: [kRieng!] })
      await createEvaluation(ctx.prisma, {
        roomId: p2.id,
        batchId: b1.id,
        photoKeys: [kRieng!, kChung!]
      })
      await createEvaluation(ctx.prisma, { roomId: p2.id, batchId: b1.id })
      await createEvaluation(ctx.prisma, { roomId: p2.id, batchId: b2.id, source: 'REMINDER' })
      await createEvaluation(ctx.prisma, { roomId: other.id, photoKeys: [kChung!, kKhac!] })

      expect((await api.get(`/rooms/${p2.id}/delete-impact`)).json()).toEqual({ evaluations: 2 })
      expect((await api.get(`/rooms/${other.id}/delete-impact`)).json()).toEqual({ evaluations: 1 })
      expect((await api.delete(`/rooms/${p2.id}`)).statusCode).toBe(204)
      expect(await ctx.prisma.evaluation.count({ where: { roomId: p2.id } })).toBe(0)
      expect(await ctx.prisma.evaluation.count({ where: { roomId: other.id } })).toBe(1)
      expect(ctx.storage.keys()).toEqual([kChung, kKhac].sort())
    })

    it('hai POST đồng thời P201/p201 ⇒ một 201, một 409 name_taken', async () => {
      const rs = await Promise.all([
        api.post('/rooms', { name: 'P201' }),
        api.post('/rooms', { name: 'p201' })
      ])
      expect(rs.map((r) => r.statusCode).sort()).toEqual([201, 409])
      expect(rs.find((r) => r.statusCode === 409)!.json().error.code).toBe('name_taken')
    })

    it('quyền: GV 403, VICE_PRINCIPAL 200, ghi cũng 403 với GV', async () => {
      const t = await createActor(ctx.app, ctx.prisma, { role: 'TEACHER' })
      expect((await t.api.get('/rooms')).statusCode).toBe(403)
      expect((await t.api.post('/rooms', { name: 'Q' })).statusCode).toBe(403)
      const vp = await createActor(ctx.app, ctx.prisma, { role: 'VICE_PRINCIPAL' })
      expect((await vp.api.get('/rooms')).statusCode).toBe(200)
    })

    it('GV nề nếp tạo/sửa/xóa phòng được (D-89); GV thường 403', async () => {
      const d = await createActor(ctx.app, ctx.prisma, {
        role: 'TEACHER',
        isDisciplineTeacher: true
      })
      const res = await d.api.post('/rooms', { name: 'Phòng nề nếp' })
      expect(res.statusCode).toBe(201)
      expect((await d.api.get('/rooms')).statusCode).toBe(200)
      expect((await d.api.get('/areas')).statusCode).toBe(200)
      const del = await d.api.delete('/rooms/' + String(res.json().id))
      expect(del.statusCode).toBe(204)
      const t = await createActor(ctx.app, ctx.prisma, { role: 'TEACHER' })
      expect((await t.api.post('/rooms', { name: 'X' })).statusCode).toBe(403)
    })

    it('đường Đổi lớp cũ đã bỏ (D-88) ⇒ 404', async () => {
      const s = await createActor(ctx.app, ctx.prisma, { role: 'STUDENT' })
      expect((await s.api.get('/account/class-change')).statusCode).toBe(404)
      expect((await api.get('/approvals/class-changes')).statusCode).toBe(404)
    })
  })

  describe('/areas', () => {
    it('tạo, trùng hoa thường (Unicode), gán lớp, xóa, impact', async () => {
      const r = await api.post('/areas', { name: ' Sân trường ' })
      expect(r.statusCode).toBe(201)
      expect(r.json()).toMatchObject({
        name: 'Sân trường',
        classId: null,
        className: null,
        classDeleted: false
      })
      const dup = await api.post('/areas', { name: 'SÂN TRƯỜNG' })
      expect(dup.statusCode).toBe(409)
      expect(dup.json().error.code).toBe('name_taken')

      const id = r.json().id
      const cls = await createClass(ctx.prisma, '12C')
      const p = await api.patch(`/areas/${id}`, { classId: cls.id })
      expect(p.json()).toMatchObject({ name: 'Sân trường', classId: cls.id, className: '12C' })
      const gone = await createClass(ctx.prisma, 'G', { deletedAt: new Date() })
      expect((await api.patch(`/areas/${id}`, { classId: gone.id })).json().error.code).toBe(
        'class_not_found'
      )
      expect((await api.post('/areas', { name: 'K', classId: gone.id })).statusCode).toBe(400)
      expect((await api.patch(`/areas/${id}`, { classId: null })).json().classId).toBeNull()

      expect((await api.get(`/areas/${id}/delete-impact`)).json()).toEqual({ evaluations: 0 })
      expect((await api.delete(`/areas/${id}`)).statusCode).toBe(204)
      expect((await api.delete(`/areas/${id}`)).statusCode).toBe(404)
    })

    it('xóa khu vực dọn dòng điểm và ảnh riêng, giữ ảnh chung', async () => {
      const a = await createArea(ctx.prisma, { name: 'KV1' })
      const b = await createArea(ctx.prisma, { name: 'KV2' })
      const [kRieng, kChung] = await savePhotos(
        ctx.storage,
        [jpegBase64(), jpegBase64()],
        new Date('2026-12-09T02:00:00Z')
      )
      const b1 = await createBatch(ctx.prisma)
      await createEvaluation(ctx.prisma, {
        tab: 'AREA',
        areaId: a.id,
        batchId: b1.id,
        photoKeys: [kRieng!, kChung!]
      })
      await createEvaluation(ctx.prisma, { tab: 'AREA', areaId: a.id, batchId: b1.id })
      await createEvaluation(ctx.prisma, { tab: 'AREA', areaId: b.id, photoKeys: [kChung!] })
      expect((await api.get(`/areas/${a.id}/delete-impact`)).json()).toEqual({ evaluations: 1 })
      expect((await api.delete(`/areas/${a.id}`)).statusCode).toBe(204)
      expect(await ctx.prisma.evaluation.count({ where: { areaId: a.id } })).toBe(0)
      expect(ctx.storage.keys()).toEqual([kChung])
    })

    it('đổi tên trùng 409, sắp xếp, classDeleted, đồng thời', async () => {
      await api.post('/areas', { name: 'K1' })
      const id = (await api.post('/areas', { name: 'K2' })).json().id
      expect((await api.patch(`/areas/${id}`, { name: 'k1' })).json().error.code).toBe('name_taken')

      const cls = await createClass(ctx.prisma, '9A')
      await createArea(ctx.prisma, { name: 'K10', classId: cls.id })
      await createArea(ctx.prisma, { name: 'K3' })
      await ctx.prisma.class.update({ where: { id: cls.id }, data: { deletedAt: new Date() } })
      const list = (await api.get('/areas')).json()
      expect(list.map((a: { name: string }) => a.name)).toEqual(['K1', 'K2', 'K3', 'K10'])
      expect(list[3]).toMatchObject({ classId: cls.id, classDeleted: true })

      const rs = await Promise.all([
        api.post('/areas', { name: 'KV9' }),
        api.post('/areas', { name: 'kv9' })
      ])
      expect(rs.map((r) => r.statusCode).sort()).toEqual([201, 409])
    })

    it('quyền', async () => {
      const t = await createActor(ctx.app, ctx.prisma, { role: 'TEACHER' })
      expect((await t.api.get('/areas')).statusCode).toBe(403)
      const vp = await createActor(ctx.app, ctx.prisma, { role: 'VICE_PRINCIPAL' })
      expect((await vp.api.get('/areas')).statusCode).toBe(200)
    })
  })
})
