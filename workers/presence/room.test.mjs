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

function chat(db = new DatabaseSync(':memory:')) {
  vi.stubGlobal('WebSocket', { OPEN: 1 })
  vi.stubGlobal('WebSocketRequestResponsePair', class {})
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
  request.cf = { country: 'CN', region: 'Shanghai', city: '上海', postalCode: 'private' }
  const ROOMS = { idFromName: name => name, get: () => ({ fetch: req => req.headers }) }
  const headers = await worker.fetch(request, { ROOMS, CHAT_IP_KEY: 'a'.repeat(32) })
  expect(JSON.parse(decodeURIComponent(headers.get('X-Bubble-Profile')))).toEqual({ country: 'CN', region: 'Shanghai', city: '上海', device: 'Android 13', browser: 'Firefox 134' })
  expect(headers.has('User-Agent')).toBe(false)
  expect(headers.has('CF-Connecting-IP')).toBe(false)
})

it('弹幕只广播给订阅者，既不进入聊天计数或历史，也不绕开 IP 禁言与冷却', async () => {
  const { ctx, room, a, b, db } = chat()
  const profile = { country: 'CN', region: 'Shanghai', city: 'Shanghai', device: 'Android', browser: 'Firefox 145' }
  const feed = () => {
    let attachment = { feed: true, site: 'www', ipKey: 'feed-net', next: 0, profile: { ...profile, model: 'Pixel 9' } }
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
  const msg = JSON.stringify({ key, query: '夏日口袋', mode: 'patch', country: 'US', region: 'bad', platformMajor: 15, device: 'spoofed', city: 'spoofed', name: 'guest', browser: 'bad' })
  await room.webSocketMessage(user, JSON.stringify({ key, query: 'abc@example.org' }))
  expect(other.send).not.toHaveBeenCalled()
  await room.webSocketMessage(user, msg)
  expect(JSON.parse(other.send.mock.calls[0][0])).toEqual({ ...profile, device: 'Android 15', query: '夏日口袋' })
  expect(a.received).toHaveLength(2)
  expect(room.page().messages.map(m => m.text)).toEqual(['chat'])
  await room.webSocketMessage(user, JSON.stringify({ key, query: '白色相簿', mode: 'game' }))
  expect(other.send).toHaveBeenCalledTimes(1)
  expect(user.send).toHaveBeenLastCalledWith('limited')
  db.prepare('INSERT INTO ip_mutes VALUES (?,?,?,?,?)').run('feed-net', 3, 's', 'n', Date.now() + 10000)
  await room.webSocketMessage(other, msg)
  expect(other.send).toHaveBeenCalledTimes(2)
  expect(other.send).toHaveBeenLastCalledWith('limited')
  expect(room.queries('www', 'game').entries).toEqual([])
  expect(room.queries('www', 'patch')).toEqual({ next: null, entries: [{ query: '夏日口袋', at: expect.any(Number), profile: { ...profile, device: 'Android 15' } }] })
  expect(room.queries('sg', 'patch')).toEqual({ entries: [], next: null })
  db.close()
})

it('搜索弹幕每连接冷却四秒，同一访客的多条连接共享三十秒总额度', async () => {
  vi.useFakeTimers()
  const { room, a, b, db } = chat()
  const profile = { country: 'JP', region: '', city: '', device: '', browser: '' }
  for (const socket of [a, b]) {
    socket.serializeAttachment({ feed: true, site: 'www', ipKey: 'feed-net', profile })
    socket.send = vi.fn()
  }
  const key = crypto.randomUUID()
  const send = (socket, query) => room.webSocketMessage(socket, JSON.stringify({ key, query, mode: 'game' }))
  const terms = () => room.queries('www', 'game').entries.map(row => row.query)
  await Promise.all([send(a, '一'), send(a, '连续提交')])
  // 并发请求的限流回执可能早于第一条弹幕的异步广播。
  expect(a.send).toHaveBeenCalledTimes(2)
  expect(a.send).toHaveBeenCalledWith('limited')
  expect(terms()).toEqual(['一'])
  await send(b, '二')
  vi.advanceTimersByTime(3999)
  await send(a, '窗口未到')
  expect(terms()).toEqual(['二', '一'])
  vi.advanceTimersByTime(1)
  await send(a, '三')
  await send(b, '四')
  vi.advanceTimersByTime(4000)
  await send(a, '五')
  await send(b, '超出总限额')
  expect(b.send).toHaveBeenLastCalledWith('limited')
  expect(terms()).toEqual(['五', '四', '三', '二', '一'])
  vi.advanceTimersByTime(22000)
  await send(b, '六')
  expect(terms()[0]).toBe('六')
  db.close()
})

it('同一房间可广播超过 45 条搜索弹幕，不再读写旧的房间限额', async () => {
  vi.useFakeTimers()
  const { room, a, b, db, socket } = chat()
  const profile = { country: '', region: '', city: '', device: '', browser: '' }
  for (let i = 0; i < 48; i++) {
    const sender = socket(String(i))
    sender.serializeAttachment({ feed: true, site: 'www', ipKey: 'network-' + Math.floor(i / 12), profile })
    await room.webSocketMessage(sender, JSON.stringify({ key: crypto.randomUUID(), query: '作品' + i, mode: 'game' }))
  }
  expect(a.received).toHaveLength(48)
  expect(b.received[45].query).toBe('作品45')
  expect(room.queries('www', 'game').entries).toHaveLength(48)
  const roomKey = 'danmaku/room'
  expect(db.prepare('SELECT n FROM budgets WHERE k=?').get(roomKey)).toBeUndefined()
  const now = Date.now()
  db.prepare('INSERT INTO budgets(k,n,expires) VALUES(?,?,?)').run(roomKey, 45, now + 30000)
  expect(room.budgets.take('danmaku', { ipKey: 'new', actor: 'new' }, now)).toEqual({ network: 1, visitor: 1 })
  expect(db.prepare('SELECT n FROM budgets WHERE k=?').get(roomKey).n).toBe(45)
  db.close()
})

it('弹幕继续按 IP 和访客独立计数，聊天的房间上限不变', () => {
  const { room, ctx, db } = chat()
  const now = Date.now()
  const take = (ipKey, actor) => room.budgets.take('danmaku', { ipKey, actor }, now)
  for (let i = 0; i < 12; i++) {
    expect(take('one', String(i))).toEqual({ network: i + 1, visitor: 1 })
  }
  expect(take('one', 'other')).toBeNull()
  for (let i = 0; i < 5; i++) {
    expect(take('ip' + i, 'other')).toEqual({ network: 1, visitor: i + 1 })
  }
  const wake = new PresenceRoom(ctx, room.env)
  expect(wake.budgets.take('danmaku', { ipKey: 'two', actor: 'other' }, now)).toBeNull()
  expect(wake.budgets.take('danmaku', { ipKey: 'one', actor: 'fresh' }, now)).toBeNull()
  expect(wake.budgets.take('danmaku', { ipKey: 'one', actor: 'other' }, now + 30000)).toEqual({ network: 1, visitor: 1 })
  for (let i = 0; i < 100; i++) {
    expect(room.budgets.take('say', { ipKey: String(i), actor: String(i) }, now)).toBeTruthy()
  }
  expect(room.budgets.take('say', { ipKey: 'fresh', actor: 'fresh' }, now)).toBeNull()
  db.close()
})

it('同一批超过十二条进出场事件完整合并广播', () => {
  vi.useFakeTimers()
  const { room, a, db } = chat()
  a.serializeAttachment({ stats: true, profile: {} })
  for (let i = 0; i < 20; i++) {
    room.visitEvent({ profile: { city: String(i) } }, i % 2 ? 'join' : 'leave')
  }
  vi.advanceTimersByTime(151)
  expect(a.received).toHaveLength(1)
  expect(a.received[0].events).toHaveLength(20)
  expect(a.received[0].events[0]).toEqual({ city: '0', event: 'leave' })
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

it('历史读取按来源隔离，不建立连接，拒绝用户自选站点和额外查询参数', async () => {
  const { room, db } = chat()
  const mock = vi.fn((id, request) => room.fetch(request))
  const ROOMS = { idFromName: name => name, get: id => ({ fetch: request => mock(id, request) }) }
  const history = (path, origin = 'https://sg.saop.cc') => worker.fetch(new Request('https://online.searchgal.top/stats/' + path,
    { headers: { origin, 'CF-Connecting-IP': '192.0.2.15', 'X-Chat-IP-Key': 'fake' } }), { ROOMS, CHAT_IP_KEY: 'a'.repeat(32) })
  expect((await history('history', 'https://other.example')).status).toBe(403)
  expect((await history('visitors?site=www')).status).toBe(404)
  expect(mock).not.toHaveBeenCalled()
  room.saveQuery('www', 'game', '主站', Date.now())
  const terms = await history('queries/game')
  expect(mock.mock.calls[0][0]).toBe('chat:public')
  expect(await terms.json()).toEqual({ entries: [], next: null })
  expect(terms.headers.get('Access-Control-Allow-Origin')).toBe('https://sg.saop.cc')
  expect(terms.headers.get('Cache-Control')).toBe('no-store')
  expect(await (await history('visitors')).json()).toEqual({ active: [], recent: [], next: null })
  expect(mock.mock.calls[1][0]).toBe('sg')
  expect(mock.mock.calls[1][1].headers.has('Upgrade')).toBe(false)
  expect((await history('queries/game', 'https://dev.searchgal.top')).status).toBe(200)
  expect(mock.mock.calls[2][0]).toBe('chat:dev')
  expect((await history('queries/game?before=3')).status).toBe(200)
  for (const cursor of ['foo', '0', '5&before=1', '3.5', '1&site=www', '9999999999999999']) {
    expect((await history('history?before=' + cursor)).status).toBe(404)
  }
  db.close()
})

it('当前名单和历史使用随机编号，快速重连不刷屏，静默离开不留记录', () => {
  vi.useFakeTimers()
  const { room, ctx, a, b, db } = chat()
  const profile = { country: 'US', region: 'California', city: 'Los Angeles', device: 'Windows', browser: 'Chrome 143' }
  const auth = { stats: true, ipKey: 'secret', profile }
  a.serializeAttachment(auth)
  b.serializeAttachment(auth)
  const token = crypto.randomUUID()
  room.webSocketMessage(a, 'visit:' + token + ':15')
  vi.advanceTimersByTime(151)
  const open = room.visitors().active
  expect(open).toEqual([{ id: expect.stringMatching(/^[a-f0-9]{8}$/), joined: expect.any(Number), profile: { ...profile, device: 'Windows 11' } }])
  expect(b.received.at(-1).events).toEqual([{ ...profile, device: 'Windows 11', event: 'join' }])
  room.webSocketClose(a)
  ctx.getWebSockets = () => [b]
  vi.advanceTimersByTime(2300)
  room.webSocketMessage(b, 'visit:' + token + ':15')
  expect(room.visitors().active).toEqual(open)
  vi.advanceTimersByTime(3000)
  expect(b.received.flatMap(msg => msg.events ?? [])).toHaveLength(1)
  expect(room.visitors().recent).toEqual([])
  a.serializeAttachment(auth)
  ctx.getWebSockets = () => [a]
  room.webSocketClose(b)
  vi.advanceTimersByTime(4200)
  expect(a.received.at(-1).events).toEqual([{ ...profile, device: 'Windows 11', event: 'leave' }])
  const wake = new PresenceRoom(ctx, room.env)
  const list = wake.visitors()
  expect(list.recent).toEqual([{ ...open[0], departed: expect.any(Number) }])
  expect(JSON.stringify(list)).not.toContain('secret')
  expect(JSON.stringify(list)).not.toContain(token)
  wake.webSocketMessage(a, 'visit:' + token + ':15')
  wake.webSocketMessage(a, 'quiet')
  expect(wake.visitors().active).toEqual([])
  wake.webSocketClose(a)
  vi.advanceTimersByTime(5000)
  expect(wake.visitors().recent).toHaveLength(1)
  vi.setSystemTime(Date.now() + 365 * 86400000)
  expect(wake.visitors().recent).toHaveLength(1)
  for (let n = 0; n < 55; n++) {
    db.prepare('INSERT INTO visitor_history(visitor,departed) VALUES(?,?)').run(JSON.stringify({ ...open[0], id: String(n) }), Date.now())
  }
  const latest = wake.visitors()
  expect(latest.recent).toHaveLength(50)
  const earlier = wake.visitors(latest.next)
  expect(earlier.recent).toHaveLength(6)
  expect(earlier.recent.at(-1).id).toBe(open[0].id)
  expect(earlier.next).toBeNull()
  db.close()
})

it('旧搜索词不补填访客资料，新记录只保存该次弹幕公开的地区、机型、系统和浏览器', async () => {
  const db = new DatabaseSync(':memory:')
  db.exec('CREATE TABLE public_queries (id INTEGER PRIMARY KEY, site TEXT NOT NULL, mode TEXT NOT NULL, query TEXT NOT NULL, at INTEGER NOT NULL)')
  db.prepare('INSERT INTO public_queries(site,mode,query,at) VALUES(?,?,?,?)').run('www', 'game', '旧记录', 1)
  const { room, ctx, a } = chat(db)
  const profile = { country: 'JP', region: 'Tokyo', city: 'Shibuya', device: 'Android', browser: 'Chrome 145' }
  a.serializeAttachment({ feed: true, site: 'www', ipKey: 'test-network', profile, next: 0 })
  const key = crypto.randomUUID()
  await room.webSocketMessage(a, JSON.stringify({ key, mode: 'game', query: '新记录', platformMajor: 16, model: 'SM-S9280', city: 'forged' }))
  const wake = new PresenceRoom(ctx, room.env)
  const visible = { ...profile, device: 'Android 16', model: 'Samsung Galaxy S24 Ultra' }
  expect(wake.queries('www', 'game')).toEqual({ entries: [
    { query: '新记录', at: expect.any(Number), profile: visible },
    { query: '旧记录', at: 1 },
  ], next: null })
  expect(JSON.parse(db.prepare('SELECT profile FROM public_queries WHERE id=2').get().profile)).toEqual(visible)
  expect(wake.queries('www', 'patch').entries).toEqual([])
  expect(wake.queries('sg', 'game').entries).toEqual([])
  db.close()
})

it('公开词永久存储，翻页不串站点和模式，插入新词不打乱旧页', () => {
  const { room, db } = chat()
  for (let i = 0; i < 55; i++) { room.saveQuery('www', 'game', '词' + i, Date.now()) }
  room.saveQuery('sg', 'patch', '镜像', Date.now())
  room.saveQuery('www', 'ignored', '不应写入', Date.now())
  const latest = room.queries('www', 'game')
  expect(latest.entries).toHaveLength(50)
  expect(latest.entries[0].query).toBe('词54')
  room.saveQuery('www', 'game', '新词', Date.now())
  const earlier = room.queries('www', 'game', latest.next)
  expect(earlier.entries.map(row => row.query)).toEqual(['词4', '词3', '词2', '词1', '词0'])
  expect(earlier.next).toBeNull()
  expect(db.prepare('SELECT count(*) AS n FROM public_queries').get().n).toBe(57)
  db.close()
})

it('小时聚合与历史总数分离，跨整点保留峰值，跨周仍能回查', () => {
  const { room, ctx, db } = chat()
  const hour = 3600000
  const now = 500 * hour
  expect(room.statsHistory(now).hours).toEqual([])
  room.sampleHour(now, 3, 'game')
  room.sampleHour(now + 1234, 2, 'patch')
  const wake = new PresenceRoom(ctx, room.env)
  wake.sampleHour(now + 2 * hour, 1, 'patch')
  expect(wake.statsHistory(now + 2 * hour).hours).toEqual([
    { peak: 3, game: 1, patch: 1 }, { peak: 2, game: 0, patch: 0 }, { peak: 2, game: 0, patch: 1 },
  ])
  expect(wake.statsHistory(now + 168 * hour).hours).toHaveLength(168)
  wake.sampleHour(now + 170 * hour, 0)
  expect(db.prepare('SELECT count(*) AS n FROM stats_hours').get().n).toBe(3)
  expect(wake.statsHistory(now + 170 * hour).since).toBe(now)
  expect(wake.statsHistory(now + hour - 1).hours).toEqual([{ peak: 3, game: 1, patch: 1 }])
  db.close()
})

it('机型按当前访问授权展示，撤销时不重新进场，重连不会恢复已隐藏的机型', () => {
  vi.useFakeTimers()
  const { room, ctx, a, b, db } = chat()
  const profile = { country: 'JP', region: '', city: '', device: 'Android', browser: 'Chrome 145', model: 'Pixel 9' }
  a.serializeAttachment({ stats: true, profile, ipKey: 'one' })
  b.serializeAttachment({ stats: true, profile, ipKey: 'two' })
  const frame = 'visit:' + crypto.randomUUID() + ':16'
  room.webSocketMessage(a, frame)
  vi.advanceTimersByTime(200)
  expect(b.received.at(-1).events[0]).not.toHaveProperty('model')
  const first = room.visitors().active[0]
  room.webSocketMessage(a, frame + ':SM-S9280')
  expect(room.visitors().active[0].profile.model).toBe('Samsung Galaxy S24 Ultra')
  room.webSocketMessage(a, frame)
  expect(room.visitors().active[0]).toEqual(first)
  room.webSocketMessage(a, frame + ':')
  expect(room.visitors().active[0].profile.model).toBe('Pixel 9')
  room.webSocketClose(a)
  ctx.getWebSockets = () => [b]
  b.serializeAttachment({ stats: true, profile, ipKey: 'one' })
  room.webSocketMessage(b, frame)
  vi.advanceTimersByTime(4400)
  expect(room.visitors().active).toEqual([first])
  expect(b.received.flatMap(packet => packet.events ?? [])).toHaveLength(1)
  db.close()
})

it('同一小时只持久化新峰值，空白小时继承最新在线数，休眠后不继承旧峰值', () => {
  const { room, db, ctx } = chat()
  const h = 3600000
  const writes = () => db.prepare('SELECT total_changes() n').get().n
  room.sampleHour(h, 9)
  const baseline = writes()
  for (const n of [5, 3, 6, 4, 2]) { room.sampleHour(h + 1, n) }
  expect(writes()).toBe(baseline)
  expect(room.statsHistory(2 * h).hours.map(row => row.peak)).toEqual([9, 2])
  const wake = new PresenceRoom(ctx, room.env)
  expect(wake.statsHistory(2 * h).hours.map(row => row.peak)).toEqual([9, 2])
  wake.sampleHour(3 * h, 1)
  wake.sampleHour(3 * h + 1, 4)
  wake.sampleHour(3 * h + 2, 0)
  ctx.getWebSockets = () => []
  expect(new PresenceRoom(ctx, room.env).statsHistory(4 * h).hours.map(row => row.peak)).toEqual([9, 2, 4, 0])
  db.close()
})

it('旧累计升级不重复计数，一小时只切换一次基数，跨小时和冷启动不丢历史', () => {
  vi.useFakeTimers()
  const { room, ctx, db, a } = chat()
  const h = 3600000
  vi.setSystemTime(12 * h)
  db.exec('CREATE TABLE search_totals (id INTEGER PRIMARY KEY, game INTEGER NOT NULL, patch INTEGER NOT NULL)')
  db.exec('INSERT INTO search_totals VALUES (1,100,20)')
  room.sampleHour(Date.now(), 2, 'game')
  expect(room.searchTotals()).toEqual({ game: 100, patch: 20 })
  const session = { ipKey: 'ip', stats: true }
  room.recordSearch(a, session, 'game')
  const changes = () => db.prepare('SELECT total_changes() n').get().n
  const before = changes()
  room.recordSearch(a, session, 'patch')
  expect(changes() - before).toBe(1)
  const wake = new PresenceRoom(ctx, room.env)
  expect(wake.searchTotals()).toEqual({ game: 101, patch: 21 })
  vi.setSystemTime(14 * h)
  wake.recordSearch(a, session, 'game')
  const next = new PresenceRoom(ctx, room.env)
  expect(next.searchTotals()).toEqual({ game: 102, patch: 21 })
  expect(next.statsHistory(Date.now()).hours.map(r => [r.game, r.patch])).toEqual([[2, 1], [0, 0], [1, 0]])
  db.close()
})

it('弹幕双额度共用一次写入，继承旧限额，拒绝不写入，超出合并容量后仍跨休眠生效', () => {
  const { room, ctx, db } = chat()
  const now = Date.now()
  const session = { ipKey: 'net1', actor: 'user1' }
  db.prepare('INSERT INTO budgets VALUES(?,?,?)').run('danmaku/visitor/user1', 4, now + 1000)
  const changes = () => db.prepare('SELECT total_changes() n').get().n
  const before = changes()
  expect(room.budgets.take('danmaku', session, now)).toEqual({ network: 1, visitor: 5 })
  expect(room.budgets.take('danmaku', session, now)).toBeNull()
  expect(changes() - before).toBe(1)
  for (let i = 0; i < 90; i++) {
    expect(room.budgets.take('danmaku', { ipKey: String(i), actor: String(i) }, now)).toBeTruthy()
  }
  const wake = new PresenceRoom(ctx, room.env)
  expect(wake.budgets.take('danmaku', session, now)).toBeNull()
  expect(wake.budgets.take('danmaku', session, now + 1000)).toEqual({ network: 2, visitor: 1 })
  expect(wake.budgets.take('danmaku', { ipKey: '89', actor: '89' }, now + 1000)).toEqual({ network: 2, visitor: 2 })
  db.close()
})

it('跨小时首个事件是休眠唤醒后的断线时，保留断开前的实际人数', () => {
  vi.useFakeTimers()
  const { room, db, a, b, ctx } = chat()
  const h = 3600000
  room.sampleHour(h, 7)
  room.sampleHour(h + 1, 2)
  vi.setSystemTime(3 * h)
  const wake = new PresenceRoom(ctx, room.env)
  a.serializeAttachment({ stats: true })
  ctx.getWebSockets = () => [b]
  wake.webSocketClose(a)
  vi.advanceTimersByTime(151)
  expect(wake.statsHistory(3 * h).hours.map(row => row.peak)).toEqual([7, 2, 2])
  db.close()
})

it('弹幕额度写入失败时不提前扣减，过期清理后恢复空窗口', async () => {
  vi.useFakeTimers()
  const { room, db, ctx } = chat()
  const take = () => room.budgets.take('danmaku', { ipKey: 'net', actor: 'actor' }, Date.now())
  expect(take()).toEqual({ network: 1, visitor: 1 })
  const fail = vi.spyOn(ctx.storage, 'transactionSync').mockImplementationOnce(() => { throw new Error('storage') })
  expect(take).toThrow('storage')
  fail.mockRestore()
  expect(take()).toEqual({ network: 2, visitor: 2 })
  vi.advanceTimersByTime(30001)
  ctx.storage.setAlarm = vi.fn()
  await room.alarm()
  expect(db.prepare('SELECT count(*) n FROM danmaku_budget').get().n).toBe(0)
  expect(take()).toEqual({ network: 1, visitor: 1 })
  db.close()
})
