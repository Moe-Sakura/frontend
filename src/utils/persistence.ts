/**
 * 状态持久化工具
 * 用于保存和恢复搜索状态到 localStorage
 */

import type { PlatformData, VndbInfo } from '@/types/vndb'

const STORAGE_KEY = 'searchgal_state'
const STORAGE_VERSION = '1.0'

export interface SearchState {
  version: string
  timestamp: number
  searchQuery: string
  searchMode: 'game' | 'patch'
  customApi: string
  platformResults: [string, PlatformData][]
  vndbInfo: VndbInfo | null
  // 输入状态
  inputQuery?: string
  inputMode?: 'game' | 'patch'
  inputApi?: string
}

export interface SearchHistory {
  query: string
  mode: 'game' | 'patch'
  timestamp: number
  resultCount: number
}

/**
 * 保存搜索状态到 localStorage
 */
export function saveSearchState(state: Omit<SearchState, 'version' | 'timestamp'>): void {
  try {
    const stateToSave: SearchState = {
      version: STORAGE_VERSION,
      timestamp: Date.now(),
      ...state,
    }

    localStorage.setItem(`${STORAGE_KEY}:${state.searchMode}`, JSON.stringify(stateToSave))
  } catch {
    // localStorage 可能已满或被禁用，静默处理
  }
}

/**
 * 从 localStorage 恢复搜索状态
 */
export function loadSearchState(mode: SearchState['searchMode']): SearchState | null {
  try {
    // 旧版共用一个键，只允许匹配的模式读取，避免首次切换串到另一页。
    const stored = localStorage.getItem(`${STORAGE_KEY}:${mode}`) ?? localStorage.getItem(STORAGE_KEY)
    if (!stored) { return null }
    const state: SearchState = JSON.parse(stored)
    if (state.version !== STORAGE_VERSION || state.searchMode !== mode
      || !Number.isFinite(state.timestamp) || Date.now() - state.timestamp > 7 * 24 * 60 * 60 * 1000
      || typeof state.searchQuery !== 'string' || typeof state.customApi !== 'string'
      || !Array.isArray(state.platformResults)) { return null }
    return state
  } catch {
    return null
  }
}

/**
 * 清除保存的搜索状态
 */
export function clearSearchState(): void {
  try {
    for (const key of [STORAGE_KEY, `${STORAGE_KEY}:game`, `${STORAGE_KEY}:patch`]) {
      localStorage.removeItem(key)
    }
  } catch {
    // 静默处理
  }
}

/**
 * 保存搜索历史
 */
export function saveSearchHistory(history: SearchHistory): void {
  try {
    const HISTORY_KEY = 'searchgal_history'
    const stored = localStorage.getItem(HISTORY_KEY)
    let historyList: SearchHistory[] = stored ? JSON.parse(stored) : []
    
    // 移除重复的搜索（相同 query 和 mode）
    historyList = historyList.filter(
      item => !(item.query === history.query && item.mode === history.mode),
    )
    
    // 添加新搜索到开头
    historyList.unshift(history)
    
    localStorage.setItem(HISTORY_KEY, JSON.stringify(historyList))
  } catch {
    // 静默处理
  }
}

/**
 * 获取搜索历史
 */
export function loadSearchHistory(): SearchHistory[] {
  try {
    const HISTORY_KEY = 'searchgal_history'
    const stored = localStorage.getItem(HISTORY_KEY)
    if (!stored) {return []}
    
    const historyList: SearchHistory[] = JSON.parse(stored)
    
    // 过滤过期的历史（30天）
    const MAX_AGE = 30 * 24 * 60 * 60 * 1000
    const now = Date.now()
    return historyList.filter(item => now - item.timestamp < MAX_AGE)
  } catch {
    return []
  }
}

/**
 * 清除搜索历史
 */
export function clearSearchHistory(): void {
  try {
    const HISTORY_KEY = 'searchgal_history'
    localStorage.removeItem(HISTORY_KEY)
  } catch {
    // 静默处理
  }
}

/**
 * 覆盖保存整个搜索历史列表
 */
export function saveAllSearchHistory(historyList: SearchHistory[]): void {
  try {
    const HISTORY_KEY = 'searchgal_history'
    localStorage.setItem(HISTORY_KEY, JSON.stringify(historyList))
  } catch {
    // 静默处理
  }
}

/**
 * 获取 localStorage 使用情况
 */
export function getStorageInfo(): { used: number; total: number; percentage: number } {
  try {
    let used = 0
    for (const key of Object.keys(localStorage)) {
      const value = localStorage.getItem(key)
      if (value !== null) { used += value.length + key.length }
    }
    
    // 大多数浏览器 localStorage 限制为 5-10MB
    const total = 5 * 1024 * 1024 // 假设 5MB
    const percentage = (used / total) * 100
    
    return { used, total, percentage }
  } catch {
    return { used: 0, total: 0, percentage: 0 }
  }
}

