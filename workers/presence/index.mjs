import { publicQuery } from './danmaku.ts'
import { bubbleProfile, publicProfile } from './profile.ts'
import { adminPage, Budgets, verifyChallenge, widgetKey } from './guard.mjs'

// 在线人数保持按站点隔离，聊天是不同的对象，旧版 /ws 始终只接收人数。
const pageSize = 30
const hourMs = 3600000
const historyHours = 7 * 24
const recordPageSize = 50
const historyPaths = new Set(['/stats/history', '/stats/visitors', '/stats/queries/game', '/stats/queries/patch'])
const sites = new Map([
  ['https://www.searchgal.top', 'www'],
  ['https://searchgal.top', 'www'],
  ['https://dev.searchgal.top', 'dev'],
  ['https://sg.saop.cc', 'sg'],
])

export default {
  fetch(request, env) {
    const url = new URL(request.url)
    const control = url.pathname === '/control' || url.pathname === '/control-dev'
    if (!control && !historyPaths.has(url.pathname) && !['/ws', '/stats', '/chat', '/danmaku'].includes(url.pathname)) { return adminPage(request, env) }
    if (url.search && (!historyPaths.has(url.pathname) || !/^\?before=[1-9]\d{0,15}$/.test(url.search) ||
      !Number.isSafeInteger(Number(url.searchParams.get('before'))))) { return new Response(null, { status: 404 }) }
    if (control) {
      if (request.headers.get('Origin') !== url.origin) { return new Response(null, { status: 403 }) }
      if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response(null, { status: 426 })
      }
      return openRoom(request, env, url.pathname === '/control-dev' ? 'chat:dev' : 'chat:public')
    }
    const site = sites.get(request.headers.get('Origin'))
    if (!site) { return new Response(null, { status: 403 }) }
    if (historyPaths.has(url.pathname)) {
      if (request.method !== 'GET' || request.headers.has('Upgrade')) { return new Response(null, { status: 405 }) }
      const room = url.pathname.startsWith('/stats/queries/') ? (site === 'dev' ? 'chat:dev' : 'chat:public') : site
      return openRoom(request, env, room)
    }
    if (request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response(null, { status: 426 })
    }
    if (url.pathname === '/chat' || url.pathname === '/danmaku') { return openRoom(request, env, site === 'dev' ? 'chat:dev' : 'chat:public') }
    if (url.pathname === '/stats' || (env.CHAT_IP_KEY?.length >= 32 && clientAddress(request.headers))) {
      return openRoom(request, env, site)
    }
    return env.ROOMS.get(env.ROOMS.idFromName(site)).fetch(new Request(request.url, { headers: { Upgrade: 'websocket' } }))
  },
}

// 仅信任边缘握手的地址。IPv6 规范化后按单地址处理，IPv4 映射地址与 IPv4 归一。
function clientAddress(headers) {
  const value = headers.get('CF-Connecting-IP')
  if (!value || headers.has('CF-Worker')) { return null }
  const parts = value.split('.')
  const ipv4 = parts.length === 4 && parts.every(part => /^(0|[1-9]\d{0,2})$/.test(part) && Number(part) < 256)
  if (ipv4 && Number(parts[0]) < 240) { return value }
  // 仅在 Pseudo IPv4 覆写产生的 Class E 地址下读取原始 IPv6。
  const v6 = ipv4 ? headers.get('CF-Connecting-IPv6') : value
  if (!v6 || !/^[0-9a-f:.]+$/i.test(v6)) { return null }
  let ip
  try { ip = new URL('http://[' + v6 + ']/').hostname.slice(1, -1) } catch { return null }
  if (ip === '2a06:98c0:3600::103') { return null }
  const mapped = /^::ffff:([0-9a-f]+):([0-9a-f]+)$/.exec(ip)
  if (!mapped) { return ip }
  const hi = Number.parseInt(mapped[1], 16)
  const lo = Number.parseInt(mapped[2], 16)
  return [hi >>> 8, hi & 255, lo >>> 8, lo & 255].join('.')
}

async function openRoom(request, env, room) {
  const address = clientAddress(request.headers)
  if (!address) { return new Response(null, { status: 403 }) }
  const secret = env.CHAT_IP_KEY
  if (typeof secret !== 'string' || secret.length < 32) { return new Response(null, { status: 503 }) }
  const encoder = new TextEncoder()
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(room + '\0' + address))
  const ipKey = Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, '0')).join('')
  // 重新构造内部握手，防止访客指定其他人的标识。原始地址不写入连接附件或数据库。
  const origin = request.headers.get('Origin')
  const path = new URL(request.url).pathname
  const headers = { Origin: origin, 'X-Chat-IP-Key': ipKey }
  if (!historyPaths.has(path)) { headers.Upgrade = 'websocket' }
  if (path === '/danmaku' || path === '/stats') {
    const location = origin.startsWith('https:') ? request.cf : undefined
    const profile = bubbleProfile(location, request.headers.get('User-Agent') || '')
    headers['X-Bubble-Profile'] = encodeURIComponent(JSON.stringify(profile))
  }
  return env.ROOMS.get(env.ROOMS.idFromName(room)).fetch(new Request(request.url, { headers }))
}

async function actorDigest(key) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key))
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('')
}

function clean(value, limit) {
  if (typeof value !== 'string' || value.length > limit) { return '' }
  const text = value.replace(/\s+/gu, ' ').trim()
  if (/[\p{Cc}\p{Cs}\u200b\u202a-\u202e\u2066-\u2069]/u.test(text) || !/[\p{L}\p{N}\p{P}\p{S}]/u.test(text)) { return '' }
  return text
}

function send(socket, data) {
  try { socket.send(data) } catch { /* 连接可能刚刚断开。 */ }
}

function equalSecret(secret, supplied) {
  const encoder = new TextEncoder()
  const expected = encoder.encode(secret)
  const actual = encoder.encode(supplied)
  return actual.length === expected.length && crypto.subtle.timingSafeEqual(actual, expected)
}

