import { afterEach, expect, it, vi } from 'vitest'
import { bubbleProfile, publicQuery } from '../../workers/presence/danmaku'
import { connectDanmaku, privateKey, readFlag, saveFlag } from './danmakuStream'

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

it('只广播短标题，不公开链接、长串数字、邮箱或控制字符', () => {
  expect(publicQuery('  夏日   口袋  ')).toBe('夏日 口袋')
  expect(publicQuery('千恋＊万花')).toBe('千恋＊万花')
  for (const input of [undefined, null, 42, ' ', 'x'.repeat(65), 'a\u202eb', 'x\ny', 'https://test.invalid/a', 'test@example.com',
    '１２３４５６７', '123 4567 8900', '<script>', 'token=secret', 'www.example.org']) {
    expect(publicQuery(input)).toBe('')
  }
})

it('只返回城市与粗粒度设备、浏览器，匹配移动端和 Chrome 兼容内核', () => {
  expect(bubbleProfile('Shanghai', 'Android 16; Pixel 10; Firefox/145')).toEqual({ city: 'Shanghai', device: 'Android', browser: 'Firefox' })
  expect(bubbleProfile('广州', 'iPhone; CriOS/120 Safari/605')).toEqual({ city: '广州', device: 'iPhone', browser: 'Chrome' })
  expect(bubbleProfile(undefined, 'Windows NT 10.0 Chrome/140 Safari/5 Edg/140')).toEqual({ city: '', device: 'Windows', browser: 'Edge' })
  expect(bubbleProfile('unsafe<script>', 'unknown')).toEqual({ city: '', device: '', browser: '' })
})

it('连接未就绪不暂存，连接断开不补发，收到其他访客的有效弹幕才显示', () => {
  vi.useFakeTimers()
  const sent = vi.fn()
  class Socket {
    static OPEN = 1
    static last: Socket
    readyState = 1
    onmessage?: (event: { data: string }) => void
    onclose?: () => void
    send = sent
    close = vi.fn()
    constructor() { Socket.last = this }
  }
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('Storage full') } })
  vi.stubGlobal('WebSocket', Socket)
  vi.stubGlobal('navigator', { onLine: true })
  vi.stubGlobal('document', new EventTarget())
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout, clearTimeout }))
  const receive = vi.fn()
  const stream = connectDanmaku(receive, vi.fn())
  expect(stream.publish('未连接')).toBe(false)
  Socket.last.onmessage?.({ data: 'ready' })
  expect(readFlag(privateKey)).toBe(false)
  saveFlag(privateKey, true)
  expect(readFlag(privateKey)).toBe(true)
  expect(stream.publish('仅供自己搜索')).toBe(false)
  saveFlag(privateKey, false)
  expect(stream.publish('a@example.org')).toBe(false)
  expect(stream.publish('夏日口袋')).toBe(true)
  expect(sent).toHaveBeenCalledTimes(1)
  expect(Object.keys(JSON.parse(sent.mock.calls[0]?.[0])).sort()).toEqual(['key', 'query'])
  expect(receive).not.toHaveBeenCalled()
  Socket.last.onmessage?.({ data: JSON.stringify({ city: '', device: 'Windows', browser: 'Edge', query: '夏日口袋' }) })
  expect(receive).toHaveBeenCalledTimes(1)
  Socket.last.onclose?.()
  vi.advanceTimersByTime(3000)
  Socket.last.onmessage?.({ data: 'ready' })
  expect(sent).toHaveBeenCalledTimes(1)
  stream.leave()
  expect(stream.publish('关闭')).toBe(false)
})
