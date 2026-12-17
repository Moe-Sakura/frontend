import { afterEach, expect, it, vi } from 'vitest'
import worker, { PresenceRoom } from './index.mjs'

afterEach(() => { vi.unstubAllGlobals() })

function route(origin, path = '/ws', upgrade = 'websocket') {
  const request = new Request('https://online.searchgal.top' + path, { headers: { origin, upgrade } })
  const ROOMS = { idFromName: name => name, get: id => ({ fetch: () => id }) }
  return worker.fetch(request, { ROOMS })
}

it('只在各自的站点内同步人数', () => {
  expect(route('https://searchgal.top')).toBe('www')
  expect(route('https://www.searchgal.top')).toBe('www')
  expect(route('https://dev.searchgal.top')).toBe('dev')
  expect(route('https://sg.saop.cc')).toBe('sg')
})

it('拒绝外部来源、普通请求和额外参数', () => {
  expect(route('https://www.searchgal.top.example.org').status).toBe(403)
  expect(route('null').status).toBe(403)
  expect(route('https://sg.saop.cc', '/ws', 'http').status).toBe(426)
  expect(route('https://sg.saop.cc', '/ws?user=1').status).toBe(404)
})

it('断开连接后只广播仍在线的总数，不向其他访客转发消息', () => {
  vi.stubGlobal('WebSocket', { OPEN: 1 })
  vi.stubGlobal('WebSocketRequestResponsePair', class {})
  const a = { readyState: 1, send: vi.fn(), close: vi.fn() }
  const b = { readyState: 1, send: vi.fn(), close: vi.fn() }
  const c = { readyState: 3, send: vi.fn() }
  const room = new PresenceRoom({ getWebSockets: () => [a, b, c], setWebSocketAutoResponse: vi.fn() })
  room.broadcast()
  room.webSocketMessage(b, '9999')
  expect(a.send.mock.calls).toEqual([['2'], ['1']])
  expect(b.close).toHaveBeenCalledWith(1008, 'Read only')
  expect(c.send).not.toHaveBeenCalled()
})
