import { API_CONFIG } from '@/config/env'
import type { SearchMode } from './searchSession'

function isSiteList(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every(name => typeof name === 'string' && name.trim())
    && new Set(value).size === value.length
}

export async function fetchSites(mode: SearchMode, api: string, signal: AbortSignal): Promise<string[]> {
  const base = api.trim() || API_CONFIG.defaultApiUrl
  const path = mode === 'patch' ? '/patch' : '/gal'
  // 生产入口与搜索共用 POST 表单，清单请求不携带关键词。
  const body = new FormData()
  body.set('action', 'platforms')
  const response = await fetch(`${base}${path}`, {
    method: 'POST', body,
    credentials: 'omit', signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  })
  if (!response.ok) { throw new Error('Site list unavailable') }
  const data = await response.json() as { platforms?: unknown } | null
  if (!isSiteList(data?.platforms)) { throw new Error('Invalid site list') }
  return data.platforms
}

// 不保存全选快照，节点新增来源后默认也会参与搜索。
const storageKey = (mode: SearchMode) => `searchgal_search_sites:${mode}`

export function readSites(mode: SearchMode): string[] | undefined {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(storageKey(mode)) ?? 'null')
    if (isSiteList(saved)) { return saved }
  } catch {
    // 隐私模式或旧配置不可读时使用默认范围。
  }
}

export function saveSites(mode: SearchMode, sites: string[] | undefined) {
  try {
    if (sites) { localStorage.setItem(storageKey(mode), JSON.stringify(sites)) }
    else { localStorage.removeItem(storageKey(mode)) }
  } catch {
    // 存储不可用时，本页仍使用已选站点。
  }
}

export function resolveSiteFilter(saved: string[] | undefined, available: string[] | undefined) {
  // 只有一个站点时直接搜索，保留原来的多站选择供切回时使用。
  const selected = available?.length === 1 ? undefined : saved
  const showPicker = (available?.length ?? 0) > 1
  const ready = !selected || (selected.length > 0 && !!available && selected.every(name => available.includes(name)))
  return { selected, showPicker, ready }
}
