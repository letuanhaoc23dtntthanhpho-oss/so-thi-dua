import type { FastifyPluginAsync } from 'fastify'
import type { ZodTypeProvider } from 'fastify-type-provider-zod'
import { z } from 'zod'
import {
  areaCreateSchema,
  areaListQuerySchema,
  areaUpdateSchema,
  roomCreateSchema,
  roomListQuerySchema,
  roomUpdateSchema
} from '@sotd/shared'
import { assertExportSize, sendXlsx } from '../../lib/table'
import { requireCap } from '../../plugins/auth'
import type { Clock } from '../../lib/clock'
import type { RoomService } from './rooms.service'

const idParams = z.object({ id: z.string().uuid() })

export function roomRoutes(deps: { rooms: RoomService; clock: Clock }): FastifyPluginAsync {
  const { rooms, clock } = deps
  const preHandler = [requireCap('managePlaces')]

  return async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>()

    app.get(
      '/rooms/list',
      { schema: { querystring: roomListQuerySchema }, preHandler },
      async (req) => rooms.listRoomsPaged(req.query)
    )
    app.get(
      '/rooms/list/export',
      {
        schema: { querystring: roomListQuerySchema.omit({ page: true, pageSize: true }) },
        preHandler
      },
      async (req, reply) => {
        const rows = await rooms.listRoomsFiltered(req.query)
        assertExportSize(rows.length)
        return sendXlsx(reply, {
          base: 'phong',
          title: 'Danh sách phòng',
          now: clock.now(),
          rows,
          columns: [
            { header: 'Tên phòng', value: (r) => r.name, width: 24 },
            {
              header: 'Loại',
              value: (r) => (r.kind === 'DORM' ? 'Kí túc' : 'Chức năng'),
              width: 14
            },
            { header: 'Lớp', value: (r) => r.className ?? '', width: 14 },
            { header: 'Chấm điểm', value: (r) => (r.scoringEnabled ? 'Có' : 'Không'), width: 12 }
          ]
        })
      }
    )
    app.get('/rooms', { preHandler }, async () => rooms.listRooms())
    app.post('/rooms', { schema: { body: roomCreateSchema }, preHandler }, async (req, reply) =>
      reply.code(201).send(await rooms.createRoom(req.body))
    )
    app.patch(
      '/rooms/:id',
      { schema: { params: idParams, body: roomUpdateSchema }, preHandler },
      async (req) => rooms.updateRoom(req.params.id, req.body)
    )
    app.delete('/rooms/:id', { schema: { params: idParams }, preHandler }, async (req, reply) => {
      await rooms.removeRoom(req.params.id)
      return reply.code(204).send()
    })
    app.get('/rooms/:id/delete-impact', { schema: { params: idParams }, preHandler }, async (req) =>
      rooms.roomImpact(req.params.id)
    )

    app.get(
      '/areas/list',
      { schema: { querystring: areaListQuerySchema }, preHandler },
      async (req) => rooms.listAreasPaged(req.query)
    )
    app.get(
      '/areas/list/export',
      {
        schema: { querystring: areaListQuerySchema.omit({ page: true, pageSize: true }) },
        preHandler
      },
      async (req, reply) => {
        const rows = await rooms.listAreasFiltered(req.query)
        assertExportSize(rows.length)
        return sendXlsx(reply, {
          base: 'khu-vuc',
          title: 'Danh sách khu vực',
          now: clock.now(),
          rows,
          columns: [
            { header: 'Tên khu vực', value: (r) => r.name, width: 28 },
            { header: 'Lớp phụ trách', value: (r) => r.className ?? '', width: 16 }
          ]
        })
      }
    )
    app.get('/areas', { preHandler }, async () => rooms.listAreas())
    app.post('/areas', { schema: { body: areaCreateSchema }, preHandler }, async (req, reply) =>
      reply.code(201).send(await rooms.createArea(req.body))
    )
    app.patch(
      '/areas/:id',
      { schema: { params: idParams, body: areaUpdateSchema }, preHandler },
      async (req) => rooms.updateArea(req.params.id, req.body)
    )
    app.delete('/areas/:id', { schema: { params: idParams }, preHandler }, async (req, reply) => {
      await rooms.removeArea(req.params.id)
      return reply.code(204).send()
    })
    app.get('/areas/:id/delete-impact', { schema: { params: idParams }, preHandler }, async (req) =>
      rooms.areaImpact(req.params.id)
    )
  }
}
