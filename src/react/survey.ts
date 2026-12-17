import { loadSearchHistory } from '@/utils/persistence'

const surveyId = 'YvQvmfx'
export const surveyUrl = `https://v.wjx.cn/vm/${surveyId}.aspx#`
const key = `sg:survey:${surveyId}`
const threshold = 3

// 每次搜索完成时调用一次。历史会去重、过期，只在首次计数时用它补上已知次数。
export function recordSurveySearch(notifications: boolean): boolean {
  try {
    const stored = localStorage.getItem(key)
    if (stored === 'shown') { return false }
    const previous = stored === null ? loadSearchHistory().length : Number(stored)
    if (!Number.isSafeInteger(previous) || previous < 0) { return false }
    const count = Math.min(threshold, previous + 1)
    const invite = notifications && count === threshold
    localStorage.setItem(key, invite ? 'shown' : String(count))
    return invite
  } catch {
    // 无法持久化时不打扰用户，搜索本身照常进行。
    return false
  }
}