export class PresenceRoom {
  constructor(ctx, env) {
    this.env = env
    this.ctx = ctx
    this.recent = []
    this.budgets = new Budgets(ctx.storage)
    this.presence = new Map()
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'))
  }

  fetch(request) {
    const path = new URL(request.url).pathname
    const control = path === '/control' || path === '/control-dev'
    const chat = path === '/chat' || control
    const ipKey = request.headers.get('X-Chat-IP-Key')
    const now = Date.now()
    const limited = () => new Response(null, { status: 429, headers: { 'Retry-After': '30' } })
    if (historyPaths.has(path)) {
      const origin = request.headers.get('Origin')
      if (!sites.has(origin) || !ipKey) { return new Response(null, { status: 403 }) }
      const headers = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Cache-Control': 'no-store' }
      if (!this.takePresence('history:' + ipKey, 15, now) || !this.takePresence('history:room', 150, now)) {
        return new Response(null, { status: 429, headers })
      }
      try {
        const before = Number(new URL(request.url).searchParams.get('before')) || undefined
        if (path.startsWith('/stats/queries/')) {
          const mode = path === '/stats/queries/game' ? 'game' : 'patch'
          return Response.json(this.queries(sites.get(origin), mode, before), { headers })
        }
        if (path === '/stats/visitors') { return Response.json(this.visitors(before), { headers }) }
        return Response.json(this.statsHistory(before ? Math.min(now, before - 1) : now), { headers })
      }
      catch { return new Response(null, { status: 503, headers }) }
    }
    // 弹幕和聊天共用禁言表，但分开限制连接数，不向弹幕订阅者推送任何聊天内容。
    const feed = path === '/danmaku'
    const feeds = feed || chat ? this.ctx.getWebSockets('danmaku').length : 0
    const tag = feed ? 'feed:' : control ? 'admin:' : 'visitor:'
    const connections = feed ? feeds : this.ctx.getWebSockets().length - feeds
    if (connections >= (control ? 512 : 500) ||
        (ipKey && this.ctx.getWebSockets(tag + ipKey).length >= (control ? 4 : 12))) { return limited() }
    if (feed) {
      if (!ipKey || !/^[0-9a-f]{64}$/.test(ipKey)) { return new Response(null, { status: 403 }) }
      const profile = JSON.parse(decodeURIComponent(request.headers.get('X-Bubble-Profile')))
      const [client, server] = Object.values(new WebSocketPair())
      this.ctx.acceptWebSocket(server, ['danmaku', tag + ipKey])
      server.serializeAttachment({ feed: true, profile, ipKey, site: sites.get(request.headers.get('Origin')) })
      server.send('ready')
      return new Response(null, { status: 101, webSocket: client })
    }
    let history, joins
    if (chat) {
      if (!ipKey || !/^[0-9a-f]{64}$/.test(ipKey)) { return new Response(null, { status: 403 }) }
      try {
        this.init()
        joins = this.budgets.take('open', { ipKey }, now)
        if (!joins) { return limited() }
        history = this.page()
      } catch { return new Response(null, { status: 503 }) }
    } else {
      // 同一个站点的新旧客户端共用人数，只有 /stats 可以累计搜索。
      if (path === '/stats' && !ipKey) { return new Response(null, { status: 403 }) }
      if ((ipKey && !this.takePresence(ipKey, 24, now)) || !this.takePresence('room', 200, now)) { return limited() }
      this.rememberOnline()
    }
    const [client, server] = Object.values(new WebSocketPair())
    this.ctx.acceptWebSocket(server, ipKey ? [tag + ipKey] : [])
    if (path === '/stats') {
      const profile = JSON.parse(decodeURIComponent(request.headers.get('X-Bubble-Profile')))
      server.serializeAttachment({ stats: true, ipKey, profile })
    }
    if (chat) {
      const sender = crypto.randomUUID()
      const origin = request.headers.get('Origin')
      const dev = control ? path === '/control-dev' : sites.get(origin) === 'dev'
      const hostname = new URL(origin).hostname
      server.serializeAttachment({ sender, dev, control, hostname, ipKey, next: 0,
        before: history.before, nextPage: 0, suspicious: joins.network > 8 })
      setTimeout(() => {
        if (server.readyState === WebSocket.OPEN && !server.deserializeAttachment()?.actor) {
          server.close(1008, 'Identity timeout')
        }
      }, 10000)
      server.send(JSON.stringify({ type: 'hello', sender, dev, ...history }))
    }
    this.queueCount(chat)
    return new Response(null, { status: 101, webSocket: client })
  }

