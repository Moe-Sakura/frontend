import { afterEach, expect, it, vi } from 'vitest'
import { fetchSites, readExclusions, resolveSiteFilter, saveExclusions } from './siteSelection'

afterEach(() => { vi.unstubAllGlobals() })

function storage() {
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key),
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  })
  return values
}

it('只存取消的站点，游戏和补丁分开，新增来源自动勾选', () => {
  const values = storage()
  expect(readExclusions('game')).toEqual([])
  saveExclusions('game', ['乙'])
  expect(JSON.parse(values.get('searchgal_search_sites:game') ?? '')).toEqual({ excluded: ['乙'] })
  expect(readExclusions('patch')).toEqual([])
  expect(resolveSiteFilter(readExclusions('game'), ['甲', '乙', '丙']).selected).toEqual(['甲', '丙'])
  saveExclusions('patch', ['丙'])
  saveExclusions('game', [])
  expect(readExclusions('game')).toEqual([])
  expect(readExclusions('patch')).toEqual(['丙'])
})

it('旧版勾选名单按旧站点清单迁移，即使站点在升级前加入也不会被误排除', () => {
  const values = storage()
  values.set('searchgal_search_sites:game', JSON.stringify(['WVN', 'VNS']))
  const excluded = readExclusions('game')
  expect(excluded).toHaveLength(26)
  expect(resolveSiteFilter(excluded, ['WVN', 'TouchGal', '新站']).selected).toEqual(['WVN', '新站'])
  expect(readExclusions('game')).toEqual(excluded)
  expect(JSON.parse(values.get('searchgal_search_sites:game') ?? '')).toEqual({ excluded })
})

it('没有被排除的站点时恢复全选，站点重新上线后仍尊重原来的排除', () => {
  expect(resolveSiteFilter([], undefined)).toEqual({ selected: undefined, showPicker: false, ready: true })
  expect(resolveSiteFilter(['乙'], ['甲'])).toEqual({ selected: undefined, showPicker: false, ready: true })
  expect(resolveSiteFilter(['乙'], ['甲', '丙'])).toEqual({ selected: undefined, showPicker: true, ready: true })
  expect(resolveSiteFilter(['乙'], ['甲', '乙'])).toEqual({ selected: ['甲'], showPicker: true, ready: true })
})

it('清单缺失或所有可用来源都已取消时不误搜全站', () => {
  expect(resolveSiteFilter(['甲'], undefined).ready).toBe(false)
  expect(resolveSiteFilter(['甲'], ['甲']).ready).toBe(false)
  expect(resolveSiteFilter(['乙', '甲'], ['甲', '乙']).ready).toBe(false)
})

it.each([['game', 'gal'], ['patch', 'patch']] as const)('从当前节点获取 %s 可用站点', async (mode, path) => {
  const request = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ platforms: ['甲', '乙'] }))
  vi.stubGlobal('fetch', request)
  const signal = new AbortController().signal
  expect(await fetchSites(mode, 'https://example.test', signal)).toEqual(['甲', '乙'])
  expect(request).toHaveBeenCalledWith(`https://example.test/${path}`, expect.objectContaining({ method: 'POST', credentials: 'omit' }))
  const body = request.mock.calls[0]?.[1].body
  expect(body instanceof FormData && Array.from(body.entries())).toEqual([['action', 'platforms']])
  request.mockResolvedValueOnce(Response.json({ platforms: [] }))
  await expect(fetchSites(mode, 'https://example.test', signal)).rejects.toThrow()
})
