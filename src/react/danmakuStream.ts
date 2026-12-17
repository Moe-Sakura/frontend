import { publicQuery, type SearchBubble } from '../../workers/presence/danmaku'
import type { SearchMode } from './searchSession'
import { guestKey } from './chat'

export const muteKey = 'sg:danmaku:hidden'
export const modelKey = 'sg:danmaku:share-model'
export const privateKey = 'sg:danmaku:private'
// 存储禁用或写满时，切换页面仍遵守当前标签页的私密选择。
const fallback = new Map<string, boolean>()
export function readFlag(key: string) {
  if (fallback.has(key)) { return fallback.get(key) === true }
  try { return localStorage.getItem(key) === '1' } catch { return false }
}
export function saveFlag(key: string, enabled: boolean) {
  try {
    localStorage.setItem(key, enabled ? '1' : '0')
    fallback.delete(key)
  } catch { fallback.set(key, enabled) }
  if (key === privateKey || key === modelKey) { window.dispatchEvent?.(new Event('sg:private')) }
}

export const preview = import.meta.env.MODE === 'development'
const endpoint = preview ? 'ws://127.0.0.1:15523/danmaku' : 'wss://online.searchgal.top/danmaku'

type PlatformHints = {
  platform?: string
  getHighEntropyValues?: (keys: string[]) => Promise<{ platformVersion?: string; model?: string }>
}

type Hints = { platformMajor?: number; model?: string | true }

// 具体型号单独选择公开。浏览器不支持提示时，true 仅允许使用握手可识别的机型。
export function clientHints(shareModel: boolean): Hints | Promise<Hints> {
  if (readFlag(privateKey)) { return {} }
  const fallback: Hints = shareModel ? { model: true } : {}
  const hints = (navigator as Navigator & { userAgentData?: PlatformHints }).userAgentData
  if (!hints?.getHighEntropyValues || !['Windows', 'Android', 'macOS'].includes(hints.platform ?? '')) { return fallback }
  try {
    const requestModel = shareModel && hints.platform === 'Android'
    const keys = requestModel ? ['platformVersion', 'model'] : ['platformVersion']
    const request = hints.getHighEntropyValues(keys).then(({ platformVersion, model }) => {
      const value = Number(platformVersion?.split('.')[0])
      const result = { ...fallback }
      if (Number.isInteger(value) && value > 0 && value < 100) { result.platformMajor = value }
      if (requestModel && model && /^[A-Za-z0-9 +_-]{2,36}$/.test(model) && !/\d{7}/.test(model)) { result.model = model }
      return result
    }).catch(() => fallback)
    const deadline = new Promise<Hints>(resolve => window.setTimeout(() => resolve(fallback), 200))
    return Promise.race([request, deadline])
  } catch { return fallback }
}

export type Floating<T> = T & { heightRatio: number }

// 收到时只抽取一次位置。后续渲染和尺寸变化都沿用原值，允许重叠。
export function appendBubbles<T>(incoming: T[]) {
  const added = incoming.map(item => ({ ...item, heightRatio: Math.random() }))
  return (active: Floating<T>[]) => [...active, ...added]
}

// 仅搜索页可见时订阅。断线、限流或连接未就绪都放弃本次弹幕，不暂存或补发。
export function connectDanmaku(receive: (item: SearchBubble) => void, skipped: () => void) {
  const events = new AbortController()
  const options = { signal: events.signal }
  let socket: WebSocket | undefined
  let ready = false
  let timer: number
  let delay = 1500

  function stop() {
    window.clearTimeout(timer)
    const old = socket
    socket = undefined
    ready = false
    old?.close()
  }

  function retry() {
    stop()
    if (events.signal.aborted || document.hidden || !navigator.onLine) { return }
    timer = window.setTimeout(connect, delay + Math.random() * 750)
    delay = Math.min(delay * 2, 60000)
  }

  function connect() {
    if (document.hidden || !navigator.onLine || events.signal.aborted) { stop(); return }
    if (socket) { return }
    window.clearTimeout(timer)
    let ws: WebSocket
    try { ws = new WebSocket(endpoint) } catch { retry(); return }
    socket = ws
    timer = window.setTimeout(retry, 10000)
    ws.onclose = () => { if (socket === ws) { retry() } }
    ws.onmessage = ({ data }) => {
      if (socket !== ws) { return }
      if (data === 'ready') { ready = true; delay = 1500 }
      else if (data === 'limited' || data === 'skipped') { skipped() }
      else if (data !== 'pong') {
        if (typeof data !== 'string' || data.length > 1024) { return }
        let item: SearchBubble
        try { item = JSON.parse(data) } catch { return }
        if (!publicQuery(item?.query) || ![item.city, item.device, item.browser, item.region ?? '', item.country ?? '', item.model ?? ''].every(value =>
          typeof value === 'string' && value.length <= 40 && !/[\p{Cc}\p{Cf}]/u.test(value))) { return }
        receive(item)
      }
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (ws.readyState !== WebSocket.OPEN) { retry(); return }
        ws.send('ping')
        timer = window.setTimeout(retry, 15000)
      }, 60000)
    }
  }

  document.addEventListener('visibilitychange', connect, options)
  window.addEventListener('pageshow', connect, options)
  window.addEventListener('pagehide', stop, options)
  window.addEventListener('offline', stop, options)
  window.addEventListener('online', connect, options)
  connect()
  return {
    publish(value: string, mode: SearchMode = 'game') {
      if (readFlag(privateKey)) { return false }
      const query = publicQuery(value)
      if (!query || !ready || socket?.readyState !== WebSocket.OPEN) { return false }
      const target = socket
      const send = ({ platformMajor, model }: Hints) => {
        if (target !== socket || !ready || readFlag(privateKey) || document.hidden || events.signal.aborted) { return false }
        const share = readFlag(modelKey)
        try { target.send(JSON.stringify({ query, mode, key: guestKey(), platformMajor, model: share ? model : undefined })); return true }
        catch { retry(); return false }
      }
      const hints = clientHints(readFlag(modelKey))
      if (!(hints instanceof Promise)) { return send(hints) }
      void hints.then(info => {
        if (!send(info) && !events.signal.aborted && !readFlag(privateKey)) { skipped() }
      })
      return true
    },
    leave() { events.abort(); stop() },
  }
}
