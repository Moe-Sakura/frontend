import { afterEach, expect, it, vi } from 'vitest'
import { bubbleLocation } from './bubbleLocation'
import { publicQuery } from '../../workers/presence/danmaku'
import { bubbleProfile, publicProfile, withPlatformVersion } from '../../workers/presence/profile'
import { appendBubbles, clientHints, connectDanmaku, privateKey, readFlag, saveFlag } from './danmakuStream'

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

it('弹幕独立随机定位，重叠和新增都不会移除或重排正在显示的弹幕', () => {
  const random = vi.spyOn(Math, 'random').mockReturnValue(0.25)
  try {
    const first = appendBubbles(Array.from({ length: 40 }, (_, id) => ({ id })))([])
    expect(first).toHaveLength(40)
    expect(first.every(item => item.heightRatio === 0.25)).toBe(true)
    random.mockReturnValue(0.85)
    const add = appendBubbles([{ id: 40 }])
    const all = add(first)
    expect(all).toHaveLength(41)
    expect(all[0]).toBe(first[0])
    expect(all[40]?.heightRatio).toBe(0.85)
    expect(random).toHaveBeenCalledTimes(41)
    expect(add(first)[40]).toBe(all[40])
  } finally { random.mockRestore() }
})

it('只广播短标题，不公开链接、长串数字、邮箱或控制字符', () => {
  expect(publicQuery('  夏日   口袋  ')).toBe('夏日 口袋')
  expect(publicQuery('千恋＊万花')).toBe('千恋＊万花')
  for (const input of [undefined, null, 42, ' ', 'x'.repeat(65), 'a\u202eb', 'x\ny', 'https://test.invalid/a', 'test@example.com',
    '１２３４５６７', '123 4567 8900', '<script>', 'token=secret', 'www.example.org']) {
    expect(publicQuery(input)).toBe('')
  }
})

it('弹幕只输出地区和主版本，优先识别实际浏览器而非兼容标记', () => {
  expect(bubbleProfile({ country: 'US', region: 'California', city: 'Los Angeles' },
    'Windows NT 10.0; Win64; x64 Chrome/143.0.0.0 Safari/537.36 Edg/143.0.9')).toEqual({
    country: 'US', region: 'California', city: 'Los Angeles', device: 'Windows', browser: 'Edge 143',
  })
  expect(bubbleProfile({ city: '广州' }, 'Android 16; Pixel 10; Firefox/145.2')).toMatchObject({ city: '广州', device: 'Android 16', browser: 'Firefox 145' })
  expect(bubbleProfile({ city: 'unsafe<script>', region: '<b>', country: 'XX' }, 'unknown')).toEqual({ country: '', region: '', city: '', device: '', browser: '' })
  expect(bubbleProfile(undefined, 'iPhone; CPU iPhone OS 18_1 like Mac OS X Version/18.2 Mobile/ABC Safari/604.1'))
    .toMatchObject({ device: 'iOS 18', browser: 'Safari 18' })
  expect(bubbleProfile(undefined, 'Linux; Android 10; K) Chrome/136.0.0.0 Safari/537.36')).toMatchObject({ device: 'Android', browser: 'Chrome 136' })
  expect(bubbleProfile(undefined, 'Macintosh; Intel Mac OS X 10_15_7 Firefox/140.0')).toMatchObject({ device: 'macOS', browser: 'Firefox 140' })
  expect(withPlatformVersion('Android', 16)).toBe('Android 16')
  expect(withPlatformVersion('Windows', 13)).toBe('Windows 11')
  expect(withPlatformVersion('Windows', 10)).toBe('Windows 10')
  expect(withPlatformVersion('Windows', 0)).toBe('Windows')
  expect(withPlatformVersion('Android 15', 12)).toBe('Android 15')
  for (const value of [undefined, 0, '15', -1, 1000, 12.5, 'fake']) {
    expect(withPlatformVersion('macOS', value)).toBe('macOS')
  }
})

it('型号需要主动公开，过滤占位值，保留真实机型并区分 iPad', () => {
  const phone = bubbleProfile({}, 'Mozilla/5.0 (Linux; Android 15; SM-S9280 Build/UP1A) AppleWebKit/537.36 Chrome/143.0.0.0 Mobile Safari/537.36')
  expect(phone).toMatchObject({ model: 'Samsung Galaxy S24 Ultra', device: 'Android 15', browser: 'Chrome 143' })
  expect(publicProfile(phone, 15, undefined)).not.toHaveProperty('model')
  expect(publicProfile(phone, 15, true).model).toBe('Samsung Galaxy S24 Ultra')
  const reduced = bubbleProfile({}, 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/146.0.0.0 Mobile Safari/537.36')
  expect(publicProfile(reduced, 16, 'Pixel 9')).toMatchObject({ model: 'Pixel 9', device: 'Android 16', browser: 'Chrome 146' })
  for (const invalid of [false, true, {}, 'K', '123456789', 'Pixel 123456789', 'hello', 'test@host', 'SM-<script>', 'Pixel 9\u202e']) {
    expect(publicProfile(reduced, 16, invalid)).not.toHaveProperty('model')
  }
  const pad = bubbleProfile({}, 'Mozilla/5.0 (iPad; CPU OS 17_5 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1')
  expect(publicProfile(pad, 17, true)).toMatchObject({ model: 'iPad', device: 'iPadOS 17', browser: 'Safari 17' })
  const firefox = bubbleProfile({}, 'Mozilla/5.0 (Android 16; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0')
  expect(publicProfile(firefox, undefined, true)).toMatchObject({ device: 'Android 16', browser: 'Firefox 145' })
  expect(publicProfile(firefox, undefined, true)).not.toHaveProperty('model')
})

it('只在授权后读取 Android 型号，私密模式跳过所有高熵提示', async () => {
  const getHighEntropyValues = vi.fn(async () => ({ platformVersion: '16.0.342', model: 'SM-S9280' }))
  vi.stubGlobal('window', Object.assign(new EventTarget(), { setTimeout, clearTimeout }))
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() })
  vi.stubGlobal('navigator', { userAgentData: { platform: 'Android', getHighEntropyValues } })
  expect(await clientHints(false)).toEqual({ platformMajor: 16 })
  expect(getHighEntropyValues).toHaveBeenLastCalledWith(['platformVersion'])
  expect(await clientHints(true)).toEqual({ platformMajor: 16, model: 'SM-S9280' })
  expect(getHighEntropyValues).toHaveBeenLastCalledWith(['platformVersion', 'model'])
  vi.stubGlobal('localStorage', { getItem: () => '1' })
  expect(await clientHints(true)).toEqual({})
  expect(getHighEntropyValues).toHaveBeenCalledTimes(2)
})

