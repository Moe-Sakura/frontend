const channelName = 'sg-presence-v1'
const endpoint = 'wss://online.searchgal.top/ws'
type Listener = (online: number | null) => void

function listen(signal: AbortSignal, publish: Listener) {
  let socket: WebSocket | undefined
  let retry = 1500
  let timer: number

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

  function connect() {
    if (signal.aborted) { return }
    let ws: WebSocket
    try { ws = new WebSocket(endpoint) } catch { reconnect(); return }
    socket = ws
    timer = window.setTimeout(reconnect, 15000)
    ws.onclose = () => { if (ws === socket) { reconnect() } }
    ws.onmessage = ({ data }) => {
      if (ws !== socket) { return }
      if (data !== 'pong') {
        if (typeof data !== 'string' || !/^[1-9]\d{0,4}$/.test(data)) { reconnect(); return }
        publish(Number(data))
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
}

// 用浏览器的同源锁选出一个可见标签页共享连接，不生成或保存访客 ID。
function join(signal: AbortSignal, update: Listener) {
  if (!navigator.locks || !window.BroadcastChannel) { listen(signal, update); return }
  const channel = new BroadcastChannel(channelName)
  signal.addEventListener('abort', () => channel.close(), { once: true })
  channel.onmessage = ({ data }) => {
    if (data === null || (Number.isSafeInteger(data) && data > 0)) { update(data) }
  }
  channel.postMessage('count')
  void navigator.locks.request(channelName, { signal }, () => {
    if (signal.aborted) { return }
    let current: number | null = null
    channel.onmessage = ({ data }) => { if (data === 'count') { channel.postMessage(current) } }
    listen(signal, count => {
      current = count
      update(count)
      channel.postMessage(count)
    })
    return new Promise<void>(release => signal.addEventListener('abort', () => release(), { once: true }))
  }).catch(() => { if (!signal.aborted) { listen(signal, update) } })
}

export function watchPresence(update: Listener) {
  let session: AbortController | undefined
  function leave() {
    session?.abort()
    session = undefined
    update(null)
  }
  function sync() {
    if (document.hidden || !navigator.onLine) { leave(); return }
    if (session) { return }
    session = new AbortController()
    try { join(session.signal, update) } catch { listen(session.signal, update) }
  }
  const events = new AbortController()
  const options = { signal: events.signal }
  document.addEventListener('visibilitychange', sync, options)
  window.addEventListener('pageshow', sync, options)
  window.addEventListener('pagehide', leave, options)
  window.addEventListener('online', sync, options)
  window.addEventListener('offline', leave, options)
  sync()
  return () => {
    events.abort()
    session?.abort()
  }
}
