import type { SearchMode, SearchRequest } from './searchSession'

const storageKey = 'searchgal_search_draft'

export function readSearchDraft(mode: SearchMode): SearchRequest | null {
  try {
    const stored = sessionStorage.getItem(`${storageKey}:${mode}`) ?? sessionStorage.getItem(storageKey)
    if (!stored) { return null }
    const draft: Partial<SearchRequest> | null = JSON.parse(stored)
    if (typeof draft?.query === 'string' && typeof draft.api === 'string'
      && draft.mode === mode) {
      return { query: draft.query, api: draft.api, mode: draft.mode }
    }
  } catch {
    // 搜索仍可使用当前页面的状态。
  }
  return null
}

export function saveSearchDraft(draft: SearchRequest) {
  try {
    sessionStorage.setItem(`${storageKey}:${draft.mode}`, JSON.stringify(draft))
  } catch {
    // 搜索仍可使用当前页面的状态。
  }
}
