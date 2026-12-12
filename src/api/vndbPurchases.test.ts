import { afterEach, expect, it, vi } from 'vitest'
import { couponUrl, dlsiteAffiliateUrl } from '@/config/dlsite'
import { fetchVndbData } from './vndb'
import { fetchVndbPurchases, purchaseTarget } from './vndbPurchases'

vi.mock('./config', () => ({ getVndbApiBaseUrl: () => 'https://vndb.example/kana' }))
afterEach(() => { vi.unstubAllGlobals() })

const steam = { name: 'steam', label: 'Steam', url: 'https://store.steampowered.com/app/629650/' }
const release = {
  id: 'r116518', title: 'Symphonic Rain', released: '2023-12-22', platforms: ['win'],
  vns: [{ id: 'v38', rtype: 'complete' }], languages: [{ lang: 'ja' }],
  producers: [{ name: 'Komodo', publisher: true }], extlinks: [steam],
}

const load = () => fetchVndbPurchases('https://vndb.example/kana/', 'v38', new AbortController().signal)

it('模糊多候选不显示购买入口，允许完整标题、别名或已确认的唯一命中', async () => {
  const result = { id: 'v38', title: 'Symphonic Rain', aliases: ['交响乐之雨'] }
  const request = vi.fn<typeof fetch>().mockImplementation(async () => Response.json({ results: [result], more: true }))
  vi.stubGlobal('fetch', request)
  const work = await fetchVndbData('Rain')
  expect(purchaseTarget(work, 'Rain')).toBeUndefined()
  expect(purchaseTarget(work, ' Ｓymphonic RAIN ')).toBe('v38')
  expect(purchaseTarget(work, '交响乐之雨')).toBe('v38')
  request.mockResolvedValueOnce(Response.json({ results: [result], more: false }))
  expect(purchaseTarget(await fetchVndbData('Rain'), 'rain')).toBe('v38')
})

it('同一发行记录的不同商店和区服只算一次，合并重复地址和页面', async () => {
  const jp = { name: 'nintendo_jp', label: 'Nintendo (JP)', url: 'https://store-jp.nintendo.com/item/software/D123' }
  const hk = { name: 'nintendo_hk', label: 'Nintendo (HK)', url: 'https://store.nintendo.com.hk/123' }
  const item = { ...release, extlinks: [steam, jp, hk, { ...steam, url: `${steam.url}#reviews` }] }
  const request = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ results: [item], more: true }))
    .mockResolvedValueOnce(Response.json({ results: [item], more: true }))
  vi.stubGlobal('fetch', request)
  const { groups, releaseCount } = await load()
  expect(request).toHaveBeenCalledTimes(2)
  const [url, options] = request.mock.calls[1] ?? []
  expect(url).toBe('https://vndb.example/kana/release')
  expect(JSON.parse(String(options?.body))).toMatchObject({
    filters: ['and', ['vn', '=', ['id', '=', 'v38']], ['rtype', '=', 'complete'],
      ['official', '=', 1], ['patch', '!=', 1], ['freeware', '!=', 1]], results: 100, page: 2,
  })
  expect(releaseCount).toBe(1)
  expect(groups.map(group => group.id)).toEqual(['nintendo', 'steam'])
  expect(groups[0]?.links.map(link => link.region)).toEqual(['jp', 'hk'])
  expect(groups[1]?.links).toHaveLength(1)
  expect(groups[1]?.links[0]?.editions).toHaveLength(1)
})

it('同址保留各次发行的语言和平台，跨页按发行日期展示最新记录', async () => {
  const newer = { ...release, id: 'r130144', released: '2024-12-12', languages: [{ lang: 'ja' }, { lang: 'ko' }] }
  vi.stubGlobal('fetch', vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ results: [release], more: true }))
    .mockResolvedValueOnce(Response.json({ results: [newer], more: false })))
  const { groups, releaseCount } = await load()
  expect(releaseCount).toBe(2)
  expect(groups[0]?.links).toHaveLength(1)
  expect(groups[0]?.links[0]?.editions.map(e => [e.id, e.languages])).toEqual([
    ['r130144', ['ja', 'ko']], ['r116518', ['ja']],
  ])
})

