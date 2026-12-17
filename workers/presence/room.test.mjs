import { DatabaseSync } from 'node:sqlite'
import { afterEach, expect, it, vi } from 'vitest'
import { timingSafeEqual } from 'node:crypto'
import { verifyChallenge, widgetKey } from './guard.mjs'
import worker, { PresenceRoom } from './index.mjs'

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers() })

function route(origin, path = '/ws', upgrade = 'websocket') {
  const request = new Request('https://online.searchgal.top' + path, { headers: { origin, upgrade, 'CF-Connecting-IP': '192.0.2.4' } })
  const ROOMS = { idFromName: name => name, get: id => ({ fetch: () => id }) }
  return worker.fetch(request, { ROOMS, CHAT_IP_KEY: 'a'.repeat(32) })
}

it('只在各自的站点内同步人数', async () => {
  expect(await route('https://searchgal.top')).toBe('www')
  expect(await route('https://www.searchgal.top')).toBe('www')
  expect(await route('https://dev.searchgal.top')).toBe('dev')
  expect(await route('https://sg.saop.cc')).toBe('sg')
})

it('拒绝外部来源、普通请求和额外参数', async () => {
  expect(await route('https://www.searchgal.top.example.org').status).toBe(403)
  expect(route('null').status).toBe(403)
  expect(await route('https://sg.saop.cc', '/ws', 'http').status).toBe(426)
  expect(await route('https://sg.saop.cc', '/ws?user=1').status).toBe(404)
})

it('断开连接后只广播仍在线的总数，不向其他访客转发消息', () => {
  vi.stubGlobal('WebSocket', { OPEN: 1 })
  vi.stubGlobal('WebSocketRequestResponsePair', class {})
  const a = { readyState: 1, send: vi.fn(), close: vi.fn() }
  const b = { deserializeAttachment: () => null, readyState: 1, send: vi.fn(), close: vi.fn() }
  const c = { readyState: 3, send: vi.fn() }
  const room = new PresenceRoom({ getWebSockets: () => [a, b, c], setWebSocketAutoResponse: vi.fn() })
  room.broadcastCount(false)
  room.webSocketMessage(b, '9999')
  expect(a.send.mock.calls).toEqual([['2'], ['1']])
  expect(b.close).toHaveBeenCalledWith(1008, 'Read only')
  expect(c.send).not.toHaveBeenCalled()
})

it('生产两站共享大厅，开发站分离，不能靠参数越过来源限制', async () => {
  for (const origin of ['https://sg.saop.cc', 'https://www.searchgal.top', 'https://searchgal.top']) {
    expect(await route(origin, '/chat')).toBe('chat:public')
  }
  expect(await route('https://dev.searchgal.top', '/chat')).toBe('chat:dev')
  expect(await route('https://dev.searchgal.top', '/chat?room=public').status).toBe(404)
  expect(await route('https://example.org', '/chat').status).toBe(403)
})

function chat() {
  vi.stubGlobal('WebSocket', { OPEN: 1 })
  vi.stubGlobal('WebSocketRequestResponsePair', class {})
  const db = new DatabaseSync(':memory:')
  const sql = { exec(query, ...params) {
    const stmt = db.prepare(query)
    const rows = stmt.all(...params)
    return { toArray: () => rows, one: () => rows[0] }
  } }
  function socket(sender) {
    let session = { sender, actor: sender + '-private', ipKey: sender + '-network', next: 0 }
    const received = []
    return { received, readyState: 1, send: data => received.push(JSON.parse(data)), close: vi.fn(),
      deserializeAttachment: () => session, serializeAttachment: next => { session = next } }
  }
  const a = socket('abcd1234')
  const b = socket('deadbeef')
  const ctx = { getWebSockets: () => [a, b], setWebSocketAutoResponse: vi.fn(), storage: { sql, transactionSync: fn => fn() } }
  const room = new PresenceRoom(ctx, { CHAT_ADMINS: JSON.stringify({ owner: 'k'.repeat(32) }) })
  room.page()
  return { room, ctx, a, b, db, socket }
}

