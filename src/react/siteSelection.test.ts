import { afterEach, expect, it, vi } from 'vitest'
import { fetchSites, readSites, resolveSiteFilter, saveSites } from './siteSelection'

afterEach(() => { vi.unstubAllGlobals() })

it('默认全选，分模式保存，恢复全选后新站点也能参与', () => {
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key),
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  })
  expect(readSites('game')).toBeUndefined()
  saveSites('game', ['乙'])
  expect(readSites('patch')).toBeUndefined()
  saveSites('patch', ['丙'])
  expect(readSites('game')).toEqual(['乙'])
  saveSites('game', undefined)
  expect(readSites('game')).toBeUndefined()
  expect(readSites('patch')).toEqual(['丙'])
})

it('按当前节点的可用站点数显示筛选，单站模式不会被旧选择挡住', () => {
  const saved = ['乙']
  expect(resolveSiteFilter(undefined, undefined)).toEqual({ selected: undefined, showPicker: false, ready: true })
  expect(resolveSiteFilter(undefined, ['甲'])).toEqual({ selected: undefined, showPicker: false, ready: true })
  expect(resolveSiteFilter(saved, ['甲'])).toEqual({ selected: undefined, showPicker: false, ready: true })
  expect(resolveSiteFilter(saved, ['甲', '乙'])).toEqual({ selected: ['乙'], showPicker: true, ready: true })
  expect(resolveSiteFilter(undefined, ['甲', '乙'])).toEqual({ selected: undefined, showPicker: true, ready: true })
})

it('旧节点或多站清单缺少已选站点时，不自动放大搜索范围', () => {
  expect(resolveSiteFilter(['甲'], undefined).ready).toBe(false)
  expect(resolveSiteFilter([], ['甲', '乙']).ready).toBe(false)
  expect(resolveSiteFilter(['乙', '甲'], ['甲', '丙']).ready).toBe(false)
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
