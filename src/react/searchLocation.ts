import type { SearchRequest } from './searchSession'

function decodeLegacyParam(value: string | null): string {
  if (!value) { return '' }
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

export function readSearchLocation(params: URLSearchParams): SearchRequest {
  return {
    query: decodeLegacyParam(params.get('s')),
    mode: params.get('mode') === 'patch' ? 'patch' : 'game',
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

export type SitePanel = 'settings' | 'history' | 'comments' | 'chat' | 'keyboard'

export function readSitePanel(params: URLSearchParams): SitePanel | null {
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
