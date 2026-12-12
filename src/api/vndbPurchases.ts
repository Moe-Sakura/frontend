import type { VndbExtLink } from '@/types/vndb'
import { getVndbApiBaseUrl } from './config'

interface Release {
  title: string
  vns: { id: string; rtype: string }[]
  producers: { name: string; publisher: boolean }[]
  platforms: string[]
  languages: { lang: string }[]
  extlinks: VndbExtLink[]
}

export interface PurchaseLink {
  storeId: string
  store: string
  region?: string
  url: string
  title: string
  publisher: string
  platforms: string[]
  languages: string[]
}

// /release 的 extlinks 同时包含官网、资料库、SteamDB 等非商店链接。
// 只收录 VNDB schema 中的销售渠道；DLsite 另外按域名核对，避免误触发推广。
const stores = new Set([
  'steam', 'gog', 'itch', 'booth', 'gamejolt', 'dmm', 'getchu', 'getchudl',
  'melon', 'melonjp', 'gyutto', 'digiket', 'toranoana', 'animateg', 'playasia',
  'kagura', 'jlist', 'jastusa', 'denpa', 'johren', 'nutaku', 'fakku', 'mg',
  'appstore', 'googplay', 'nintendo', 'nintendo_hk', 'nintendo_jp',
  'playstation_eu', 'playstation_na', 'playstation_jp', 'playstation_hk',
])

// 同一品牌的不同区服共用图标和分组，区服标在版本上，避免把购买地区混在一起。
const regions: Record<string, string> = {
  nintendo_jp: '日区', nintendo_hk: '港区', playstation_jp: '日区',
  playstation_eu: '欧区', playstation_na: '北美区', playstation_hk: '港区',
}

function identifyStore(link: VndbExtLink, url: URL) {
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return null
  if (/(^|\.)dlsite\.com$/i.test(url.hostname) && (link.name === 'dlsite' || /\/product_id\//i.test(url.pathname))) {
    return { storeId: 'dlsite', store: 'DLsite' }
  }
  const id = link.name
  if (!stores.has(id)) return null
  if (id.startsWith('playstation_')) return { storeId: 'playstation', store: 'PlayStation Store', region: regions[id] }
  if (id.startsWith('nintendo')) return { storeId: 'nintendo', store: 'Nintendo', region: regions[id] }
  if (id === 'melon' || id === 'melonjp') {
    return { storeId: 'melon', store: 'Melonbooks' }
  }
  return { storeId: id, store: link.label }
}

export function groupPurchases(links: PurchaseLink[]) {
  const groups = new Map<string, { id: string; name: string; versions: PurchaseLink[] }>()
  for (const link of links) {
    const id = link.storeId
    const group = groups.get(id)
    if (group) group.versions.push(link)
    else groups.set(id, { id, name: link.store, versions: [link] })
  }
  return [...groups.values()]
}

export async function fetchVndbPurchases(vnId: string, signal: AbortSignal): Promise<PurchaseLink[]> {
  const endpoint = `${getVndbApiBaseUrl().replace(/\/+$/, '')}/release`
  const links = new Map<string, PurchaseLink>()
  for (let page = 1; ; page++) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        filters: ['and', ['vn', '=', ['id', '=', vnId]], ['rtype', '=', 'complete'],
          ['official', '=', 1], ['patch', '!=', 1], ['freeware', '!=', 1]],
        fields: 'id,title,vns{id,rtype},extlinks{url,label,name},producers{name,publisher},platforms,languages.lang',
        sort: 'id', results: 100, page,
      }),
    })
    if (!response.ok) throw new Error(`VNDB release: ${response.status}`)
    const { results, more }: { results: Release[]; more: boolean } = await response.json()
    for (const release of results) {
      // rtype 过滤器可能命中同一合集里的另一部作品。
      if (!release.vns.some(vn => vn.id === vnId && vn.rtype === 'complete')) continue
      for (const link of release.extlinks) {
        let url: URL
        try {
          url = new URL(link.url)
        } catch {
          continue
        }
        const store = identifyStore(link, url)
        url.hash = ''
        if (!store || links.has(url.href)) continue
        links.set(url.href, {
          ...store, url: url.href, title: release.title,
          publisher: (release.producers ?? []).filter(p => p.publisher).map(p => p.name).join(' / '),
          platforms: release.platforms ?? [],
          languages: (release.languages ?? []).map(language => language.lang),
        })
      }
    }
    if (!more || !results.length) break
  }
  return [...links.values()].sort((a, b) => {
    if (a.storeId === b.storeId) return 0
    if (a.storeId === 'dlsite') return -1
    if (b.storeId === 'dlsite') return 1
    return a.store.localeCompare(b.store)
  })
}
