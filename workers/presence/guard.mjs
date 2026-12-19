// 计数以房间为边界。短窗口内的拒绝不再写库，休眠后从 SQLite 恢复。
const limits = {
  // 秒、房间总量、同一地址、同一浏览器。null 表示跳过该项，不读写计数。
  open: [60, 300, 24],
  history: [60, 480, 90, 60],
  say: [30, 100, 24, 10],
  danmaku: [30, null, 12, 5],
  report: [60, 60, 12, 6],
  login: [300, 60, 8],
  verify: [60, 60, 8, 4],
  manage: [60, 240, 120, 90],
}
// 每个计数只包含摘要、次数和到期时间，限制单次序列化开销。
const maxFeedCounters = 128

export class Budgets {
  constructor(storage) {
    this.storage = storage
    this.cache = new Map()
  }

  init() {
    const sql = this.storage.sql
    sql.exec('CREATE TABLE IF NOT EXISTS budgets (k TEXT PRIMARY KEY, n INTEGER NOT NULL, expires INTEGER NOT NULL)')
    sql.exec('CREATE INDEX IF NOT EXISTS budget_expiry ON budgets(expires)')
    sql.exec('CREATE TABLE IF NOT EXISTS danmaku_budget (id INTEGER PRIMARY KEY, counters TEXT NOT NULL, expires INTEGER NOT NULL)')
  }

  take(action, session, now) {
    const [seconds, ...caps] = limits[action]
    const keys = ['room', 'net/' + session.ipKey, 'visitor/' + session.actor]
    const sql = this.storage.sql
    // 短窗口的弹幕额度合并为一行。超出容量时沿用逐键存储，不丢弃仍有效的额度。
    const compact = action === 'danmaku'
    if (compact && !this.feed) {
      const saved = sql.exec('SELECT counters FROM danmaku_budget WHERE id=1 AND expires>?', now).toArray()[0]
      this.feed = new Map(saved ? JSON.parse(saved.counters) : [])
    }
    const rows = []
    const counts = []
    for (const [index, limit] of caps.entries()) {
      if (limit === null) { continue }
      const key = action + '/' + keys[index]
      let row = this.feed?.get(key) ?? this.cache.get(key)
      if (!row) { row = sql.exec('SELECT n,expires FROM budgets WHERE k=?', key).toArray()[0] }
      if (!row || row.expires <= now) { row = { n: 0, expires: now + seconds * 1000 } }
      if (row.n >= limit) { return null }
      counts[index] = row.n + 1
      rows.push({ key, n: counts[index], expires: row.expires })
    }
    const next = compact ? new Map([...this.feed].filter(([, row]) => row.expires > now)) : null
    const separate = []
    let changed = false
    for (const { key, n, expires } of rows) {
      if (next && (next.has(key) || next.size < maxFeedCounters)) {
        next.set(key, { n, expires })
        changed = true
      } else {
        separate.push({ key, n, expires })
      }
    }
    this.storage.transactionSync(() => {
      if (changed) {
        const expires = Math.max(...Array.from(next.values(), row => row.expires))
        sql.exec('INSERT INTO danmaku_budget(id,counters,expires) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET counters=excluded.counters,expires=excluded.expires',
          JSON.stringify([...next]), expires)
      }
      for (const row of separate) {
        sql.exec('INSERT INTO budgets(k,n,expires) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET n=excluded.n,expires=excluded.expires', row.key, row.n, row.expires)
      }
    })
    if (changed) { this.feed = next }
    if (this.cache.size > 4096) { this.cache.clear() }
    for (const row of separate) { this.cache.set(row.key, row) }
    return { network: counts[1], visitor: counts[2] }
  }
}

// 测试凭据只对本机回环来源有效，生产始终检查 hostname、action 与本次挑战的随机值。
function local(session) {
  return session.hostname === '127.0.0.1' || session.hostname === 'localhost'
}
export function widgetKey(env, session) {
  const site = env.TURNSTILE_SITE_KEY
  const secret = env.TURNSTILE_SECRET
  if (!site || !secret) { return null }
  if (!local(session) && (/^[123]x0{10}/.test(site) || /^[123]x0{10}/.test(secret))) { return null }
  return site
}

export async function verifyChallenge(env, session, token) {
  if (!widgetKey(env, session) || typeof token !== 'string' || token.length < 1 || token.length > 2048) { return false }
  try {
    const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      // Workers 支持 manual。下方拒绝所有非 2xx 响应，不向跳转目标转发密钥。
      method: 'POST', redirect: 'manual',
      body: new URLSearchParams({ secret: env.TURNSTILE_SECRET, response: token }),
      signal: AbortSignal.timeout(8000),
    })
    if (!response.ok) {
      console.warn('Turnstile HTTP failure', response.status)
      return false
    }
    const result = await response.json()
    if (result.success !== true) {
      console.warn('Turnstile rejected', result['error-codes']?.[0] || 'unknown')
      return false
    }
    if (local(session) && env.TURNSTILE_SECRET === '1x0000000000000000000000000000000AA') {
      if (result.hostname !== 'example.com') { console.warn('Unexpected Turnstile test response'); return false }
      return true
    }
    return result.hostname === session.hostname && result.action === 'chat_write' && result.cdata === session.challenge
  } catch (error) {
    console.warn('Turnstile request unavailable', error?.name || 'unknown')
    return false
  }
}

// 管理页面和生产前端分开构建，不加载用户设置、搜索页代码或第三方脚本。
export async function adminPage(request, env) {
  const url = new URL(request.url)
  const page = url.pathname === '/admin' || url.pathname === '/admin-dev'
  if (!env.ADMIN || url.search || request.method !== 'GET' ||
      (!page && !/^\/(js|css|fonts|assets)\/[a-zA-Z0-9._-]+$/.test(url.pathname))) {
    return new Response(null, { status: 404 })
  }
  if (page) { url.pathname = '/chat-admin.html' }
  const asset = await env.ADMIN.fetch(new Request(url, request))
  const response = new Response(asset.body, asset)
  response.headers.set('Content-Security-Policy', "default-src 'none'; script-src 'self'; connect-src 'self' " +
    url.origin.replace(/^http/, 'ws') + "; style-src 'self'; font-src 'self'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
  response.headers.set('X-Frame-Options', 'DENY')
  response.headers.set('Cross-Origin-Opener-Policy', 'same-origin')
  response.headers.set('Cross-Origin-Resource-Policy', 'same-origin')
  response.headers.set('X-Content-Type-Options', 'nosniff')
  response.headers.set('Referrer-Policy', 'no-referrer')
  if (page) { response.headers.set('Cache-Control', 'no-store') }
  return response
}
