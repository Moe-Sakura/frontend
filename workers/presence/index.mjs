// 一个站点对应一个独立房间，只转发人数。正式环境不接受本地和预览域名。
const sites = new Map([
  ['https://www.searchgal.top', 'www'],
  ['https://searchgal.top', 'www'],
  ['https://dev.searchgal.top', 'dev'],
  ['https://sg.saop.cc', 'sg'],
])

export default {
  fetch(request, env) {
    const url = new URL(request.url)
    if (url.pathname !== '/ws' || url.search) { return new Response(null, { status: 404 }) }
    const room = sites.get(request.headers.get('Origin'))
    if (!room) { return new Response(null, { status: 403 }) }
    if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response(null, { status: 426 })
    }
    return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(request)
  },
}

export class PresenceRoom {
  constructor(ctx) {
    this.ctx = ctx
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  fetch() {
    const [client, server] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server)
    this.broadcast()
    return new Response(null, { status: 101, webSocket: client })
  }

  // 休眠唤醒后直接读取运行时维护的连接，无需保存访客信息。
  broadcast(leaving) {
    const sockets = this.ctx.getWebSockets().filter(ws => ws !== leaving && ws.readyState === WebSocket.OPEN)
    const count = String(sockets.length)
    for (const socket of sockets) {
      try { socket.send(count) } catch { /* 连接可能刚刚断开。 */ }
    }
  }

  webSocketClose(ws) {
    ws.close()
    this.broadcast(ws)
  }

  webSocketError(ws) {
    this.broadcast(ws)
  }

  webSocketMessage(ws) {
    // 心跳已由运行时应答，不接受客户端上报人数或发送其他内容。
    ws.close(1008, 'Read only')
    this.broadcast(ws)
  }
}
