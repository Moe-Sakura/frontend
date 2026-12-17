import { clientHints, modelKey, privateKey, readFlag } from './danmakuStream'
import type { SearchBubble } from '../../workers/presence/danmaku'
import type { SearchMode } from './searchSession'

const channelName = 'sg-presence-v2'
const endpoint = import.meta.env.MODE === 'development'
  ? 'ws://127.0.0.1:15523/stats'
  : 'wss://online.searchgal.top/stats'

export type LiveStats = { online: number; game: number | null; patch: number | null }
export type VisitBubble = Omit<SearchBubble, 'query'> & { event: 'join' | 'leave' }
type Snapshot = LiveStats & { visits?: boolean; models?: boolean; events?: VisitBubble[] }
type Listener = (stats: Snapshot | null) => void
// 仅用于合并同一标签页的快速刷新，不使用聊天身份。
function visitNonce() {
  try {
    const key = 'sg:visit'
    const value = sessionStorage.getItem(key) ?? crypto.randomUUID()
    sessionStorage.setItem(key, value)
    return value
  } catch { return crypto.randomUUID() }
}
type RecordSearch = (mode: SearchMode) => void

function isStats(value: unknown): value is Snapshot {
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
  let supported = false
  let visible = false
  let modelsSupported = false
  let shared = false
  let revision = 0
  let nonce: string | undefined
  let lastMajor: number | undefined

  function shareVisit() {
    const target = socket
    if (!supported || !target || target.readyState !== WebSocket.OPEN) { return }
    const next = !readFlag(privateKey)
    const share = next && modelsSupported && readFlag(modelKey)
    if (visible === next && shared === share) { return }
    const revoking = shared && !share
    const current = ++revision
    shared = share
    visible = next
    if (!visible) { target.send('quiet'); return }
    const announce = ({ platformMajor, model }: Awaited<ReturnType<typeof clientHints>>) => {
      if (socket !== target || current !== revision || target.readyState !== WebSocket.OPEN || !visible || readFlag(privateKey)) { return }
      const suffix = shared && readFlag(modelKey) ? `:${typeof model === 'string' ? model : ''}` : ''
      lastMajor = platformMajor
      nonce ??= visitNonce()
      target.send(`visit:${nonce}:${platformMajor ?? ''}${suffix}`)
    }
    if (revoking && nonce) { announce({ platformMajor: lastMajor }); return }
    const hints = clientHints(share)
    if (hints instanceof Promise) { void hints.then(announce) } else { announce(hints) }
  }
  window.addEventListener('sg:private', shareVisit, { signal })
  window.addEventListener('storage', event => {
    if (event.key === privateKey || event.key === modelKey || event.key === null) { shareVisit() }
  }, { signal })

  function disconnect() {
    window.clearTimeout(timer)
    const previous = socket
    socket = undefined
    supported = false
    visible = false
    shared = false
    modelsSupported = false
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
        if (!supported && stats.visits === true) {
          supported = true
          modelsSupported = stats.models === true
          shareVisit()
        }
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
      current = stats && { online: stats.online, game: stats.game, patch: stats.patch }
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

export function watchPresence(onCount: (stats: LiveStats | null) => void) {
  function update(stats: Snapshot | null) {
    if (Array.isArray(stats?.events)) {
      for (const event of stats.events) {
        if ((event?.event === 'join' || event?.event === 'leave') &&
          [event.country, event.region, event.city, event.device, event.browser, event.model ?? ''].every(field => typeof field === 'string' && field.length <= 40)) {
          window.dispatchEvent(new CustomEvent('sg:visit', { detail: event }))
        }
      }
    }
    onCount(stats && { online: stats.online, game: stats.game, patch: stats.patch })
  }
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
