import { publicQuery, type SearchBubble } from '../../workers/presence/danmaku'
import { guestKey } from './chat'

export const muteKey = 'sg:danmaku:hidden'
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
}

export const preview = import.meta.env.MODE === 'development'
const endpoint = preview ? 'ws://127.0.0.1:15523/danmaku' : 'wss://online.searchgal.top/danmaku'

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
        if (!publicQuery(item?.query) || ![item.city, item.device, item.browser].every(value =>
          typeof value === 'string' && value.length <= 40)) { return }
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
    publish(value: string) {
      if (readFlag(privateKey)) { return false }
      const query = publicQuery(value)
      if (!query || !ready || socket?.readyState !== WebSocket.OPEN) { return false }
      try { socket.send(JSON.stringify({ query, key: guestKey() })); return true }
      catch { retry(); return false }
    },
    leave() { events.abort(); stop() },
  }
}