  // 聊天记录不设过期时间，翻页只按主键查询。
  init() {
    const sql = this.ctx.storage.sql
    if (!this.initialized) {
      sql.exec('CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY, sender TEXT NOT NULL, name TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL)')
      sql.exec('CREATE TABLE IF NOT EXISTS authors (sender TEXT PRIMARY KEY, actor TEXT NOT NULL, ip_key TEXT)')
      if (!sql.exec('PRAGMA table_info(authors)').toArray().some(column => column.name === 'ip_key')) {
        sql.exec('ALTER TABLE authors ADD COLUMN ip_key TEXT')
      }
      sql.exec('CREATE TABLE IF NOT EXISTS reports (message INTEGER NOT NULL, reporter TEXT NOT NULL, reason TEXT NOT NULL, at INTEGER NOT NULL, resolved INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(message,reporter))')
      sql.exec('CREATE INDEX IF NOT EXISTS pending_reports ON reports(resolved,message)')
      sql.exec('CREATE TABLE IF NOT EXISTS mutes (actor TEXT PRIMARY KEY, message INTEGER UNIQUE NOT NULL, sender TEXT NOT NULL, name TEXT NOT NULL, until INTEGER NOT NULL)')
      sql.exec('CREATE TABLE IF NOT EXISTS ip_mutes (ip_key TEXT PRIMARY KEY, message INTEGER UNIQUE NOT NULL, sender TEXT NOT NULL, name TEXT NOT NULL, until INTEGER NOT NULL)')
      sql.exec('CREATE INDEX IF NOT EXISTS message_authors ON messages(sender)')
      sql.exec('CREATE TABLE IF NOT EXISTS audit (at INTEGER NOT NULL, operator TEXT NOT NULL, action TEXT NOT NULL, target INTEGER, result TEXT NOT NULL)')
      sql.exec('CREATE INDEX IF NOT EXISTS audit_at ON audit(at)')
      if (!sql.exec('PRAGMA table_info(reports)').toArray().some(column => column.name === 'closed')) {
        sql.exec('ALTER TABLE reports ADD COLUMN closed INTEGER')
        sql.exec('UPDATE reports SET closed=at WHERE resolved=1')
        sql.exec("DELETE FROM authors WHERE NOT EXISTS (SELECT 1 FROM messages WHERE messages.sender=authors.sender)")
      }
      for (const table of ['mutes', 'ip_mutes']) { sql.exec('CREATE INDEX IF NOT EXISTS ' + table + '_expiry ON ' + table + '(until)') }
      sql.exec('CREATE INDEX IF NOT EXISTS report_closed ON reports(closed)')
      sql.exec('CREATE TABLE IF NOT EXISTS public_queries (id INTEGER PRIMARY KEY, site TEXT NOT NULL, mode TEXT NOT NULL, query TEXT NOT NULL, at INTEGER NOT NULL, profile TEXT)')
      if (!sql.exec('PRAGMA table_info(public_queries)').toArray().some(column => column.name === 'profile')) {
        sql.exec('ALTER TABLE public_queries ADD COLUMN profile TEXT')
      }
      sql.exec('CREATE INDEX IF NOT EXISTS public_queries_by_site ON public_queries(site,mode,id)')
      this.budgets.init()
      this.initialized = true
      if (this.ctx.storage.getAlarm) {
        this.ctx.waitUntil(this.ctx.storage.getAlarm().then(next => next ?? this.scheduleCleanup()))
      }
    }
  }

  scheduleCleanup() {
    return this.ctx.storage.setAlarm(Date.now() + 3600000)
  }

  async alarm() {
    await this.scheduleCleanup()
    const now = Date.now()
    const sql = this.ctx.storage.sql
    this.budgets.init()
    sql.exec('DELETE FROM budgets WHERE expires <= ?', now)
    sql.exec('DELETE FROM danmaku_budget WHERE expires <= ?', now)
    sql.exec('DELETE FROM mutes WHERE until <= ?', now)
    sql.exec('DELETE FROM ip_mutes WHERE until <= ?', now)
    sql.exec('DELETE FROM reports WHERE closed <= ?', now - 7 * 86400000)
    sql.exec('DELETE FROM audit WHERE at <= ?', now - 30 * 86400000)
  }

  page(before = Number.MAX_SAFE_INTEGER, newer = false) {
    this.init()
    const sql = this.ctx.storage.sql
    const rows = sql.exec(newer
      ? "SELECT id,sender,name,text,at FROM messages WHERE id > ? AND text<>'' ORDER BY id ASC LIMIT ?"
      : "SELECT id,sender,name,text,at FROM messages WHERE id < ? AND text<>'' ORDER BY id DESC LIMIT ?", before, pageSize + 1).toArray()
    if (newer) { return { messages: rows.slice(0, pageSize), after: rows.length > pageSize } }
    const more = rows.length > pageSize
    const messages = rows.slice(0, pageSize).reverse()
    return { messages, before: more ? messages[0].id : null }
  }

  // 休眠唤醒后直接读取运行时维护的连接，无需保存访客信息。
  sockets(leaving) {
    return this.ctx.getWebSockets().filter(ws => ws !== leaving && ws.readyState === WebSocket.OPEN && !ws.deserializeAttachment?.()?.feed)
  }

  queueCount(chat) {
    if (this.countTimer) { return }
    this.countTimer = setTimeout(() => {
      this.countTimer = undefined
      this.broadcastCount(chat)
    }, 150)
  }

  // 先检查地址，再扣房间额度，避免单一来源的超限请求影响其他访客。
  takePresence(key, limit, now) {
    const bucket = this.presence.get(key)
    if (bucket && bucket.until > now) {
      if (bucket.n >= limit) { return false }
      bucket.n++
    } else {
      if (this.presence.size > 1024) {
        for (const [id, entry] of this.presence) { if (entry.until <= now) { this.presence.delete(id) } }
        if (this.presence.size > 1024) { return false }
      }
      this.presence.set(key, { n: 1, until: now + 10000 })
    }
    return true
  }

  // 每站按整点聚合。不为无人访问的小时启动定时器，读取时按最后一次人数补齐。
  historyStore() {
    const sql = this.ctx.storage.sql
    if (!this.historyReady) {
      sql.exec('CREATE TABLE IF NOT EXISTS stats_hours (hour INTEGER PRIMARY KEY, peak INTEGER NOT NULL, last_online INTEGER NOT NULL, game INTEGER NOT NULL, patch INTEGER NOT NULL)')
      sql.exec('CREATE TABLE IF NOT EXISTS visitor_history (id INTEGER PRIMARY KEY, visitor TEXT NOT NULL, departed INTEGER NOT NULL)')
      this.historyReady = true
    }
    return sql
  }

  // 休眠后第一次连接变动前，运行时的连接数就是上一次采样后的在线数。
  rememberOnline(leaving) {
    if (!this.sample && this.initialOnline === undefined) {
      this.initialOnline = this.sockets(leaving).length + (leaving ? 1 : 0)
    }
  }