it('仅广播写入成功的纯文本，忽略伪造身份，休眠不清空发言冷却和历史', () => {
  const { room, ctx, a, b, db } = chat()
  const text = "<img src=x> ' ?"
  const data = JSON.stringify({ type: 'say', sender: 'deadbeef', name: '  雪   ', text, id: 44, at: 0 })
  room.webSocketMessage(a, data)
  expect(a.received).toEqual(b.received)
  expect(b.received[0]).toMatchObject({ type: 'message', name: '雪', sender: 'abcd1234', id: 1, text })
  const wake = new PresenceRoom(ctx, room.env)
  wake.webSocketMessage(a, data)
  expect(a.received.at(-1).code).toBe('slow')
  expect(wake.page().messages).toHaveLength(1)
  db.close()
  wake.webSocketMessage(b, data)
  expect(b.received.at(-1).code).toBe('storage')
  expect(a.received).toHaveLength(2)
})

it('拒绝空白、不可见字符、过长昵称、畸形和超长消息', () => {
  const { room, a, b, db } = chat()
  for (const [name, text] of [['', ' '], ['', '\u200b'], ['x'.repeat(17), 'a'], ['', 'a'.repeat(241)], ['', 'a\u202eb']]) {
    room.webSocketMessage(a, JSON.stringify({ type: 'say', name, text }))
    expect(a.received.at(-1).code).toBe('invalid')
  }
  room.webSocketMessage(a, '{')
  room.webSocketMessage(a, 'a'.repeat(2049))
  expect(a.close).toHaveBeenCalledWith(1009, 'Invalid frame')
  expect(b.received).toHaveLength(0)
  expect(room.page().messages).toEqual([])
  db.close()
})

it('按主键向前翻到第一条，在新消息并发插入时仍不重不漏，历史只发给请求者', () => {
  const { room, a, b, db } = chat()
  const add = db.prepare("INSERT INTO messages(sender,name,text,at) VALUES ('guest','','hello',1)")
  for (let i = 0; i < 65; i++) { add.run() }
  const { before, messages } = room.page()
  expect(messages).toHaveLength(30)
  a.serializeAttachment({ ...a.deserializeAttachment(), before })
  add.run()
  room.webSocketMessage(a, '{"type":"older","before":9999}')
  expect(b.received).toHaveLength(0)
  const first = room.page(a.received[0].before)
  expect(first.before).toBeNull()
  expect([...first.messages, ...a.received[0].messages, ...messages].map(row => row.id)).toEqual(Array.from({ length: 65 }, (_, i) => i + 1))
  db.close()
})

function manage(room, ws, action, options = {}) {
  const start = ws.received.length
  room.webSocketMessage(ws, JSON.stringify({ type: 'moderate', action, id: 1, ...options }))
  return ws.received.slice(start).find(event => event.type === 'result')
}
function setupReview() {
  const fixture = chat()
  const { room, ctx, a, b, socket } = fixture
  const admin = socket('admin')
  admin.serializeAttachment({ ...admin.deserializeAttachment(), control: true, epoch: '', grant: 'grant-1', operator: 'owner', adminUntil: Date.now() + 3600000, offset: 0 })
  ctx.getWebSockets = () => [a, b, admin]
  const say = () => room.webSocketMessage(a, JSON.stringify({ type: 'say', name: '星', text: 'hello' }))
  say()
  return { ...fixture, admin, say }
}

it('访客不能伪造权限，未配置密钥和已过期权限都无法操作', () => {
  const { room, a, admin, db } = setupReview()
  room.env = {}
  expect(manage(room, a, 'login', { key: '' }).error).toBe('denied')
  for (const action of ['remove', 'mute', 'unmute', 'muteIp', 'unmuteIp', 'list', 'dismiss']) {
    expect(manage(room, a, action, { adminUntil: Date.now() + 90000 }).error).toBe('denied')
  }
  admin.serializeAttachment({ ...admin.deserializeAttachment(), adminUntil: Date.now() - 1 })
  expect(manage(room, admin, 'remove').error).toBe('denied')
  expect(room.page().messages[0].text).toBe('hello')
  expect(JSON.stringify(a.received)).not.toContain('private')
  db.close()
})

