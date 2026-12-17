import type { SearchRequest } from './searchSession'

function decodeLegacyParam(value: string | null): string {
  if (!value) { return '' }
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export const searchPaths = { game: '/', patch: '/patch' } as const

export function readSearchLocation(params: URLSearchParams, path = '/'): SearchRequest {
  return {
    query: decodeLegacyParam(params.get('s')),
    mode: params.get('mode') === 'patch' || path === searchPaths.patch ? 'patch' : 'game',
    api: decodeLegacyParam(params.get('api')),
  }
}

const searchKeys = ['s', 'mode', 'api'] as const

export function hasSearchLocation(params: URLSearchParams): boolean {
  return searchKeys.some((key) => params.has(key))
}

export function clearSearchLocation(params: URLSearchParams): URLSearchParams {
  const next = new URLSearchParams(params)
  for (const key of searchKeys) { next.delete(key) }
  return next
}

export function writeSearchLocation(
  current: URLSearchParams,
  { query, mode, api }: SearchRequest,
): URLSearchParams {
  const next = clearSearchLocation(current)
  // Existing share links apply URI encoding before URLSearchParams serialization.
  if (query.trim()) { next.set('s', encodeURIComponent(query.trim())) }
  if (mode === 'patch') { next.set('mode', mode) }
  if (api.trim()) { next.set('api', encodeURIComponent(api.trim())) }
  return next
}

export type DiscussionTab = 'chat' | 'comments'
export type SitePanel = 'settings' | 'history' | DiscussionTab | 'keyboard'

export function isCommentLink(hash: string) {
  return /^#atk-comment-\d+$/.test(hash)
}

export function readSitePanel(params: URLSearchParams, hash = ''): SitePanel | null {
  if (isCommentLink(hash)) { return 'comments' }
  const panel = params.get('panel')
  switch (panel) {
    case 'settings':
    case 'history':
    case 'comments':
    case 'chat':
    case 'keyboard':
      return panel
    default:
      return null
  }
}

export function writeSitePanel(params: URLSearchParams, panel: SitePanel | null): URLSearchParams {
  const result = new URLSearchParams(params)
  if (panel) { result.set('panel', panel) } else { result.delete('panel') }
  return result
}

// 离开留言时移除 Artalk 锚点，其他链接的查询参数和锚点照常保留。
export function sitePanelTarget(params: URLSearchParams, hash: string, panel: SitePanel | null) {
  return { search: writeSitePanel(params, panel).toString(), hash: isCommentLink(hash) && panel !== 'comments' ? '' : hash }
}
