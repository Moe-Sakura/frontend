// 浏览器和 Worker 都先检查。可疑内容只用于正常搜索，不进入公开频道。
export function publicQuery(value: unknown) {
  if (typeof value !== 'string' || value.length > 64 || /[\p{Cc}\p{Cf}\p{Cs}<>@＠]/u.test(value)) { return '' }
  const query = value.trim().replace(/\s+/gu, ' ')
  const check = query.normalize('NFKC')
  if (!/[\p{L}\p{N}]/u.test(check) || /(?:https?:|www\.|:\/\/|[a-z0-9-]+\.[a-z]{2,}(?:\b|\/)|(?:\d[\s-]*){7}|[a-z0-9_-]{30,}|(?:token|secret|password|api[_-]?key)\s*[:=])/iu.test(check)) { return '' }
  return query
}

export type SearchBubble = { city: string; device: string; browser: string; query: string }

// 仅发送类别，不包含机型、版本或原始 User-Agent。城市来自边缘请求元数据。
export function bubbleProfile(city: unknown, agent: string) {
  const ua = agent.slice(0, 512)
  const device = /iPhone|iPod/i.test(ua) ? 'iPhone' : /iPad|Macintosh.*Mobile/i.test(ua) ? 'iPad'
    : /Android/i.test(ua) ? 'Android' : /Windows/i.test(ua) ? 'Windows' : /Macintosh/i.test(ua) ? 'Mac'
      : /CrOS/i.test(ua) ? 'ChromeOS' : /Linux/i.test(ua) ? 'Linux' : ''
  const browser = /MicroMessenger/i.test(ua) ? 'WeChat' : /Edg(?:e|A|iOS)?\//i.test(ua) ? 'Edge'
    : /Firefox|FxiOS/i.test(ua) ? 'Firefox' : /SamsungBrowser/i.test(ua) ? 'Samsung Internet'
      : /OPR\//i.test(ua) ? 'Opera' : /UCBrowser/i.test(ua) ? 'UC' : /QQBrowser/i.test(ua) ? 'QQ'
        : /Chrome|CriOS/i.test(ua) ? 'Chrome' : /Safari/i.test(ua) ? 'Safari' : ''
  return { city: typeof city === 'string' && /^[\p{L}\p{M} .’'-]{1,40}$/u.test(city) ? city.trim() : '', device, browser }
}
