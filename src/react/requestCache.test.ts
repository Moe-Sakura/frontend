import { afterEach, expect, test, vi } from 'vitest'
import { fetchVndbData } from '@/api/vndb'
import type { VndbInfo } from '@/types/vndb'
import { minute, queryClient } from './requestCache'
import { lookupWork, workQuery } from './workSession'

vi.mock('@/api/vndb', () => ({ fetchVndbData: vi.fn() }))
vi.mock('@/api/config', () => ({
  getVndbApiBaseUrl: () => 'https://vndb.test',
  getVndbImageProxyUrl: () => 'https://image.test',
}))
const game = { id: 'v4', mainName: 'CLANNAD' } as VndbInfo

afterEach(() => {
  queryClient.clear()
  vi.resetAllMocks()
  vi.useRealTimers()
})

test('合并同一作品的查询，打开作品页复用按标题获取的结果', async () => {
  vi.mocked(fetchVndbData).mockResolvedValue(game)
  const byId = workQuery('v4', 'id')
  expect(queryClient.getQueryData(byId.queryKey)).toBeUndefined()
  const [first, second] = await Promise.all([lookupWork('CLANNAD'), lookupWork(' clannad ')])
  expect(first).toEqual(game)
  expect(second).toEqual(game)
  expect(await queryClient.fetchQuery(byId)).toEqual(game)
  expect(fetchVndbData).toHaveBeenCalledTimes(1)
})

test('查询失败和 ID 不匹配时允许重新获取', async () => {
  const lookup = vi.mocked(fetchVndbData)
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(null)
    .mockResolvedValueOnce({ ...game, id: 'v5' })
    .mockResolvedValueOnce(game)
  const byId = workQuery('v4', 'id')
  await expect(queryClient.fetchQuery(byId)).rejects.toThrow('offline')
  await expect(queryClient.fetchQuery(byId)).rejects.toThrow('VNDB lookup failed')
  await expect(queryClient.fetchQuery(byId)).rejects.toThrow('VNDB lookup failed')
  expect(await queryClient.fetchQuery(byId)).toEqual(game)
  expect(lookup).toHaveBeenCalledTimes(4)
  expect(lookup).toHaveBeenLastCalledWith('v4', 'id')
})

test('作品资料在 30 分钟后重新获取', async () => {
  vi.useFakeTimers()
  vi.mocked(fetchVndbData).mockResolvedValue(game)
  await lookupWork('CLANNAD')
  vi.advanceTimersByTime(30 * minute - 1)
  await lookupWork('CLANNAD')
  expect(fetchVndbData).toHaveBeenCalledTimes(1)
  vi.advanceTimersByTime(1)
  await lookupWork('CLANNAD')
  expect(fetchVndbData).toHaveBeenCalledTimes(2)
})