it('举报按匿名身份去重，管理员可忽略，访客不会收到审核数据', () => {
  const { room, a, b, db, admin } = setupReview()
  expect(manage(room, a, 'report', { reason: 'spam' }).error).toBe('self')
  expect(manage(room, b, 'report', { reason: 'spam' }).error).toBeUndefined()
  const review = admin.received.at(-1)
  expect(review.reports[0]).toMatchObject({ id: 1, reasons: 'spam', total: 1, text: 'hello' })
  expect(JSON.stringify([review, a.received, b.received])).not.toContain('private')
  expect(b.received.some(x => x.type === 'review')).toBe(false)
  b.serializeAttachment({ ...b.deserializeAttachment(), nextReport: 0 })
  expect(manage(room, b, 'report', { reason: 'abuse' }).error).toBe('duplicate')
  manage(room, admin, 'dismiss')
  expect(admin.received.at(-1).reports).toEqual([])
  expect(room.page().messages).toHaveLength(1)
  db.close()
})

it('删帖清理正文和关联举报，通知所有人，不复用主键', () => {
  const { room, a, b, admin, db } = setupReview()
  manage(room, b, 'report', { reason: 'abuse' })
  manage(room, admin, 'remove')
  expect(room.page().messages).toHaveLength(0)
  expect(a.received.at(-1)).toEqual({ type: 'removed', id: 1 })
  expect(b.received.at(-1)).toEqual({ type: 'removed', id: 1 })
  expect(db.prepare('SELECT name,text FROM messages').get()).toMatchObject({ name: '', text: '' })
  expect(db.prepare('SELECT * FROM reports').all()).toEqual([])
  room.webSocketMessage(b, JSON.stringify({ type: 'say', name: '', text: 'new' }))
  expect(manage(room, admin, 'remove').error).toBe('gone')
  expect(room.page().messages[0].id).toBe(2)
  db.close()
})

it('禁言依据消息对应的标识，换昵称和连接仍生效，删帖后也可解禁，到期自动恢复', () => {
  vi.useFakeTimers()
  const { room, ctx, a, b, admin, db, socket } = setupReview()
  expect(manage(room, admin, 'mute', { minutes: -1 }).error).toBe('invalid')
  expect(manage(room, admin, 'mute', { minutes: 10, actor: 'deadbeef-private' }).error).toBeUndefined()
  expect(a.received.at(-1)).toEqual({ type: 'restriction', until: Date.now() + 600000, scope: 'guest' })
  expect(b.received.some(x => x.type === 'restriction')).toBe(false)
  const next = socket('new')
  next.serializeAttachment({ ...next.deserializeAttachment(), actor: a.deserializeAttachment().actor })
  const wake = new PresenceRoom(ctx, room.env)
  const post = () => wake.webSocketMessage(next, JSON.stringify({ type: 'say', name: '新昵称', text: 'hello' }))
  post()
  expect(next.received.at(-1).code).toBe('muted')
  vi.advanceTimersByTime(600001)
  post()
  expect(wake.page().messages).toHaveLength(2)
  manage(wake, admin, 'mute', { minutes: 60 })
  manage(wake, admin, 'remove')
  manage(wake, admin, 'unmute')
  expect(a.received.at(-1)).toEqual({ type: 'restriction', until: 0 })
  expect(wake.restriction(a.deserializeAttachment().actor, a.deserializeAttachment().ipKey).until).toBe(0)
  db.close()
})

function ipHandshake(ip, origin = 'https://www.searchgal.top', headers = {}, key = 'a'.repeat(32)) {
  const request = new Request('https://online.searchgal.top/chat', {
    headers: { origin, upgrade: 'websocket', ...(ip && { 'CF-Connecting-IP': ip }), ...headers },
  })
  const ROOMS = { idFromName: name => name, get: () => ({ fetch: req => req.headers.get('X-Chat-IP-Key') }) }
  return worker.fetch(request, { ROOMS, CHAT_IP_KEY: key })
}