  restoreSample(sql) {
    if (this.sample) { return }
    const row = sql.exec('SELECT hour,peak,last_online FROM stats_hours ORDER BY hour DESC LIMIT 1').toArray()[0]
    if (row) {
      this.sample = { hour: row.hour, peak: row.peak, online: this.initialOnline ?? row.last_online, saved: row.last_online }
    }
    this.initialOnline = undefined
  }

  sampleHour(now, online, mode) {
    const hour = Math.floor(now / hourMs)
    const sql = this.historyStore()
    this.restoreSample(sql)
    const prev = this.sample
    const same = prev?.hour === hour
    // 峰值立即落库。峰值以内的波动只广播，跨小时再补齐上一小时的结尾人数。
    if (same && !mode && online <= prev.peak && (online > 0 || prev.saved === 0)) {
      prev.online = online
      return
    }
    if (prev && !same && prev.saved !== prev.online) {
      sql.exec('UPDATE stats_hours SET last_online=? WHERE hour=?', prev.online, prev.hour)
    }
    const peak = Math.max(online, same ? prev.peak : prev?.online ?? 0)
    sql.exec(
      'INSERT INTO stats_hours(hour,peak,last_online,game,patch) VALUES(?,?,?,?,?) ON CONFLICT(hour) DO UPDATE SET peak=max(peak,excluded.peak),last_online=excluded.last_online,game=game+excluded.game,patch=patch+excluded.patch',
      hour, peak, online, mode === 'game' ? 1 : 0, mode === 'patch' ? 1 : 0,
    )
    this.sample = { hour, online, peak, saved: online }
  }

  statsHistory(now) {
    const hour = Math.floor(now / hourMs)
    const sql = this.historyStore()
    const first = sql.exec('SELECT hour FROM stats_hours ORDER BY hour LIMIT 1').toArray()[0]
    const earlier = sql.exec('SELECT hour,last_online FROM stats_hours WHERE hour <= ? ORDER BY hour DESC LIMIT 1', hour - historyHours).toArray()[0]
    const rows = sql.exec(
      'SELECT hour,peak,last_online,game,patch FROM stats_hours WHERE hour > ? AND hour <= ? ORDER BY hour',
      hour - historyHours, hour,
    ).toArray()
    const hours = []
    let index = 0
    // 仍在延续的空白小时用实际连接数填充，不把已结束时段的峰值带入。
    if (first && !this.sample) {
      this.rememberOnline()
      this.restoreSample(sql)
    }
    const carried = row => row && row.hour === this.sample?.hour ? this.sample.online : row?.last_online ?? 0
    let online = carried(earlier)
    const start = earlier ? hour - historyHours + 1 : rows[0]?.hour ?? hour + 1
    // 只从首次实际采样开始，不把旧版的累计值算作第一个小时的搜索。
    for (let h = start; h <= hour; h++) {
      const row = rows[index]
      if (row?.hour === h) {
        online = carried(row)
        hours.push({ peak: row.peak, game: row.game, patch: row.patch })
        index++
      } else {
        hours.push({ peak: online, game: 0, patch: 0 })
      }
    }
    return { now, since: first ? first.hour * hourMs : null, hours }
  }

  queries(site, mode, before = Number.MAX_SAFE_INTEGER) {
    this.init()
    const rows = this.ctx.storage.sql.exec(
      'SELECT id,query,at,profile FROM public_queries WHERE site=? AND mode=? AND id<? ORDER BY id DESC LIMIT ?',
      site, mode, before, recordPageSize + 1,
    ).toArray()
    const next = rows.length > recordPageSize ? rows[recordPageSize - 1].id : null
    const entries = rows.slice(0, recordPageSize).map(({ query, at, profile }) =>
      profile ? { query, at, profile: JSON.parse(profile) } : { query, at })
    return { entries, next }
  }

  saveQuery(site, mode, query, now, profile) {
    if (!site || (mode !== 'game' && mode !== 'patch')) { return }
    const sql = this.ctx.storage.sql
    sql.exec('INSERT INTO public_queries(site,mode,query,at,profile) VALUES(?,?,?,?,?)',
      site, mode, query, now, profile ? JSON.stringify(profile) : null)
  }

  visitors(before = Number.MAX_SAFE_INTEGER) {
    // 在线名单由活动连接恢复，仅在离开后保存临时编号、公开资料和进出时间。
    const active = before !== Number.MAX_SAFE_INTEGER ? [] : this.sockets().flatMap(ws => ws.deserializeAttachment?.()?.visitor ?? [])
    active.sort((a, b) => b.joined - a.joined)
    const rows = this.historyStore().exec(
      'SELECT id,visitor,departed FROM visitor_history WHERE id<? ORDER BY id DESC LIMIT ?', before, recordPageSize + 1,
    ).toArray()
    const next = rows.length > recordPageSize ? rows[recordPageSize - 1].id : null
    const recent = rows.slice(0, recordPageSize).map(row => ({ ...JSON.parse(row.visitor), departed: row.departed }))
    return { active, recent, next }
  }

  visitEvent(visitor, event) {
    this.events ??= []
    // 同一批进出场随计数合并广播，不截断先到的弹幕。
    this.events.push({ ...visitor.profile, event })
    this.queueCount(false)
  }

