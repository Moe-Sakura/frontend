import { afterEach, expect, it, vi } from 'vitest'
import { chartPoints, fetchHistory } from './statsHistory'

afterEach(() => { vi.unstubAllGlobals() })

it('按小时分别统计游戏与补丁，缺失和真实的零分开显示', () => {
  const series = { since: null, now: new Date(2026, 11, 18, 0, 10).getTime(), hours: [
    { peak: 5, game: 2, patch: 1 }, { peak: 7, game: 3, patch: 0 }, { peak: 1, game: 4, patch: 2 },
  ] }
  const values = (metric: 'online' | 'game' | 'patch', week: boolean) => chartPoints(series, metric, week).map(row => row.value)
  expect(values('online', false)).toHaveLength(24)
  expect(values('patch', false).slice(-4)).toEqual([null, 1, 0, 2])
  expect(values('online', true)).toEqual([null, null, null, null, null, 7, 1])
  expect(values('game', true).slice(-2)).toEqual([5, 4])
  expect(values('patch', true).slice(-2)).toEqual([1, 2])
})

it('搜索明细兼容没有资料的旧词，校验新记录的公开资料', async () => {
  const profile = { country: 'CN', region: 'Guangdong', city: 'Shenzhen', model: 'Pixel 9', device: 'Android 16', browser: 'Chrome 145' }
  const list = { entries: [{ query: '新词', at: 2, profile }, { query: '旧词', at: 1 }], next: null }
  const fetch = vi.fn().mockResolvedValueOnce(Response.json(list))
  vi.stubGlobal('fetch', fetch)
  const signal = new AbortController().signal
  await expect(fetchHistory('queries/game', signal)).resolves.toEqual(list)
  for (const bad of [{ ...profile, browser: 123 }, { ...profile, model: 'x'.repeat(41) }, { ...profile, city: {} }]) {
    fetch.mockResolvedValueOnce(Response.json({ entries: [{ query: '词', at: 1, profile: bad }], next: null }))
    await expect(fetchHistory('queries/patch', signal)).rejects.toThrow('Invalid queries')
  }
})

it('只读取指定记录，拒绝损坏的名单、搜索词和汇总', async () => {
  const fetch = vi.fn(async () => Response.json({ active: [], recent: [null], next: null, entries: [{ query: 5 }] }))
  vi.stubGlobal('fetch', fetch)
  for (const part of ['history', 'queries/patch', 'visitors'] as const) {
    await expect(fetchHistory(part, new AbortController().signal)).rejects.toThrow()
    expect(fetch).toHaveBeenLastCalledWith(expect.stringMatching(`/stats/${part}$`), expect.objectContaining({ credentials: 'omit' }))
  }
})