it('同 IP 在主站和镜像摘要一致，dev 隔离，不采纳来访者指定的地址和标识', async () => {
  const address = '192.0.2.17'
  const key = await ipHandshake(address)
  expect(key).toMatch(/^[0-9a-f]{64}$/)
  expect(await ipHandshake(address, 'https://sg.saop.cc', {
    'X-Forwarded-For': '198.51.100.3', 'X-Chat-IP-Key': 'b'.repeat(64), 'CF-Connecting-IPv6': '2001:db8::1',
  })).toBe(key)
  expect(await ipHandshake(address, 'https://dev.searchgal.top')).not.toBe(key)
  expect(await ipHandshake('192.0.2.18')).not.toBe(key)
  expect(await ipHandshake('::ffff:192.0.2.17')).toBe(key)
  expect((await ipHandshake(null, undefined, { 'X-Forwarded-For': address })).status).toBe(403)
  expect((await ipHandshake(address, undefined, {}, '')).status).toBe(503)
  expect((await ipHandshake('2a06:98c0:3600::103')).status).toBe(403)
  expect((await ipHandshake('bad address')).status).toBe(403)
})

it('规范化 IPv6，兼容 Pseudo IPv4 覆写，禁言不扩大到整个网段', async () => {
  const key = await ipHandshake('2001:DB8:0:0:0:0:0:1')
  expect(await ipHandshake('2001:db8::1')).toBe(key)
  expect(await ipHandshake('241.0.0.4', undefined, { 'CF-Connecting-IPv6': '2001:db8::1' })).toBe(key)
  expect(await ipHandshake('2001:db8::2')).not.toBe(key)
})

it('IP 禁言作用于同地址的其他浏览器，跨重连禁止发言和举报，同名不同地址不受影响', () => {
  vi.useFakeTimers()
  const { room, a, b, admin, ctx, socket, db } = setupReview()
  const ipKey = a.deserializeAttachment().ipKey
  b.serializeAttachment({ ...b.deserializeAttachment(), ipKey })
  expect(manage(room, admin, 'muteIp', { minutes: 10, ipKey: 'forged' }).error).toBeUndefined()
  for (const guest of [a, b]) {
    expect(guest.received.at(-1)).toMatchObject({ type: 'restriction', scope: 'ip', until: Date.now() + 600000 })
  }
  expect(admin.received.at(-1).mutes[0]).toMatchObject({ id: 1, scope: 'ip' })
  expect(JSON.stringify([...a.received, ...b.received, ...admin.received])).not.toContain(ipKey)
  const other = socket('unrelated')
  const next = socket('fresh')
  next.serializeAttachment({ ...next.deserializeAttachment(), ipKey })
  const wake = new PresenceRoom(ctx, room.env)
  const data = JSON.stringify({ type: 'say', text: 'hello', name: '星', ipKey: 'forged' })
  wake.webSocketMessage(next, data)
  expect(next.received.at(-1).code).toBe('muted')
  expect(manage(wake, next, 'report', { reason: 'spam' }).error).toBe('muted')
  wake.webSocketMessage(other, data)
  expect(wake.page().messages).toHaveLength(2)
  vi.advanceTimersByTime(600001)
  wake.webSocketMessage(next, data)
  expect(wake.page().messages).toHaveLength(3)
  db.close()
})

it('浏览器和 IP 可同时禁言，删帖后可分别解除，通知保留有效期限', () => {
  vi.useFakeTimers()
  const { room, a, b, admin, db } = setupReview()
  b.serializeAttachment({ ...b.deserializeAttachment(), ipKey: a.deserializeAttachment().ipKey })
  manage(room, admin, 'mute', { minutes: 10 })
  manage(room, admin, 'muteIp', { minutes: 60 })
  expect(admin.received.at(-1).mutes.map(m => m.scope)).toEqual(['guest', 'ip'])
  manage(room, admin, 'remove')
  manage(room, admin, 'unmuteIp')
  expect(a.received.at(-1)).toMatchObject({ type: 'restriction', scope: 'guest', until: Date.now() + 600000 })
  expect(b.received.at(-1)).toMatchObject({ type: 'restriction', until: 0 })
  manage(room, admin, 'unmute')
  expect(a.received.at(-1).until).toBe(0)
  db.close()
})