it('排除合集内的试玩版、资料页、错误商店域名和无效链接', async () => {
  const dlsite = { name: 'dlsite', label: 'DLsite', url: 'https://www.dlsite.com/soft/work/=/product_id/VJ011520.html' }
  vi.stubGlobal('fetch', async () => Response.json({ more: false, results: [
    { ...release, id: 'r1', vns: [{ id: 'v38', rtype: 'trial' }, { id: 'v4', rtype: 'complete' }] },
    { ...release, id: 'r2', extlinks: [
      { ...steam, url: 'file:///example' }, { ...steam, url: 'invalid' },
      { ...steam, url: 'https://store.steampowered.com.example/app/1' },
      { ...dlsite, url: 'https://dlsite.com.example/product_id/VJ011520' },
      { name: 'steamdb', label: 'SteamDB', url: 'https://steamdb.info/app/629650/' },
    ] },
    { ...release, extlinks: [dlsite] },
  ] }))
  const { groups, releaseCount } = await load()
  expect(releaseCount).toBe(1)
  expect(groups.map(group => group.id)).toEqual(['dlsite'])
  expect(groups[0]?.links[0]?.url).toBe(dlsite.url)
})

it('领券入口可以独立关闭、替换活动，拒绝错误的协议或域名', () => {
  const url = 'https://cn.dlsite-coupon.com/next/?ref=searchgal'
  expect(couponUrl(url)).toBe(url)
  for (const invalid of ['', 'http://dlsite.com/', 'https://dlsite.com.example/', 'https://name@dlsite.com/']) {
    expect(couponUrl(invalid)).toBeNull()
  }
  expect(couponUrl(url, false)).toBeNull()
})

it('商品推广与领券独立，保留已验证的 SearchGal 联盟标识与作品编号', () => {
  const source = 'https://www.dlsite.com/soft/work/=/product_id/VJ011520.html'
  const expected = 'https://dlaf.jp/soft/dlaf/=/t/s/link/work/aid/SearchGal/locale/zh_CN/id/VJ011520.html/?locale=zh_CN'
  expect(couponUrl(undefined, false)).toBeNull()
  expect(dlsiteAffiliateUrl(source, 'zh')).toBe(expected)
  expect(dlsiteAffiliateUrl(`${source}/?locale=en_US&aid=other#track`, 'zh')).toBe(expected)
})

it('不同 DLsite 商品沿用原分区、前导零和界面语言', () => {
  expect(dlsiteAffiliateUrl('https://www.dlsite.com/maniax/work/=/product_id/RJ01234567.html', 'ja'))
    .toBe('https://dlaf.jp/maniax/dlaf/=/t/s/link/work/aid/SearchGal/locale/ja_JP/id/RJ01234567.html/?locale=ja_JP')
  expect(dlsiteAffiliateUrl('https://www.dlsite.com/pro/work/=/product_id/VJ000099.html', 'en'))
    .toBe('https://dlaf.jp/pro/dlaf/=/t/s/link/work/aid/SearchGal/locale/en_US/id/VJ000099.html/?locale=en_US')
})

it('非商品页、仿冒域名及无法确认的编号不生成联盟链接', () => {
  const work = '/soft/work/=/product_id/VJ011520.html'
  for (const source of [
    'broken', `https://dlsite.com.example${work}`, `https://wrong@www.dlsite.com${work}`,
    `https://www.dlsite.com:8081${work}`, `ftp://www.dlsite.com${work}`,
    `https://www.dlsite.com/redirect?next=${work}`, `https://www.dlsite.com${work}/other`,
    'https://www.dlsite.com/unknown/work/=/product_id/VJ011520.html',
    'https://www.dlsite.com/soft/work/=/product_id/BJ011520.html',
    'https://www.dlsite.com/soft/work/=/product_id/RJ12.html',
    'https://www.dlsite.com/soft/work/=/product_id/VJ011520x.html',
  ]) {
    expect(dlsiteAffiliateUrl(source, 'zh')).toBeNull()
  }
})