  visit(ws, session, data) {
    if (!session.profile || !session.ipKey) { return }
    if (data === 'quiet') {
      ws.serializeAttachment({ ...session, visitor: undefined, resume: undefined })
      return
    }
    const match = /^visit:([a-f0-9-]{36}):(\d{0,2})(?::([A-Za-z0-9 +_-]{0,36}))?$/.exec(data)
    if (!match) { return }
    const now = Date.now()
    const resume = session.ipKey + ':' + match[1]
    const profile = publicProfile(session.profile, Number(match[2]), match[3] === '' ? true : match[3])
    if (session.visitor) {
      if (resume !== session.resume) { return }
      // 关闭公开立即生效。原链接仅更新资料，不再发送一次进场通知。
      if (profile.model && !this.takePresence('model:' + session.ipKey, 12, now)) { return }
      ws.serializeAttachment({ ...session, visitor: { ...session.visitor, profile } })
      return
    }
    if (!this.takePresence('visit:' + session.ipKey, 12, now)) { return }
    // 短暂重连复用本次访问。恢复凭据只存在于连接和这几秒的内存中。
    const previous = this.departures?.get(resume)
    if (previous) {
      clearTimeout(previous.timer)
      this.departures.delete(resume)
    }
    const visitor = previous ? { ...previous.visitor, profile } : {
      id: crypto.randomUUID().slice(0, 8), joined: now, profile,
    }
    ws.serializeAttachment({ ...session, visitor, resume })
    if (!previous) { this.visitEvent(visitor, 'join') }
  }

  depart(session) {
    const { visitor, resume } = session
    if (!visitor || !resume) { return }
    this.departures ??= new Map()
    if (this.departures.has(resume)) { return }
    const departed = Date.now()
    const timer = setTimeout(() => {
      this.departures.delete(resume)
      this.visitEvent(visitor, 'leave')
      try {
        const sql = this.historyStore()
        sql.exec('INSERT INTO visitor_history(visitor,departed) VALUES(?,?)', JSON.stringify(visitor), departed)
      } catch { /* 记录失败不阻塞实时人数。 */ }
    }, 4000)
    this.departures.set(resume, { visitor, timer })
  }

  // search_totals 保存某小时开始时的基数。旧表没有 hour，升级当天的计数已包含在旧累计中。
  searchTotals() {
    if (!this.totals) {
      const sql = this.historyStore()
      sql.exec('CREATE TABLE IF NOT EXISTS search_totals (id INTEGER PRIMARY KEY, game INTEGER NOT NULL, patch INTEGER NOT NULL, hour INTEGER)')
      if (!sql.exec('PRAGMA table_info(search_totals)').toArray().some(column => column.name === 'hour')) {
        sql.exec('ALTER TABLE search_totals ADD COLUMN hour INTEGER')
      }
      const row = sql.exec(`
        SELECT t.hour, t.game + coalesce(h.game, 0) AS game, t.patch + coalesce(h.patch, 0) AS patch
        FROM search_totals t LEFT JOIN stats_hours h ON h.hour = t.hour WHERE t.id = 1
      `).toArray()[0]
      this.baseHour = row?.hour
      this.totals = { game: row?.game ?? 0, patch: row?.patch ?? 0 }
    }
    return this.totals
  }

  recordSearch(ws, session, mode) {
    if (!session.ipKey || (mode !== 'game' && mode !== 'patch')) {
      ws.close(1008, 'Invalid search mode')
      return
    }
    const now = Date.now()
    // 只接受模式，单次固定加一。同一地址换连接仍共用限额。
    if (!this.takePresence('search:' + session.ipKey, 20, now) || !this.takePresence('search:room', 250, now)) { return }
    try {
      const totals = this.searchTotals()
      const hour = Math.floor(now / hourMs)
      this.rememberOnline()
      const online = this.sample?.online ?? this.initialOnline
      this.ctx.storage.transactionSync(() => {
        if (this.baseHour !== hour) {
          const sql = this.ctx.storage.sql
          const current = sql.exec('SELECT game,patch FROM stats_hours WHERE hour=?', hour).toArray()[0]
          sql.exec('INSERT INTO search_totals(id,game,patch,hour) VALUES(1,?,?,?) ON CONFLICT(id) DO UPDATE SET game=excluded.game,patch=excluded.patch,hour=excluded.hour',
            totals.game - (current?.game ?? 0), totals.patch - (current?.patch ?? 0), hour)
        }
        this.sampleHour(now, online, mode)
      })
      this.baseHour = hour
      totals[mode]++
    } catch { this.totals = undefined; this.sample = undefined }
    this.queueCount(false)
  }

  broadcastCount(chat, leaving) {
    const sockets = this.sockets(leaving)
    if (!chat) {
      try { this.sampleHour(Date.now(), sockets.length) } catch { /* 存储异常不阻断在线人数广播。 */ }
    }
    const count = chat ? JSON.stringify({ type: 'count', count: sockets.length }) : String(sockets.length)
    const events = this.events?.splice(0)
    let snapshot, extended
    for (const socket of sockets) {
      const session = socket.deserializeAttachment?.()
      if (chat || !session?.stats) { send(socket, count); continue }
      if (!snapshot) {
        let totals
        try { totals = this.searchTotals() } catch { totals = { game: null, patch: null } }
        const stats = { online: sockets.length, ...totals }
        snapshot = JSON.stringify(stats)
        extended = JSON.stringify({ ...stats, visits: true, models: true, events: events?.length ? events : undefined })
      }
      send(socket, session.profile ? extended : snapshot)
    }
  }

  webSocketClose(ws) {
    const session = ws.deserializeAttachment()
    if (!session || session.stats) { this.rememberOnline(ws) }
    ws.close()
    if (session?.stats) { this.depart(session) }
    if (!session?.feed) { this.queueCount(Boolean(session && !session.stats)) }
  }

  webSocketError(ws) {
    const session = ws.deserializeAttachment()
    if (!session || session.stats) { this.rememberOnline(ws) }
    if (session?.stats) { this.depart(session) }
    if (!session?.feed) { this.queueCount(Boolean(session && !session.stats)) }
  }

  // 只把摘要用于管理操作。每次连接仍向大厅显示新的临时编号。
  async identify(ws, session, key) {
    if (session.actor || session.identifying || typeof key !== 'string' || !/^[0-9a-f-]{36}$/.test(key)) {
      ws.close(1008, 'Invalid identity')
      return
    }
    ws.serializeAttachment({ ...session, identifying: true })
    try {
      const actor = await actorDigest(key)
      const restriction = this.restriction(actor, session.ipKey)
      ws.serializeAttachment({ ...ws.deserializeAttachment(), actor, identifying: false })
      send(ws, JSON.stringify({ type: 'identified', ...restriction }))
    } catch { ws.close(1011, 'Unavailable') }
  }

