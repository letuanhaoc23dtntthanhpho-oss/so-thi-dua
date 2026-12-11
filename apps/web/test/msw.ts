import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'

/** Mặc định: robot trợ lý tắt (AssistantRoot luôn gọi /auth/providers); test cần thì `server.use` ghi đè. */
export const server = setupServer(
  http.get('*/api/v1/auth/providers', () => HttpResponse.json({ google: false, assistant: false }))
)
