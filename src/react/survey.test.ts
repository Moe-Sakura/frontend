import { afterEach, expect, it, vi } from 'vitest'
import { recordSurveySearch } from './survey'

afterEach(() => { vi.unstubAllGlobals() })

function storage() {
  const values = new Map<string, string>()
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
  })
  return values
}

it('累计完成三次才邀请，之后不再推送，也不需要保留搜索词', () => {
  const values = storage()
  expect([1, 2, 3, 4, 5].map(() => recordSurveySearch(true))).toEqual([false, false, true, false, false])
  expect([...values.values()]).toEqual(['shown'])
})

it('已有的有效搜索只在第一次计入，过期记录不计', () => {
  const values = storage()
  const recent = { query: 'A', mode: 'game', timestamp: Date.now(), resultCount: 0 }
  values.set('searchgal_history', JSON.stringify([recent, { ...recent, timestamp: 0 }]))
  expect(recordSurveySearch(true)).toBe(false)
  values.delete('searchgal_history')
  expect(recordSurveySearch(true)).toBe(true)
  expect(recordSurveySearch(true)).toBe(false)
})

it('关闭通知时只计数，再次开启后下一次完成搜索才邀请', () => {
  storage()
  for (let i = 0; i < 4; i++) { expect(recordSurveySearch(false)).toBe(false) }
  expect(recordSurveySearch(true)).toBe(true)
  expect(recordSurveySearch(true)).toBe(false)
})

it('存储失败时不显示邀请，也不让异常中断搜索', () => {
  vi.stubGlobal('localStorage', { getItem: () => '2', setItem: () => { throw new Error('quota') } })
  expect(recordSurveySearch(true)).toBe(false)
})
