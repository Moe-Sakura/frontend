import type { SearchMode } from './searchSession'

const channelName = 'sg-presence-v2'
const endpoint = import.meta.env.MODE === 'development'
  ? 'ws://127.0.0.1:15523/stats'
  : 'wss://online.searchgal.top/stats'

export type LiveStats = { online: number; game: number | null; patch: number | null }
type Listener = (stats: LiveStats | null) => void
type RecordSearch = (mode: SearchMode) => void

function isStats(value: unknown): value is LiveStats {
  if (!value || typeof value !== 'object') { return false }
  const { online, game, patch } = value as LiveStats
  return Number.isSafeInteger(online) && online > 0 &&
    [game, patch].every(count => count === null || (Number.isSafeInteger(count) && count >= 0))
}

function listen(signal: AbortSignal, publish: Listener): RecordSearch {
  let socket: WebSocket | undefined
  let retry = 1500
  let timer: number
  const pending: SearchMode[] = []

  function disconnect() {
    window.clearTimeout(timer)
    const previous = socket
    socket = undefined
    previous?.close()
  }

  function reconnect() {
    disconnect()
    publish(null)
    if (signal.aborted) { return }
    timer = window.setTimeout(connect, retry + Math.random() * 1000)
    retry = Math.min(60000, retry * 2)
  }

  // 连接建立前只暂存模式，已发出的帧不会在重连后重发。
  function flush() {
    if (socket?.readyState !== WebSocket.OPEN) { return }
    while (pending[0]) {
      try { socket.send(pending[0]) } catch { reconnect(); return }
      pending.shift()
    }
  }

  function connect() {
    if (signal.aborted) { return }
    let ws: WebSocket
    try { ws = new WebSocket(endpoint) } catch { reconnect(); return }
    socket = ws
    timer = window.setTimeout(reconnect, 15000)
    ws.onopen = flush
    ws.onclose = () => { if (ws === socket) { reconnect() } }
    ws.onmessage = ({ data }) => {
      if (ws !== socket) { return }
      if (data !== 'pong') {
        let stats: unknown
        try { stats = JSON.parse(data) } catch { reconnect(); return }
        if (!isStats(stats)) { reconnect(); return }
        publish(stats)
        retry = 1500
      }
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (ws.readyState !== WebSocket.OPEN) { reconnect(); return }
        ws.send('ping')
        timer = window.setTimeout(reconnect, 15000)
      }, 60000)
    }
  }

  signal.addEventListener('abort', disconnect, { once: true })
  connect()
  return mode => {
    if (signal.aborted || pending.length >= 10) { return }
    pending.push(mode)
    flush()
  }
}

// 同源可见标签页共用一个连接。只有持锁页向服务端发送，其他页面只转交模式。
function join(signal: AbortSignal, update: Listener): RecordSearch {
  if (!navigator.locks || !window.BroadcastChannel) { return listen(signal, update) }
  const channel = new BroadcastChannel(channelName)
  signal.addEventListener('abort', () => channel.close(), { once: true })
  let leader: RecordSearch | undefined
  let current: LiveStats | null = null
  channel.onmessage = ({ data }) => {
    if (leader) {
      if (data === 'count') { channel.postMessage(current) }
      if (data === 'game' || data === 'patch') { leader(data) }
    } else if (data === null || isStats(data)) { update(data) }
  }
  channel.postMessage('count')
  void navigator.locks.request(channelName, { signal }, () => {
    if (signal.aborted) { return }
    leader = listen(signal, stats => {
      current = stats
      update(stats)
      channel.postMessage(stats)
    })
    return new Promise<void>(release => signal.addEventListener('abort', () => release(), { once: true }))
  }).catch(() => {
    if (signal.aborted) { return }
    channel.close()
    leader = listen(signal, update)
  })
  return mode => {
    if (leader) { leader(mode) } else if (!signal.aborted) { channel.postMessage(mode) }
  }
}

export function watchPresence(update: Listener) {
  let session: AbortController | undefined
  let record: RecordSearch | undefined
  function leave() {
    session?.abort()
    session = undefined
    record = undefined
    update(null)
  }
  function sync() {
    if (document.hidden || !navigator.onLine) { leave(); return }
    if (session) { return }
    session = new AbortController()
    try { record = join(session.signal, update) } catch { record = listen(session.signal, update) }
  }
  const events = new AbortController()
  const options = { signal: events.signal }
  document.addEventListener('visibilitychange', sync, options)
  window.addEventListener('pageshow', sync, options)
  window.addEventListener('pagehide', leave, options)
  window.addEventListener('online', sync, options)
  window.addEventListener('offline', leave, options)
  sync()
  return {
    record(mode: SearchMode) { record?.(mode) },
    dispose() { events.abort(); session?.abort() },
  }
}