it('按国家或地区、一级行政区、城市排列，去重且不猜地名后缀', () => {
  expect(bubbleLocation({ country: 'CN', region: 'Guangdong', city: 'Shenzhen' }, 'zh')).toBe('中国 · 广东 · 深圳')
  expect(bubbleLocation({ country: 'US', region: 'California', city: 'Los Angeles' }, 'zh')).toBe('美国 · 加利福尼亚州 · 洛杉矶')
  expect(bubbleLocation({ country: 'JP', region: 'Tokyo', city: 'Tokyo' }, 'zh')).toBe('日本 · 东京')
  expect(bubbleLocation({ country: 'KR', region: 'Seoul', city: 'Seoul' }, 'zh')).toBe('韩国 · 首尔')
  expect(bubbleLocation({ country: 'HK', region: 'Hong Kong', city: 'Hong Kong' }, 'zh')).toBe('香港')
  expect(bubbleLocation({ country: 'DE', city: 'München' }, 'zh')).toBe('德国 · München')
  expect(bubbleLocation({ country: 'US', region: 'California', city: 'Los Angeles' }, 'en')).toBe('Los Angeles, California, USA')
  expect(bubbleLocation({ country: 'US', region: 'California', city: 'Los Angeles' }, 'ja')).toBe('アメリカ · カリフォルニア州 · ロサンゼルス')
  expect(bubbleLocation({ country: 'CN', region: 'Guangdong', city: 'Shenzhen' }, 'ja')).toBe('中国 · 広東省 · 深圳')
  expect(bubbleLocation({ country: 'JP', region: 'Tokyo', city: 'Tokyo' }, 'en')).toBe('Tokyo, Japan')
  expect(bubbleLocation({ country: 'JP', region: 'Tokyo Prefecture', city: 'Tokyo' }, 'ja')).toBe('日本 · 東京')
  expect(bubbleLocation({ country: 'KR', region: 'Seoul', city: 'Seoul' }, 'ja')).toBe('韓国 · ソウル')
  expect(bubbleLocation({ country: 'US', city: 'Austin' }, 'en')).toBe('Austin, USA')
  expect(bubbleLocation({ city: '名古屋市' }, 'ja')).toBe('名古屋市')
  expect(bubbleLocation({ city: '' }, 'zh')).toBe('')
})

it('连接未就绪不暂存，连接断开不补发，收到其他访客的有效弹幕才显示', async () => {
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
  expect(stream.publish('夏日口袋', 'patch')).toBe(true)
  expect(sent).toHaveBeenCalledTimes(1)
  expect(Object.keys(JSON.parse(sent.mock.calls[0]?.[0])).sort()).toEqual(['key', 'mode', 'query'])
  expect(JSON.parse(sent.mock.calls[0]?.[0]).mode).toBe('patch')
  expect(receive).not.toHaveBeenCalled()
  Socket.last.onmessage?.({ data: JSON.stringify({ city: '', device: 'Windows', browser: 'Edge', query: '夏日口袋' }) })
  expect(receive).toHaveBeenCalledTimes(1)
  const hints = vi.fn(async () => ({ platformVersion: '16.2.345' }))
  vi.stubGlobal('navigator', { onLine: true, userAgentData: { platform: 'Android', getHighEntropyValues: hints } })
  saveFlag(privateKey, true)
  expect(stream.publish('私密查询')).toBe(false)
  expect(hints).not.toHaveBeenCalled()
  saveFlag(privateKey, false)
  expect(stream.publish('版本测试')).toBe(true)
  await vi.advanceTimersByTimeAsync(1)
  expect(hints).toHaveBeenCalledWith(['platformVersion'])
  expect(JSON.parse(sent.mock.calls[1]?.[0]).platformMajor).toBe(16)
  expect(sent.mock.calls[1]?.[0]).not.toContain('16.2.345')
  expect(stream.publish('等待版本时切换私密')).toBe(true)
  saveFlag(privateKey, true)
  await vi.advanceTimersByTimeAsync(1)
  expect(sent).toHaveBeenCalledTimes(2)
  saveFlag(privateKey, false)
  expect(stream.publish('等待版本时断开')).toBe(true)
  Socket.last.onclose?.()
  await vi.advanceTimersByTimeAsync(1)
  vi.advanceTimersByTime(3000)
  Socket.last.onmessage?.({ data: 'ready' })
  expect(sent).toHaveBeenCalledTimes(2)
  stream.leave()
  expect(stream.publish('关闭')).toBe(false)
})
