import type { SearchRequest } from './searchSession'

const storageKey = 'searchgal_search_draft'

export function readSearchDraft(): SearchRequest | null {
  try {
    const stored = sessionStorage.getItem(storageKey)
    if (!stored) { return null }
    const draft: Partial<SearchRequest> | null = JSON.parse(stored)
    if (typeof draft?.query === 'string' && typeof draft.api === 'string'
      && (draft.mode === 'game' || draft.mode === 'patch')) {
      return { query: draft.query, api: draft.api, mode: draft.mode }
    }
  } catch {
    // 搜索仍可使用当前页面的状态。
  }
  return null
}

export function saveSearchDraft(draft: SearchRequest) {
  try {
    sessionStorage.setItem(storageKey, JSON.stringify(draft))
  } catch {
    // 搜索仍可使用当前页面的状态。
  }
}
