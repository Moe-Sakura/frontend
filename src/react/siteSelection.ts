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

const storageKey = (mode: SearchMode) => `searchgal_search_sites:${mode}`

// 仅用于迁移旧版勾选名单。固定为旧版发布时的清单，不能随新来源一起更新。
const legacyCatalog: Record<SearchMode, string[]> = {
  game: [
    'ACG嘤嘤怪', 'Charlotte', '稻荷GAL', 'FuFuACG', 'GAL图书馆', 'Galgamex', '玖黎ACG', 'Koyso',
    '鲲Galgame', '量子acg', '猫猫网盘', '喵源领域', 'Nysoure', 'SakuGAL', '绅仕天堂', '睡时游戏站',
    '天游二次元', 'TouchGal', 'VNS', 'WVN', '未知云盘', '忧郁的loli', '月谣', '05的资源小站',
    '真红小站', '梓澪の妙妙屋', '紫缘Gal', 'xxacg',
  ],
  patch: ['鲲Galgame补丁'],
}

export function saveExclusions(mode: SearchMode, excluded: string[]) {
  try {
    if (excluded.length) { localStorage.setItem(storageKey(mode), JSON.stringify({ excluded })) }
    else { localStorage.removeItem(storageKey(mode)) }
  } catch {
    // 存储不可用时，本页仍使用已选站点。
  }
}

export function readExclusions(mode: SearchMode): string[] {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey(mode)) ?? 'null')
    if (isSiteList(saved?.excluded)) { return saved.excluded }
    if (isSiteList(saved)) {
      const excluded = legacyCatalog[mode].filter(name => !saved.includes(name))
      saveExclusions(mode, excluded)
      return excluded
    }
  } catch {
    // 隐私模式或旧配置不可读时使用默认范围。
  }
  return []
}

export function resolveSiteFilter(excluded: string[], available: string[] | undefined) {
  const showPicker = (available?.length ?? 0) > 1
  if (!excluded.length) { return { selected: undefined, showPicker, ready: true } }
  if (!available) { return { selected: undefined, showPicker, ready: false } }
  const checked = available.filter(name => !excluded.includes(name))
  // 全部被排除时必须重新选择，不能用空请求退回全站。
  const selected = checked.length === available.length ? undefined : checked
  return { selected, showPicker, ready: checked.length > 0 }
}