it('升级前没有地址的消息仍能按浏览器禁言，不能猜测 IP', () => {
  const { room, admin, db } = setupReview()
  db.exec('UPDATE authors SET ip_key=NULL')
  expect(manage(room, admin, 'muteIp', { minutes: 10 }).error).toBe('noIp')
  expect(manage(room, admin, 'mute', { minutes: 10 }).error).toBeUndefined()
  db.close()
})

it('普通页面不得进入管理连接，公共连接即使拿到正确口令也不能登录', async () => {
  expect((await route('https://sg.saop.cc', '/control')).status).toBe(403)
  expect(await route('https://online.searchgal.top', '/control-dev')).toBe('chat:dev')
  expect(await route('https://online.searchgal.top', '/control')).toBe('chat:public')
  const { room, a } = chat()
  expect(manage(room, a, 'login', { key: 'k'.repeat(32) }).error).toBe('denied')
})

it('管理授权可立即撤销，操作有记录且不包含密钥、IP 摘要或正文', () => {
  vi.stubGlobal('crypto', { subtle: { timingSafeEqual }, randomUUID: () => 'second-grant' })
  const { room, ctx, admin, a, socket, db } = setupReview()
  const second = socket('other')
  second.serializeAttachment({ ...second.deserializeAttachment(), control: true })
  ctx.getWebSockets = () => [a, admin, second]
  expect(manage(room, second, 'login', { key: 'k'.repeat(32) }).error).toBeUndefined()
  expect(manage(room, admin, 'revoke', { grant: 'second-grant' }).error).toBeUndefined()
  expect(manage(room, second, 'remove').error).toBe('denied')
  expect(manage(room, admin, 'mute', { minutes: 10 }).error).toBeUndefined()
  room.env.CHAT_ADMIN_EPOCH = '2'
  expect(manage(room, admin, 'remove').error).toBe('denied')
  const audit = db.prepare('SELECT * FROM audit').all()
  expect(audit.map(r => r.action)).toEqual(['login', 'revoke', 'mute'])
  expect(JSON.stringify(audit)).not.toMatch(/kkkk|network|hello|private/)
  expect(a.received.some(m => m.audit)).toBe(false)
})

it('按房间、网络、访客限流，休眠和换连接不重置预算', () => {
  const { room, ctx, a } = chat()
  const now = Date.now()
  const identity = a.deserializeAttachment()
  for (let i = 0; i < 8; i++) { expect(room.budgets.take('login', identity, now)).toBeTruthy() }
  const wake = new PresenceRoom(ctx, room.env)
  expect(wake.budgets.take('login', { ...identity, actor: 'other' }, now)).toBeNull()
  expect(wake.budgets.take('login', identity, now + 300001)).toBeTruthy()
  for (const [op, n] of [['open', 24], ['history', 60], ['say', 10], ['report', 6], ['verify', 4]]) {
    for (let i = 0; i < n; i++) { expect(wake.budgets.take(op, identity, now)).toBeTruthy() }
    expect(wake.budgets.take(op, identity, now)).toBeNull()
  }
})

it('清理过期管理数据，保留正文和有效禁言，删帖后原连接可再发言', async () => {
  vi.useFakeTimers()
  const { room, db, ctx, admin, a, b, say } = setupReview()
  ctx.storage.setAlarm = vi.fn()
  manage(room, admin, 'remove')
  expect(db.prepare('SELECT * FROM authors').all()).toEqual([])
  vi.advanceTimersByTime(3100)
  say()
  expect(db.prepare('SELECT * FROM authors').all()).toHaveLength(1)
  manage(room, b, 'report', { reason: 'spam', id: 2 })
  manage(room, admin, 'dismiss', { id: 2 })
  manage(room, admin, 'muteIp', { minutes: 60, id: 2 })
  await room.alarm()
  expect(room.restriction('other', a.deserializeAttachment().ipKey).until).toBeGreaterThan(Date.now())
  vi.advanceTimersByTime(31 * 86400000)
  await room.alarm()
  for (const table of ['reports', 'ip_mutes', 'audit', 'budgets']) {
    expect(db.prepare('SELECT * FROM ' + table).all()).toEqual([])
  }
  expect(room.page().messages).toHaveLength(1)
})

