import type { VndbExtLink, VndbInfo } from '@/types/vndb'

interface Release {
  id: string
  released: string | null
  title: string
  vns: { id: string; rtype: string }[]
  producers: { name: string; publisher: boolean }[]
  platforms: string[]
  languages: { lang: string }[]
  extlinks: VndbExtLink[]
}

export interface Edition {
  id: string
  released: string
  title: string
  publisher: string
  platforms: string[]
  languages: string[]
}

export interface PurchaseLink {
  url: string
  region?: 'jp' | 'hk' | 'eu' | 'na'
  editions: Edition[]
}

export interface PurchaseCatalog {
  groups: { id: string; name: string; links: PurchaseLink[] }[]
  releaseCount: number
}

// VNDB 的 extlinks 也含资料页、官网和 SteamDB。自定义 API 返回的名称和域名必须对应。
const domains = new Map<string, string[]>(Object.entries({
  dlsite: ['dlsite.com'], steam: ['store.steampowered.com'], gog: ['gog.com'],
  itch: ['itch.io'], booth: ['booth.pm'], gamejolt: ['gamejolt.com'],
  dmm: ['dmm.com', 'dmm.co.jp'], getchu: ['getchu.com'], getchudl: ['dl.getchu.com'],
  melon: ['melonbooks.com', 'melonbooks.co.jp'], gyutto: ['gyutto.com'], digiket: ['digiket.com'],
  toranoana: ['toranoana.shop'], animateg: ['animategames.jp'], playasia: ['play-asia.com'],
  kagura: ['kaguragames.com'], jlist: ['jlist.com'], jastusa: ['jaststore.com', 'jastusa.com'],
  denpa: ['denpasoft.com'], johren: ['johren.games'], nutaku: ['nutaku.net'],
  fakku: ['fakku.net'], mg: ['mangagamer.com'], appstore: ['apps.apple.com'],
  googplay: ['play.google.com'], nintendo: ['nintendo.com', 'nintendo.com.hk'],
  playstation: ['store.playstation.com'],
}))

function storeLink(link: VndbExtLink) {
  let url: URL
  try { url = new URL(link.url) } catch { return null }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port) { return null }
  const match = /^(playstation|nintendo)_(jp|hk|eu|na)$/.exec(link.name)
  const id = match?.[1] ?? (link.name === 'melonjp' ? 'melon' : link.name)
  if (!domains.get(id)?.some(host => url.hostname === host || url.hostname.endsWith(`.${host}`))) { return null }
  if (id === 'dlsite' && !/\/product_id\//i.test(url.pathname)) { return null }
  url.hash = ''
  const name = id === 'playstation' ? 'PlayStation Store' : id === 'nintendo' ? 'Nintendo'
    : id === 'melon' ? 'Melonbooks' : link.label
  return { id, name, url: url.href, region: match?.[2] as PurchaseLink['region'] }
}

export function normalizeTitle(value: string) {
  return value.trim().normalize('NFKC').toLowerCase()
}

export function purchaseTarget(info: VndbInfo | null, query: string) {
  if (!info?.id || !/^v[1-9]\d*$/.test(info.id)) { return }
  const keyword = normalizeTitle(query)
  // 旧的搜索快照没有唯一匹配标记，只接受完整标题或别名。
  const names = [info.matchedQuery, info.originalTitle, info.alttitle, ...info.names, ...(info.aliases ?? [])]
  if (keyword && names.some(name => name && normalizeTitle(name) === keyword)) { return info.id }
}

export async function fetchVndbPurchases(baseUrl: string, vnId: string, signal: AbortSignal): Promise<PurchaseCatalog> {
  const endpoint = `${baseUrl.replace(/\/+$/, '')}/release`
  const stores = new Map<string, { name: string; links: Map<string, PurchaseLink> }>()
  const seen = new Set<string>()
  let releaseCount = 0
  for (let page = 1; ; page++) {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        filters: ['and', ['vn', '=', ['id', '=', vnId]], ['rtype', '=', 'complete'],
          ['official', '=', 1], ['patch', '!=', 1], ['freeware', '!=', 1]],
        fields: 'id,title,released,vns{id,rtype},extlinks{url,label,name},producers{name,publisher},platforms,languages.lang',
        sort: 'id', results: 100, page,
      }),
    })
    if (!response.ok) { throw new Error(`VNDB release: ${response.status}`) }
    const { results, more }: { results: Release[]; more: boolean } = await response.json()
    const before = seen.size
    for (const release of results) {
      if (!release.id || seen.has(release.id)) { continue }
      seen.add(release.id)
      // 同一合集可能只有其他作品是完整版。
      if (!release.vns.some(vn => vn.id === vnId && vn.rtype === 'complete')) { continue }
      const edition: Edition = {
        id: release.id, title: release.title, released: release.released ?? '',
        publisher: release.producers.filter(p => p.publisher).map(p => p.name).join(' / '),
        platforms: release.platforms, languages: release.languages.map(item => item.lang),
      }
      const urls = new Set<string>()
      for (const link of release.extlinks) {
        const store = storeLink(link)
        if (!store || urls.has(store.url)) { continue }
        urls.add(store.url)
        const group = stores.get(store.id) ?? { name: store.name, links: new Map<string, PurchaseLink>() }
        stores.set(store.id, group)
        const item = group.links.get(store.url)
        if (item) { item.editions.push(edition) }
        else { group.links.set(store.url, { url: store.url, region: store.region, editions: [edition] }) }
      }
      // 同一发行记录可以有多个商店、地区或商品地址，只计一次。
      if (urls.size) { releaseCount++ }
    }
    if (!more || seen.size === before) { break }
  }

  const groups = Array.from(stores, ([id, group]) => {
    const links = [...group.links.values()]
    // 保留同址的历史记录，按发行日期展示，不能直接合并不同版本的语言或平台。
    for (const link of links) {
      link.editions.sort((a, b) => b.released.localeCompare(a.released) || Number(b.id.slice(1)) - Number(a.id.slice(1)))
    }
    return { id, name: group.name, links }
  })
  groups.sort((a, b) => Number(b.id === 'dlsite') - Number(a.id === 'dlsite') || a.name.localeCompare(b.name))
  return { groups, releaseCount }
}
