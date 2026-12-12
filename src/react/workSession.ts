import type { VndbInfo } from '@/types/vndb'
import { getVndbApiBaseUrl, getVndbImageProxyUrl } from '@/api/config'
import { fetchVndbData } from '@/api/vndb'
import { createRequestCache } from './requestCache'

const works = createRequestCache<VndbInfo | null>()

export function lookupWork(query: string) {
  const key = JSON.stringify([getVndbApiBaseUrl(), getVndbImageProxyUrl(), query.trim().toLowerCase()])
  return works.load(key, () => fetchVndbData(query), Boolean)
}

const panelKey = 'searchgal_open_work'

export function wasWorkOpen(work: VndbInfo) {
  try { return sessionStorage.getItem(panelKey) === (work.id ?? work.mainName) } catch { return false }
}

export function rememberWorkPanel(work: VndbInfo | null) {
  try {
    if (work) { sessionStorage.setItem(panelKey, work.id ?? work.mainName) }
    else { sessionStorage.removeItem(panelKey) }
  } catch {
    // 禁用会话存储时仍可正常开关面板。
  }
}