it('异常发言要求验证，失败不放行，通过后手动重发且仍受限流', async () => {
  const { room, a } = chat()
  Object.assign(room.env, { TURNSTILE_SITE_KEY: 'site', TURNSTILE_SECRET: 'secret' })
  a.serializeAttachment({ ...a.deserializeAttachment(), hostname: 'sg.saop.cc', suspicious: true })
  const say = () => room.webSocketMessage(a, JSON.stringify({ type: 'say', text: 'ok', name: '' }))
  say()
  const event = a.received.at(-1)
  expect(event.type).toBe('challenge')
  const check = () => room.webSocketMessage(a, '{"type":"verify","token":"test"}')
  const proof = { success: true, hostname: 'sg.saop.cc', action: 'chat_write', cdata: event.challenge }
  vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(Response.json({ ...proof, hostname: 'other' })).mockResolvedValueOnce(Response.json(proof)))
  await check()
  expect(a.received.at(-1).ok).toBe(false)
  say()
  expect(room.page().messages).toHaveLength(0)
  await check()
  expect(a.received.at(-1).ok).toBe(true)
  expect(room.page().messages).toHaveLength(0)
  say()
  expect(room.page().messages).toHaveLength(1)
  say()
  expect(a.received.at(-1).code).toBe('slow')
})

it('测试密钥仅限回环，生产校验失败、超时、重复及动作不符均拒绝', async () => {
  const session = { hostname: 'sg.saop.cc', challenge: 'nonce' }
  const env = { TURNSTILE_SITE_KEY: 'site', TURNSTILE_SECRET: 'secret' }
  expect(widgetKey({ ...env, TURNSTILE_SITE_KEY: '1x00000000000000000000AA' }, session)).toBeNull()
  for (const data of [{ success: false }, { success: true, hostname: session.hostname, action: 'other', cdata: 'nonce' },
    { success: true, hostname: session.hostname, action: 'chat_write', cdata: 'wrong' }]) {
    vi.stubGlobal('fetch', async () => Response.json(data))
    expect(await verifyChallenge(env, session, 'response')).toBe(false)
  }
  vi.stubGlobal('fetch', async () => { throw Error('network') })
  expect(await verifyChallenge(env, session, 'response')).toBe(false)
})

it('验证请求仅访问固定的 Siteverify，拒绝重定向', async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 302 }))
  vi.stubGlobal('fetch', fetcher)
  const env = { TURNSTILE_SITE_KEY: 'site', TURNSTILE_SECRET: 'secret' }
  expect(await verifyChallenge(env, { hostname: 'sg.saop.cc', challenge: 'nonce' }, 'response')).toBe(false)
  expect(fetcher).toHaveBeenCalledWith('https://challenges.cloudflare.com/turnstile/v0/siteverify',
    expect.objectContaining({ method: 'POST', redirect: 'manual' }))
})

it('并发或握手预算耗尽时不再加载历史', () => {
  const { room, ctx, a } = chat()
  const page = vi.spyOn(room, 'page')
  const request = new Request('https://online.searchgal.top/chat', {
    headers: { Origin: 'https://sg.saop.cc', 'X-Chat-IP-Key': '1'.repeat(64) },
  })
  ctx.getWebSockets = () => Array(12).fill(a)
  expect(room.fetch(request).status).toBe(429)
  ctx.getWebSockets = () => []
  vi.spyOn(room.budgets, 'take').mockReturnValue(null)
  expect(room.fetch(request).status).toBe(429)
  expect(page).not.toHaveBeenCalled()
})