  // 两种禁言独立计时，解除其中一项时仍执行另一项。
  restriction(actor, ipKey) {
    const now = Date.now()
    const row = this.ctx.storage.sql.exec(
      "SELECT until,'guest' AS scope FROM mutes WHERE actor=? AND until>? UNION ALL SELECT until,'ip' AS scope FROM ip_mutes WHERE ip_key=? AND until>? ORDER BY until DESC,scope DESC LIMIT 1",
      actor, now, ipKey, now,
    ).toArray()[0]
    return row ?? { until: 0 }
  }

  notifyRestriction(target, byIp) {
    const cache = new Map()
    for (const socket of this.sockets()) {
      const member = socket.deserializeAttachment()
      if (!member?.actor || !member.ipKey) { continue }
      if (byIp ? member.ipKey !== target.ip_key : member.actor !== target.actor) { continue }
      const key = byIp ? member.actor : member.ipKey
      if (!cache.has(key)) {
        cache.set(key, JSON.stringify({ type: 'restriction', ...this.restriction(member.actor, member.ipKey) }))
      }
      send(socket, cache.get(key))
    }
  }

  challenge(ws, session, budget, action, now) {
    if (session.verifiedUntil > now) { return false }
    const restricted = session.suspicious || session.challenge ||
      budget.visitor > (action === 'say' ? 5 : 3) || budget.network > (action === 'say' ? 12 : 6)
    if (!restricted) { return false }
    const sitekey = widgetKey(this.env, session)
    const challenge = session.challenge || crypto.randomUUID()
    ws.serializeAttachment({ ...session, challenge })
    send(ws, JSON.stringify({ type: 'challenge', sitekey, challenge, action }))
    return true
  }

  async verify(ws, session, token, now) {
    if (!session.challenge || session.checking || !this.budgets.take('verify', session, now)) {
      return send(ws, '{"type":"verified","ok":false}')
    }
    ws.serializeAttachment({ ...session, checking: true })
    const ok = await verifyChallenge(this.env, session, token)
    const current = ws.deserializeAttachment()
    if (ws.readyState !== WebSocket.OPEN || current.challenge !== session.challenge) { return }
    ws.serializeAttachment({ ...current, checking: false, challenge: ok ? undefined : current.challenge,
      verifiedUntil: ok ? Date.now() + 300000 : 0, suspicious: !ok })
    send(ws, JSON.stringify({ type: 'verified', ok }))
  }

  credentials(dev) {
    try {
      const entries = Object.entries(JSON.parse((dev ? this.env.CHAT_DEV_ADMINS : this.env.CHAT_ADMINS) || '{}'))
      if (entries.length > 20 || new Set(entries.map(([, value]) => value)).size !== entries.length) { return [] }
      return entries.filter(([name, value]) => /^[a-zA-Z0-9_-]{1,32}$/.test(name) && typeof value === 'string' && value.length >= 32 && value.length <= 256)
    } catch { return [] }
  }

  isAdmin(session, now) {
    return session?.control === true && session.adminUntil > now && session.grant &&
      session.epoch === (this.env.CHAT_ADMIN_EPOCH || '') &&
      this.credentials(session.dev).some(([name]) => name === session.operator)
  }

