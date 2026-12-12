import { afterEach, expect, test, vi } from 'vitest'
import { createRequestCache } from './requestCache'

afterEach(() => { vi.useRealTimers() })

test('读取译文不会触发翻译，关闭面板后共享进行中的请求', async () => {
  const cache = createRequestCache<string>()
  const fetchValue = vi.fn(async () => '译文')
  expect(cache.peek('A')).toBeUndefined()
  const pending = cache.load('A', fetchValue)
  expect(cache.peek('A')).toBe(pending)
  expect(cache.load('A', fetchValue)).toBe(pending)
  expect(await pending).toBe('译文')
  expect(cache.peek('B')).toBeUndefined()
  expect(fetchValue).toHaveBeenCalledTimes(1)
})

test('不缓存失败请求或无效结果，允许再次尝试', async () => {
  const cache = createRequestCache<string | null>()
  await expect(cache.load('A', async () => { throw new Error('offline') })).rejects.toThrow('offline')
  expect(cache.peek('A')).toBeUndefined()
  await cache.load('A', async () => null, Boolean)
  expect(cache.peek('A')).toBeUndefined()
  expect(await cache.load('A', async () => 'ok')).toBe('ok')
})

test('限制缓存容量并在 30 分钟后过期', async () => {
  vi.useFakeTimers()
  const cache = createRequestCache<string>(2)
  for (const key of ['A', 'B', 'C']) { await cache.load(key, async () => key) }
  expect(cache.peek('A')).toBeUndefined()
  vi.advanceTimersByTime(30 * 60 * 1000 - 1)
  expect(await cache.peek('B')).toBe('B')
  vi.advanceTimersByTime(1)
  expect(cache.peek('B')).toBeUndefined()
})