it('只在频繁发言时要求验证，重连不能解除同一访客的验证要求', () => {
  vi.useFakeTimers()
  const { room, ctx, a, socket } = chat()
  const data = JSON.stringify({ type: 'say', text: 'ok', name: '' })
  for (let i = 0; i < 5; i++) {
    room.webSocketMessage(a, data)
    vi.advanceTimersByTime(3100)
  }
  const next = socket('new')
  next.serializeAttachment({ ...next.deserializeAttachment(), actor: a.deserializeAttachment().actor })
  const wake = new PresenceRoom(ctx, room.env)
  wake.webSocketMessage(next, data)
  expect(next.received.at(-1)).toMatchObject({ type: 'challenge', sitekey: null })
  expect(wake.page().messages).toHaveLength(5)
})

it('双向翻页和跳回最新不遗漏已发送的消息', () => {
  vi.useFakeTimers()
  const { room, db, a } = chat()
  const insert = db.prepare("INSERT INTO messages(sender,name,text,at) VALUES ('guest','','test',1)")
  for (let i = 0; i < 155; i++) { insert.run() }
  room.webSocketMessage(a, JSON.stringify({ type: 'newer', cursor: 30 }))
  expect(a.received.at(-1).messages.map(m => m.id)).toEqual(Array.from({ length: 30 }, (_, i) => i + 31))
  expect(a.received.at(-1).after).toBe(true)
  vi.advanceTimersByTime(501)
  room.webSocketMessage(a, JSON.stringify({ type: 'latest' }))
  expect(a.received.at(-1).messages.at(-1).id).toBe(155)
})

it('弹幕共享大厅的禁言范围，内部握手不接受来访者提供的城市和设备', async () => {
  expect(await route('https://sg.saop.cc', '/danmaku')).toBe('chat:public')
  expect(await route('https://dev.searchgal.top', '/danmaku')).toBe('chat:dev')
  expect((await route('https://example.org', '/danmaku')).status).toBe(403)
  expect((await route('https://sg.saop.cc', '/danmaku?query=hello')).status).toBe(404)
  const request = new Request('https://online.searchgal.top/danmaku', {
    headers: { Origin: 'https://www.searchgal.top', Upgrade: 'websocket', 'CF-Connecting-IP': '192.0.2.4',
      'User-Agent': 'Android 13; Firefox/134', 'X-Bubble-Profile': 'untrusted' },
  })
  request.cf = { city: '上海' }
  const ROOMS = { idFromName: name => name, get: () => ({ fetch: req => req.headers }) }
  const headers = await worker.fetch(request, { ROOMS, CHAT_IP_KEY: 'a'.repeat(32) })
  expect(JSON.parse(decodeURIComponent(headers.get('X-Bubble-Profile')))).toEqual({ city: '上海', device: 'Android', browser: 'Firefox' })
  expect(headers.has('User-Agent')).toBe(false)
  expect(headers.has('CF-Connecting-IP')).toBe(false)
})

it('弹幕只广播给订阅者，既不进入聊天计数或历史，也不绕开 IP 禁言与冷却', async () => {
  const { ctx, room, a, b, db } = chat()
  const profile = { city: 'Shanghai', device: 'Android', browser: 'Firefox' }
  const feed = () => {
    let attachment = { feed: true, ipKey: 'feed-net', next: 0, profile }
    return { readyState: 1, send: vi.fn(), close: vi.fn(), deserializeAttachment: () => attachment, serializeAttachment: next => { attachment = next } }
  }
  const user = feed()
  const other = feed()
  ctx.getWebSockets = tag => tag === 'danmaku' ? [user, other] : [a, b, user, other]
  room.broadcastCount(true)
  expect(a.received[0]).toEqual({ type: 'count', count: 2 })
  room.webSocketMessage(a, JSON.stringify({ type: 'say', name: '', text: 'chat' }))
  expect(user.send).not.toHaveBeenCalled()
  const key = crypto.randomUUID()
  const msg = JSON.stringify({ key, query: '夏日口袋', city: 'spoofed', name: 'guest', browser: 'bad' })
  await room.webSocketMessage(user, JSON.stringify({ key, query: 'abc@example.org' }))
  expect(other.send).not.toHaveBeenCalled()
  await room.webSocketMessage(user, msg)
  expect(JSON.parse(other.send.mock.calls[0][0])).toEqual({ ...profile, query: '夏日口袋' })
  expect(a.received).toHaveLength(2)
  expect(room.page().messages.map(m => m.text)).toEqual(['chat'])
  await room.webSocketMessage(user, msg)
  expect(user.send).toHaveBeenLastCalledWith('limited')
  db.prepare('INSERT INTO ip_mutes VALUES (?,?,?,?,?)').run('feed-net', 3, 's', 'n', Date.now() + 10000)
  await room.webSocketMessage(other, msg)
  expect(other.send.mock.calls.map(([data]) => data)).toHaveLength(2)
  expect(other.send).toHaveBeenLastCalledWith('limited')
  db.close()
})

