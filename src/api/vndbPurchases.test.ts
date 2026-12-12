import { createPinia, setActivePinia } from 'pinia'
import { nextTick } from 'vue'
import { afterEach, expect, it, vi } from 'vitest'
import { useSearchStore } from '@/stores/search'
import { fetchVndbData } from './vndb'
import { fetchVndbPurchases, groupPurchases } from './vndbPurchases'

vi.mock('./config', () => ({ getVndbApiBaseUrl: () => 'https://vndb.example/kana/' }))
afterEach(() => vi.unstubAllGlobals())

const vn = { id: 'v4', title: 'CLANNAD', aliases: ['团子大家族'] }
const steam = { name: 'steam', label: 'Steam', url: 'https://store.steampowered.com/app/324160/' }
const dlsite = { name: 'dlsite', label: 'DLsite', url: 'https://www.dlsite.com/home/work/=/product_id/RJ123456.html' }
const release = {
  title: 'Full Voice',
  vns: [{ id: 'v4', rtype: 'complete' }],
  producers: [{ name: 'Key', publisher: true }],
  languages: [{ lang: 'ja' }], platforms: ['win'], extlinks: [steam],
}

it('只有唯一候选或完整标题、别名命中时才识别为购买目标', async () => {
  const request = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ results: [vn], more: true }))
  vi.stubGlobal('fetch', request)
  expect((await fetchVndbData('Clan'))?.matchedQuery).toBeUndefined()
  expect((await fetchVndbData('clannad'))?.matchedQuery).toBe('clannad')
  expect((await fetchVndbData('团子大家族'))?.matchedQuery).toBe('团子大家族')
  request.mockResolvedValueOnce(Response.json({ results: [vn], more: false }))
  expect((await fetchVndbData('Clan'))?.matchedQuery).toBe('Clan')
})

it('分页查询官方收费完整版，排除资料页，合并重复链接但保留同店不同版本', async () => {
  const secondEdition = { ...steam, url: 'https://store.steampowered.com/app/1234/' }
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ more: true, results: [{ ...release, extlinks: [
      steam, { name: 'steamdb', label: 'SteamDB', url: 'https://steamdb.info/app/324160/' },
      { name: 'website', label: 'Official website', url: 'https://example.com/' },
      { ...steam, url: 'not a link' }, { ...steam, url: 'file:///tmp/file' },
    ] }] }))
    .mockResolvedValueOnce(Response.json({ more: false, results: [
      { ...release, extlinks: [dlsite, { ...steam, url: `${steam.url}#reviews` }, secondEdition] },
    ] }))
  vi.stubGlobal('fetch', request)
  const links = await fetchVndbPurchases('v4', new AbortController().signal)
  expect(request).toHaveBeenCalledTimes(2)
  const [url, options] = request.mock.calls[1] ?? []
  expect(url).toBe('https://vndb.example/kana/release')
  expect(JSON.parse(String(options?.body))).toMatchObject({
    filters: ['and', ['vn', '=', ['id', '=', 'v4']], ['rtype', '=', 'complete'],
      ['official', '=', 1], ['patch', '!=', 1], ['freeware', '!=', 1]],
    page: 2, results: 100,
  })
  expect(links.map(link => link.url)).toEqual([dlsite.url, steam.url, secondEdition.url])
  expect(links[0]).toMatchObject({ store: 'DLsite', publisher: 'Key', languages: ['ja'], platforms: ['win'] })
  const groups = groupPurchases(links)
  expect(groups.map(group => group.id)).toEqual(['dlsite', 'steam'])
  expect(groups[1]?.versions.map(version => version.url)).toEqual([steam.url, secondEdition.url])
})

it('Melonbooks 保留两个站点的购买链接，不把域名后缀当成地区', async () => {
  const extlinks = [
    { name: 'melon', label: 'Melonbooks.com', url: 'https://www.melonbooks.com/item/1' },
    { name: 'melonjp', label: 'Melonbooks.co.jp', url: 'https://www.melonbooks.co.jp/item/2' },
  ]
  vi.stubGlobal('fetch', async () => Response.json({ results: [{ ...release, extlinks }], more: false }))
  const groups = groupPurchases(await fetchVndbPurchases('v4', new AbortController().signal))
  expect(groups).toHaveLength(1)
  expect(groups[0]?.name).toBe('Melonbooks')
  expect(groups[0]?.versions.map(version => version.url)).toEqual(extlinks.map(link => link.url))
  expect(groups[0]?.versions.every(version => !version.region)).toBe(true)
})

it('同一商店的不同区服保留各自的链接和地区标记', async () => {
  const extlinks = [
    { name: 'playstation_jp', label: 'PlayStation Store (JP)', url: 'https://store.playstation.com/ja-jp/product/1' },
    { name: 'playstation_hk', label: 'PlayStation Store (HK)', url: 'https://store.playstation.com/zh-hk/product/2' },
  ]
  vi.stubGlobal('fetch', async () => Response.json({ results: [{ ...release, extlinks }], more: false }))
  const groups = groupPurchases(await fetchVndbPurchases('v4', new AbortController().signal))
  expect(groups).toHaveLength(1)
  expect(groups[0]?.id).toBe('playstation')
  expect(groups[0]?.versions.map(version => version.region)).toEqual(['日区', '港区'])
  expect(groups[0]?.versions.map(version => version.url)).toEqual(extlinks.map(link => link.url))
})

it('不把合集中其他游戏的完整版、仿冒 DLsite 地址当作购买渠道', async () => {
  vi.stubGlobal('fetch', async () => Response.json({ more: false, results: [
    { ...release, vns: [{ id: 'v4', rtype: 'trial' }, { id: 'v5', rtype: 'complete' }] },
    { ...release, extlinks: [{ ...dlsite, url: 'https://dlsite.com.example/product_id/RJ123456' }] },
  ] }))
  expect(await fetchVndbPurchases('v4', new AbortController().signal)).toEqual([])
})

it('切换到补丁时取消请求，晚到的购买链接不能回填', async () => {
  setActivePinia(createPinia())
  const store = useSearchStore()
  let respond!: (response: Response) => void
  const pending = new Promise<Response>(resolve => { respond = resolve })
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ results: [vn], more: true }))
    .mockReturnValueOnce(pending)
  vi.stubGlobal('fetch', request)
  store.searchQuery = 'clannad'
  store.vndbInfo = await fetchVndbData('CLANNAD')
  await nextTick()
  const signal = request.mock.calls[1]?.[1]?.signal
  expect(signal?.aborted).toBe(false)
  store.searchMode = 'patch'
  await nextTick()
  expect(signal?.aborted).toBe(true)
  respond(Response.json({ more: false, results: [release] }))
  await new Promise(resolve => setTimeout(resolve, 0))
  expect(store.purchaseLinks).toEqual([])
  expect(store.errorMessage).toBe('')
})
