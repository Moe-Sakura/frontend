import { afterEach, expect, it, vi } from 'vitest'
import { watchPresence } from './presence'

class Socket {
  static OPEN = 1
  static sockets: Socket[] = []
  readyState = 0
  sent: string[] = []
  onopen?: () => void
  onmessage?: (event: { data: string }) => void
  onclose?: () => void

  constructor() { Socket.sockets.push(this) }
  open() { this.readyState = 1; this.onopen?.() }
  send(data: string) { this.sent.push(data) }
  receive(data: string) { this.onmessage?.({ data }) }
  close() { this.readyState = 3; this.onclose?.() }
}

function setup() {
  vi.useFakeTimers()
  Socket.sockets = []
  vi.stubGlobal('WebSocket', Socket)
  vi.stubGlobal('navigator', { onLine: true })
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout, clearTimeout }))
  vi.stubGlobal('document', new EventTarget())
}

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

it('只转交搜索模式，连接前的提交只发一次，重连后从服务器恢复两项总数', () => {
  setup()
  const update = vi.fn()
  const tab = watchPresence(update)
  const socket = Socket.sockets[0] as Socket
  tab.record('patch')
  expect(socket.sent).toEqual([])
  socket.open()
  tab.record('game')
  expect(socket.sent).toEqual(['patch', 'game'])
  socket.receive('{"online":2,"game":35,"patch":0}')
  expect(update).toHaveBeenLastCalledWith({ online: 2, game: 35, patch: 0 })
  socket.close()
  expect(update).toHaveBeenLastCalledWith(null)
  vi.advanceTimersByTime(3000)
  const next = Socket.sockets[1] as Socket
  next.open()
  expect(next.sent).toEqual([])
  next.receive('{"online":3,"game":40,"patch":6}')
  expect(update).toHaveBeenLastCalledWith({ online: 3, game: 40, patch: 6 })
  tab.dispose()
  vi.advanceTimersByTime(65000)
  expect(Socket.sockets).toHaveLength(2)
})

it('可见标签页共用一个连接，跟随页提交由持锁页上报，双方都收到最新计数', () => {
  setup()
  const channels = new Set<Channel>()
  class Channel {
    onmessage?: (event: { data: unknown }) => void
    constructor() { channels.add(this) }
    postMessage(data: unknown) {
      for (const channel of channels) { if (channel !== this) { channel.onmessage?.({ data }) } }
    }
    close() { channels.delete(this) }
  }
  vi.stubGlobal('BroadcastChannel', Channel)
  Object.assign(window, { BroadcastChannel: Channel })
  let locked = false
  Object.assign(navigator, { locks: { request: async (_name: string, _options: unknown, lock: () => Promise<void>) => {
    if (locked) { return }
    locked = true
    await lock()
  } } })
  const first = vi.fn()
  const second = vi.fn()
  const a = watchPresence(first)
  const socket = Socket.sockets[0] as Socket
  socket.open()
  socket.receive('{"online":1,"game":7,"patch":2}')
  const b = watchPresence(second)
  expect(second).toHaveBeenLastCalledWith({ online: 1, game: 7, patch: 2 })
  b.record('patch')
  expect(Socket.sockets).toHaveLength(1)
  expect(socket.sent).toEqual(['patch'])
  socket.receive('{"online":1,"game":7,"patch":3}')
  for (const listener of [first, second]) { expect(listener).toHaveBeenLastCalledWith({ online: 1, game: 7, patch: 3 }) }
  b.dispose()
  a.dispose()
  expect(channels.size).toBe(0)
})

it('协商进出场，只展示有效事件，私密时立即停止公开', () => {
  setup()
  let privateMode = true
  vi.stubGlobal('localStorage', { getItem: () => privateMode ? '1' : '0' })
  const visit = vi.fn()
  window.addEventListener('sg:visit', visit)
  const update = vi.fn()
  const tab = watchPresence(update)
  const socket = Socket.sockets[0] as Socket
  socket.open()
  const packet = { online: 3, game: 1, patch: 2, visits: true }
  socket.receive(JSON.stringify(packet))
  expect(socket.sent).toEqual([])
  privateMode = false
  window.dispatchEvent(new Event('sg:private'))
  expect(socket.sent[0]).toMatch(/^visit:[0-9a-f-]{36}:$/)
  socket.receive(JSON.stringify({ ...packet, events: [
    ...Array.from({ length: 20 }, () => ({ event: 'join', country: 'JP', region: '', city: 'Tokyo', device: 'Android', browser: 'Chrome 143' })),
    { event: 'unknown' },
  ] }))
  expect(visit).toHaveBeenCalledTimes(20)
  expect(update).toHaveBeenLastCalledWith({ online: 3, game: 1, patch: 2 })
  privateMode = true
  window.dispatchEvent(new Event('sg:private'))
  expect(socket.sent[1]).toBe('quiet')
  tab.dispose()
})

it('开启或关闭型号共享只更新当前访问，旧服务和私密状态不接收型号', async () => {
  setup()
  let share = true
  const getHighEntropyValues = vi.fn(async () => ({ platformVersion: '16.0.0', model: 'Pixel 9' }))
  Object.assign(navigator, { userAgentData: { platform: 'Android', getHighEntropyValues } })
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'sg:danmaku:share-model' && share ? '1' : '0' })
  const tab = watchPresence(vi.fn())
  const socket = Socket.sockets[0] as Socket
  socket.open()
  socket.receive('{"online":1,"game":0,"patch":0,"visits":true,"models":true}')
  await vi.advanceTimersByTimeAsync(2)
  expect(socket.sent[0]).toMatch(/^visit:[0-9a-f-]{36}:16:Pixel 9$/)
  share = false
  window.dispatchEvent(new Event('sg:private'))
  await vi.advanceTimersByTimeAsync(2)
  expect(socket.sent[1]).toBe(socket.sent[0]?.replace(':Pixel 9', ''))
  share = true
  socket.close()
  await vi.advanceTimersByTimeAsync(3000)
  const old = Socket.sockets[1] as Socket
  old.open()
  old.receive('{"online":1,"game":0,"patch":0,"visits":true}')
  await vi.advanceTimersByTimeAsync(2)
  expect(old.sent[0]).toMatch(/^visit:[0-9a-f-]{36}:16$/)
  tab.dispose()
})