it('新统计连接和旧人数连接共用本站房间，镜像和开发站单独累计', async () => {
  for (const [origin, site] of [['https://www.searchgal.top', 'www'], ['https://searchgal.top', 'www'],
    ['https://sg.saop.cc', 'sg'], ['https://dev.searchgal.top', 'dev']]) {
    expect(await route(origin, '/stats')).toBe(site)
  }
  expect((await route('https://invalid.example', '/stats')).status).toBe(403)
  expect((await route('https://sg.saop.cc', '/stats?mode=patch')).status).toBe(404)
})

it('按模式累计、合并推送，重建对象后总数保留，旧连接始终只接收人数', () => {
  vi.useFakeTimers()
  const { room, ctx, a, b, db } = chat()
  a.serializeAttachment({ stats: true, ipKey: 'first' })
  b.serializeAttachment({ stats: true, ipKey: 'second' })
  const legacy = { readyState: 1, send: vi.fn(), deserializeAttachment: () => null }
  ctx.getWebSockets = () => [a, b, legacy]
  room.broadcastCount(false)
  expect(a.received).toEqual([{ online: 3, game: 0, patch: 0 }])
  room.webSocketMessage(a, 'game')
  room.webSocketMessage(a, 'patch')
  room.webSocketMessage(b, 'game')
  vi.advanceTimersByTime(151)
  expect(a.received).toHaveLength(2)
  expect(a.received.at(-1)).toEqual({ online: 3, game: 2, patch: 1 })
  expect(b.received).toEqual(a.received)
  expect(legacy.send.mock.calls.every(([frame]) => frame === '3')).toBe(true)
  const wake = new PresenceRoom(ctx, room.env)
  expect(wake.searchTotals()).toEqual({ game: 2, patch: 1 })
  wake.webSocketMessage(b, 'patch')
  wake.webSocketClose(a)
  ctx.getWebSockets = () => [b, legacy]
  vi.advanceTimersByTime(151)
  expect(b.received.at(-1)).toEqual({ online: 2, game: 2, patch: 2 })
  expect(db.prepare('SELECT count(*) AS n FROM search_totals').get().n).toBe(1)
  db.close()
})

it('统计通道拒绝携带查询词或指定增量，按地址合并限流', () => {
  vi.useFakeTimers()
  const { room, a, b, db } = chat()
  for (const socket of [a, b]) { socket.serializeAttachment({ stats: true, ipKey: 'same' }) }
  room.webSocketMessage(a, '{"mode":"game","count":99,"query":"ignored"}')
  expect(a.close).toHaveBeenCalledWith(1008, 'Invalid search mode')
  expect(room.searchTotals()).toEqual({ game: 0, patch: 0 })
  for (let i = 0; i < 260; i++) { room.webSocketMessage(b, 'patch') }
  expect(room.searchTotals()).toEqual({ game: 0, patch: 20 })
  const other = { deserializeAttachment: () => ({ stats: true, ipKey: 'different' }) }
  room.webSocketMessage(other, 'game')
  expect(room.searchTotals()).toEqual({ game: 1, patch: 20 })
  vi.advanceTimersByTime(10001)
  room.webSocketMessage(b, 'game')
  expect(room.searchTotals()).toEqual({ game: 2, patch: 20 })
  db.close()
})