  // 不接受客户端提供的身份、权限或结束时间。所有操作都以当前房间中的消息为准。
  moderate(ws, session, input, now) {
    const { action, id } = input
    const sql = this.ctx.storage.sql
    const attach = patch => ws.serializeAttachment({ ...session, ...patch })
    let operator = session.operator
    const reply = error => {
      if (session.control && ['login', 'logout', 'revoke', 'remove', 'mute', 'muteIp', 'unmute', 'unmuteIp', 'dismiss'].includes(action)) {
        sql.exec('INSERT INTO audit(at,operator,action,target,result) VALUES(?,?,?,?,?)',
          now, operator || '-', action, Number.isSafeInteger(id) ? id : null, error || 'ok')
      }
      send(ws, JSON.stringify({ type: 'result', action, error }))
    }
    if (action !== 'report' && !session.control) { return reply('denied') }
    if (action === 'login') {
      if (session.nextLogin > now || !this.budgets.take('login', session, now)) {
        return send(ws, JSON.stringify({ type: 'result', action, error: 'slow' }))
      }
      const entry = this.credentials(session.dev).find(([, value]) =>
        typeof input.key === 'string' && equalSecret(value, input.key))
      if (!entry) {
        attach({ nextLogin: now + 3000 })
        return reply('denied')
      }
      operator = entry[0]
      const adminUntil = now + 3600000
      attach({ adminUntil, offset: 0, operator, grant: crypto.randomUUID(), epoch: this.env.CHAT_ADMIN_EPOCH || '' })
      this.review(ws, 0, adminUntil)
      return reply()
    }
    if (action !== 'report' && !this.isAdmin(session, now)) {
      return send(ws, JSON.stringify({ type: 'result', action, error: 'denied' }))
    }
    if (action === 'logout') {
      attach({ adminUntil: 0, offset: 0, grant: undefined, operator: undefined })
      return reply()
    }
    if (action !== 'report' && !this.budgets.take('manage', session, now)) {
      return send(ws, JSON.stringify({ type: 'result', action, error: 'slow' }))
    }
    if (action === 'revoke') {
      const other = this.sockets().find(socket => socket !== ws && socket.deserializeAttachment()?.grant === input.grant)
      if (!other || !input.grant) { return reply('gone') }
      const item = other.deserializeAttachment()
      other.serializeAttachment({ ...item, adminUntil: 0, grant: undefined, operator: undefined })
      send(other, '{"type":"result","action":"logout","error":"denied"}')
      reply()
      this.refreshAdmins(now)
      return
    }
    if (action === 'list') {
      const offset = input.offset
      if (!Number.isSafeInteger(offset) || offset < 0 || offset > 100000 || offset % pageSize !== 0) { return reply('invalid') }
      if (session.nextList > now) { return reply('slow') }
      this.review(ws, offset, session.adminUntil)
      attach({ offset, nextList: now + 500 })
      return reply()
    }
    if (!Number.isSafeInteger(id) || id <= 0) { return reply('invalid') }
    if (action === 'report') {
      if (session.nextReport > now) { return reply('slow') }

      if (!['spam', 'abuse', 'privacy', 'other'].includes(input.reason)) { return reply('invalid') }
      const budget = this.budgets.take('report', session, now)
      if (!budget) { return reply('slow') }
      if (this.restriction(session.actor, session.ipKey).until) { return reply('muted') }
      if (this.challenge(ws, session, budget, action, now)) { return }
      attach({ nextReport: now + 3000 })
    }
    const byIp = action === 'muteIp' || action === 'unmuteIp'
    const target = action === 'unmuteIp'
      ? sql.exec('SELECT ip_key FROM ip_mutes WHERE message=? AND until>?', id, now).toArray()[0]
      : action === 'unmute'
        ? sql.exec('SELECT actor FROM mutes WHERE message=? AND until>?', id, now).toArray()[0]
        : sql.exec("SELECT m.sender, m.name, a.actor, a.ip_key FROM messages m LEFT JOIN authors a ON m.sender=a.sender WHERE m.id=? AND m.text<>''", id).toArray()[0]
    if (!target) { return reply('gone') }
    switch (action) {
      case 'report': {
        if (target.actor === session.actor) { return reply('self') }
        const inserted = sql.exec('INSERT OR IGNORE INTO reports (message, reporter, reason, at) VALUES (?, ?, ?, ?) RETURNING message',
          id, session.actor, input.reason, now).toArray()
        if (!inserted.length) { return reply('duplicate') }
        break
      }
      case 'dismiss':
        sql.exec('UPDATE reports SET resolved=1, closed=? WHERE message=? AND resolved=0', now, id)
        break
      case 'remove':
        this.ctx.storage.transactionSync(() => {
          // 清除正文并保留主键，避免删除最新消息后旧的管理指令误删下一条。
          sql.exec("UPDATE messages SET name='', text='', sender='' WHERE id=?", id)
          sql.exec('DELETE FROM reports WHERE message=?', id)
          sql.exec('DELETE FROM authors WHERE sender=? AND NOT EXISTS (SELECT 1 FROM messages WHERE sender=?)', target.sender, target.sender)
        })
        for (const socket of this.sockets()) { send(socket, JSON.stringify({ type: 'removed', id })) }
        break
      case 'muteIp':
      case 'mute': {
        if (!target.actor) { return reply('legacy') }
        if (target.actor === session.actor) { return reply('self') }
        if (byIp && !target.ip_key) { return reply('noIp') }
        if (![10, 60, 1440, 10080].includes(input.minutes)) { return reply('invalid') }
        const until = now + input.minutes * 60000
        if (byIp) {
          sql.exec('INSERT OR REPLACE INTO ip_mutes (ip_key, message, sender, name, until) VALUES (?, ?, ?, ?, ?)',
            target.ip_key, id, target.sender, target.name, until)
        } else {
          sql.exec('INSERT OR REPLACE INTO mutes (actor, message, sender, name, until) VALUES (?, ?, ?, ?, ?)',
            target.actor, id, target.sender, target.name, until)
        }
        this.notifyRestriction(target, byIp)
        break
      }
      case 'unmuteIp':
      case 'unmute':
        if (byIp) { sql.exec('DELETE FROM ip_mutes WHERE ip_key=?', target.ip_key) }
        else { sql.exec('DELETE FROM mutes WHERE actor=?', target.actor) }
        this.notifyRestriction(target, byIp)
        break
      default: return reply('invalid')
    }
    reply()
    if (action === 'report' && this.refreshed > now - 1000) {
      this.refreshTimer ??= setTimeout(() => {
        this.refreshTimer = undefined
        this.refreshAdmins(Date.now())
      }, 1000)
    } else { this.refreshAdmins(now) }
  }

  refreshAdmins(now) {
    this.refreshed = now
    for (const socket of this.sockets()) {
      const admin = socket.deserializeAttachment()
      if (this.isAdmin(admin, now)) {
        try { this.review(socket, admin.offset, admin.adminUntil) } catch { socket.close(1011, 'Unavailable') }
      }
    }
  }

  review(ws, offset, expires) {
    const sql = this.ctx.storage.sql
    const reports = sql.exec(
      'SELECT m.id,m.sender,m.name,m.text,m.at,count(*) AS total,group_concat(DISTINCT r.reason) AS reasons FROM reports r JOIN messages m ON r.message=m.id WHERE r.resolved=0 GROUP BY m.id ORDER BY min(r.at),m.id LIMIT ? OFFSET ?',
      pageSize + 1, offset,
    ).toArray()
    const now = Date.now()
    const mutes = sql.exec(
      "SELECT message AS id,sender,name,until,'guest' AS scope FROM mutes WHERE until>? UNION ALL SELECT message AS id,sender,name,until,'ip' AS scope FROM ip_mutes WHERE until>? ORDER BY until,id,scope LIMIT ? OFFSET ?",
      now, now, pageSize + 1, offset,
    ).toArray()
    send(ws, JSON.stringify({
      type: 'review', offset, expires,
      sessions: this.sockets().filter(socket => socket !== ws).map(socket => socket.deserializeAttachment())
        .filter(item => this.isAdmin(item, now)).map(({ grant, operator }) => ({ grant, operator })),
      audit: sql.exec('SELECT rowid AS id,at,operator,action,target,result FROM audit ORDER BY at DESC,rowid DESC LIMIT 12').toArray(),
      more: reports.length > pageSize || mutes.length > pageSize,
      reports: reports.slice(0, pageSize), mutes: mutes.slice(0, pageSize),
    }))
  }

