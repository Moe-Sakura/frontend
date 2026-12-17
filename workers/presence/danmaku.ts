// 浏览器和 Worker 都先检查。可疑内容只用于正常搜索，不进入公开频道。
export function publicQuery(value: unknown) {
  if (typeof value !== 'string' || value.length > 64 || /[\p{Cc}\p{Cf}\p{Cs}<>@＠]/u.test(value)) { return '' }
  const query = value.trim().replace(/\s+/gu, ' ')
  const check = query.normalize('NFKC')
  if (!/[\p{L}\p{N}]/u.test(check) || /(?:https?:|www\.|:\/\/|[a-z0-9-]+\.[a-z]{2,}(?:\b|\/)|(?:\d[\s-]*){7}|[a-z0-9_-]{30,}|(?:token|secret|password|api[_-]?key)\s*[:=])/iu.test(check)) { return '' }
  return query
}

export type SearchBubble = {
  country?: string
  region?: string
  city: string
  device: string
  browser: string
  model?: string
  query: string
}
