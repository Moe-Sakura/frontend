export type ChatMessage = { id: number; sender: string; name: string; text: string; at: number }
export type ReportReason = 'spam' | 'abuse' | 'privacy' | 'other'
export type Review = {
  sessions: { operator: string; grant: string }[]
  audit: { id: number; operator: string; action: string; target: number | null; at: number; result: string }[]
  expires: number
  offset: number
  more: boolean
  reports: (ChatMessage & { total: number; reasons: string })[]
  mutes: (Pick<ChatMessage, 'id' | 'name' | 'sender'> & { until: number; scope: 'ip' | 'guest' })[]
}
export type Moderation =
  | { action: 'report'; id: number; reason: ReportReason }
  | { action: 'login'; key: string }
  | { action: 'logout' }
  | { action: 'revoke'; grant: string }
  | { action: 'list'; offset: number }
  | { action: 'dismiss' | 'remove' | 'unmute' | 'unmuteIp'; id: number }
  | { action: 'mute' | 'muteIp'; id: number; minutes: number }
export type ModResult = {
  type: 'result'
  action: Moderation['action']
  error?: 'invalid' | 'storage' | 'slow' | 'denied' | 'gone' | 'self' | 'duplicate' | 'legacy' | 'noIp' | 'muted'
}
type Page = { messages: ChatMessage[]; before: number | null }
export type ChatEvent =
  | ({ type: 'hello'; sender: string; dev: boolean } & Page)
  | { type: 'history'; direction: 'older' | 'latest' | 'newer'; before?: number | null; after?: boolean; messages: ChatMessage[] }
  | { type: 'challenge'; sitekey: string | null; challenge: string; action: 'say' | 'report' }
  | { type: 'verified'; ok: boolean }
  | ({ type: 'message' } & ChatMessage)
  | { type: 'count'; count: number }
  | { type: 'identified' | 'restriction'; until: number; scope?: 'ip' | 'guest' }
  | { type: 'removed'; id: number }
  | ({ type: 'review' } & Review)
  | ModResult
  | { type: 'error'; code: 'invalid' | 'storage' | 'slow' | 'muted'; action?: 'older' }
  | { type: 'offline' }

type Command = { type: 'say'; name: string; text: string } | { type: 'older' | 'newer' | 'latest'; cursor?: number } | { type: 'verify'; token: string } | ({ type: 'moderate' } & Moderation)

// 与昵称和公开显示的临时编号分开。存储被禁用时只在当前页面复用。
let fallback: string | undefined
export function guestKey() {
  const name = 'sg:chat-guest'
  try {
    const saved = localStorage.getItem(name)
    if (saved && /^[0-9a-f-]{36}$/.test(saved)) { return saved }
    const key = crypto.randomUUID()
    localStorage.setItem(name, key)
    return key
  } catch {
    fallback ??= crypto.randomUUID()
    return fallback
  }
}

// 只在面板打开时连接。服务端回显才算送达，断线或超时都不自动重发。
export function joinChat(receive: (event: ChatEvent) => void, control = false) {
  const events = new AbortController()
  const options = { signal: events.signal }
  let socket: WebSocket | undefined
  let ready = false
  let retry = 1000
  let timer: number
  let ack: number
  let page: number
  let moderation: number

  function disconnect() {
    window.clearTimeout(timer)
    window.clearTimeout(ack)
    window.clearTimeout(page)
    window.clearTimeout(moderation)
    const previous = socket
    socket = undefined
    ready = false
    previous?.close()
    if (!events.signal.aborted) { receive({ type: 'offline' }) }
  }

  function reconnect() {
    disconnect()
    if (!navigator.onLine || events.signal.aborted) { return }
    timer = window.setTimeout(connect, retry + Math.random() * 500)
    retry = Math.min(30000, retry * 2)
  }

  function connect() {
    if (socket || events.signal.aborted) { return }
    if (!navigator.onLine) { disconnect(); return }
    window.clearTimeout(timer)
    let ws: WebSocket
    const endpoint = control
      ? location.origin.replace(/^http/, 'ws') + (location.pathname === '/admin-dev' ? '/control-dev' : '/control')
      : 'wss://online.searchgal.top/chat'
    try { ws = new WebSocket(endpoint) } catch { reconnect(); return }
    socket = ws
    timer = window.setTimeout(reconnect, 15000)
    let sender: string
    ws.onclose = () => { if (socket === ws) { reconnect() } }
    ws.onmessage = ({ data }) => {
      if (socket !== ws) { return }
      if (data !== 'pong') {
        let event: ChatEvent
        try { event = JSON.parse(data) } catch { reconnect(); return }
        if (event?.type === 'hello') {
          sender = event.sender
          ws.send(JSON.stringify({ type: 'identify', key: guestKey() }))
          receive(event)
          return
        }
        if (event?.type === 'identified') {
          ready = true
          retry = 1000
        }
        if (!sender) { reconnect(); return }
        if (event.type === 'challenge') { window.clearTimeout(ack); window.clearTimeout(moderation) }
        if (event.type === 'result' || event.type === 'verified') { window.clearTimeout(moderation) }
        if (event.type === 'history' || (event.type === 'error' && event.action === 'older')) {
          window.clearTimeout(page)
        } else if (event.type === 'error' || (event.type === 'message' && event.sender === sender)) {
          window.clearTimeout(ack)
        }
        receive(event)
      }
      window.clearTimeout(timer)
      timer = window.setTimeout(() => {
        if (ws.readyState !== WebSocket.OPEN) { reconnect(); return }
        ws.send('ping')
        timer = window.setTimeout(reconnect, 15000)
      }, 60000)
    }
  }

  window.addEventListener('offline', disconnect, options)
  window.addEventListener('online', connect, options)
  window.addEventListener('pagehide', disconnect, options)
  window.addEventListener('pageshow', connect, options)
  connect()
  return {
    send(command: Command) {
      if (!ready || socket?.readyState !== WebSocket.OPEN) { return false }
      try { socket.send(JSON.stringify(command)) } catch { reconnect(); return false }
      if (command.type === 'say') { ack = window.setTimeout(reconnect, 15000) }
      else if (command.type !== 'moderate' && command.type !== 'verify') { page = window.setTimeout(reconnect, 15000) }
      else { moderation = window.setTimeout(reconnect, 15000) }
      return true
    },
    leave() { events.abort(); disconnect() },
  }
}