  // 单向即时广播。只给已有订阅者发送，限流表仅保存计数和摘要。
  async publishBubble(ws, session, data) {
    const now = Date.now()
    // 每条连接独立冷却。异步计算访客摘要前先记录时间，避免连续请求同时通过。
    if (session.lastSent > now - 4000) { return send(ws, 'limited') }
    if (typeof data !== 'string' || data.length > 512) { return ws.close(1009, 'Invalid frame') }
    let input
    try { input = JSON.parse(data) } catch { return ws.close(1008, 'Invalid frame') }
    const query = publicQuery(input?.query)
    if (!query || typeof input.key !== 'string' || !/^[0-9a-f-]{36}$/.test(input.key)) {
      return send(ws, 'skipped')
    }
    ws.serializeAttachment({ ...session, lastSent: now })
    const actor = await actorDigest(input.key)
    this.init()
    if (!this.budgets.take('danmaku', { actor, ipKey: session.ipKey }, now) ||
        this.restriction(actor, session.ipKey).until) { return send(ws, 'limited') }
    // 仅保存本次通过审核的弹幕公开资料，不关联访客或记录未公开的型号。
    const profile = publicProfile(session.profile, input.platformMajor, input.model)
    try { this.saveQuery(session.site, input.mode, query, now, profile) } catch { /* 历史故障不影响直播。 */ }
    const payload = JSON.stringify({ ...profile, query })
    for (const socket of this.ctx.getWebSockets('danmaku')) {
      if (socket.readyState === WebSocket.OPEN) { send(socket, payload) }
    }
  }

  webSocketMessage(ws, data) {
    const session = ws.deserializeAttachment()
    if (session?.stats) {
      if (data === 'quiet' || (typeof data === 'string' && data.length <= 82 && data.startsWith('visit:'))) {
        return this.visit(ws, session, data)
      }
      return this.recordSearch(ws, session, data)
    }
    if (session?.feed) {
      return this.publishBubble(ws, session, data).catch(() => send(ws, 'skipped'))
    }
    if (!session) {
      ws.close(1008, 'Read only')
      this.broadcastCount(false, ws)
      return
    }
    if (typeof data !== 'string' || (data.length > 2048 && (data.length > 2200 || !data.startsWith('{"type":"verify",')))) {
      ws.close(1009, 'Invalid frame')
      return
    }
    const now = Date.now()
    let input
    try { input = JSON.parse(data) } catch { /* 统一拒绝格式错误的消息。 */ }
    if (!session.ipKey) { ws.close(1012, 'Reconnect'); return }
    if (input?.type === 'identify') { return this.identify(ws, session, input.key) }
    if (!session.actor) { ws.close(1008, 'Identity required'); return }
    if (['older', 'newer', 'latest'].includes(input?.type)) {
      const cursor = input.type === 'older' ? input.cursor ?? session.before : input.cursor
      if ((input.type !== 'latest' && (!Number.isSafeInteger(cursor) || cursor <= 0)) || session.nextPage > now) {
        send(ws, '{"type":"error","code":"slow","action":"older"}')
        return
      }
      try {
        if (!this.budgets.take('history', session, now)) { return send(ws, '{"type":"error","code":"slow","action":"older"}') }
        const history = this.page(input.type === 'latest' ? undefined : cursor, input.type === 'newer')
        ws.serializeAttachment({ ...session, before: history.before, nextPage: now + 500 })
        send(ws, JSON.stringify({ type: 'history', direction: input.type, ...history }))
      } catch {
        send(ws, '{"type":"error","code":"storage","action":"older"}')
      }
      return
    }
    if (input?.type === 'verify') {
      return this.verify(ws, session, input.token, now).catch(() => send(ws, '{"type":"verified","ok":false}'))
    }
    if (input?.type === 'moderate') {
      try { this.moderate(ws, session, input, now) }
      catch { send(ws, JSON.stringify({ type: 'result', action: input.action, error: 'storage' })) }
      return
    }
    this.recent = this.recent.filter(time => time > now - 5000)
    if (session.next > now || this.recent.length >= 20) {
      send(ws, '{"type":"error","code":"slow"}')
      return
    }
    const text = clean(input?.text, 240)
    const name = clean(input?.name, 16)
    if (input?.type !== 'say' || !text || (input.name !== '' && !name)) {
      send(ws, '{"type":"error","code":"invalid"}')
      return
    }
    let row
    try {
      const budget = this.budgets.take('say', session, now)
      if (!budget) { return send(ws, '{"type":"error","code":"slow"}') }
      const restriction = this.restriction(session.actor, session.ipKey)
      if (restriction.until) {
        send(ws, JSON.stringify({ type: 'restriction', ...restriction }))
        send(ws, '{"type":"error","code":"muted"}')
        return
      }
      if (this.challenge(ws, session, budget, 'say', now)) { return }
      const sql = this.ctx.storage.sql
      row = this.ctx.storage.transactionSync(() => {
        sql.exec('INSERT OR IGNORE INTO authors (sender, actor, ip_key) VALUES (?, ?, ?)', session.sender, session.actor, session.ipKey)
        return sql.exec(
          'INSERT INTO messages (sender, name, text, at) VALUES (?, ?, ?, ?) RETURNING id,sender,name,text,at',
          session.sender, name, text, now,
        ).one()
      })
    } catch {
      send(ws, '{"type":"error","code":"storage"}')
      return
    }
    ws.serializeAttachment({ ...session, next: now + 3000 })
    this.recent.push(now)
    const payload = JSON.stringify({ type: 'message', ...row })
    for (const socket of this.sockets()) { send(socket, payload) }
  }
}
