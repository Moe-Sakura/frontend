import { useCallback, useEffect, useRef, useState } from 'react'
import { useStore } from 'zustand'
import { searchGameStream } from '@/api/search'
import { playCaution } from '@/composables/useSound'
import type { VndbInfo } from '@/types/vndb'
import { loadSearchState, saveSearchState } from '@/utils/persistence'
import type { UserSettings } from './preferencesDefaults'
import { createResultFilters } from './Results'
import { readSearchDraft, saveSearchDraft } from './searchDraft'
import { createSearchSession, type SearchMode, type SearchRequest } from './searchSession'

function restoreSearch(mode: SearchMode, api: string, incoming: SearchRequest | null) {
  const saved = loadSearchState(mode)
  const draft = incoming?.mode === mode ? incoming : readSearchDraft(mode) ?? {
    mode, query: saved?.searchQuery ?? '', api: saved?.customApi ?? api,
  }
  const restore = saved && draft.query.trim() === saved.searchQuery && draft.api === saved.customApi
  const session = createSearchSession(searchGameStream, restore ? {
    request: { query: saved.searchQuery, mode, api: saved.customApi },
    status: 'complete',
    progress: { current: 0, total: 0 },
    platforms: new Map(saved.platformResults),
    error: '',
  } : undefined)
  return { draft, session, work: restore && mode === 'game' ? saved.vndbInfo : null }
}

// 两个实例都挂在常驻布局上。切换路由不取消请求，后台完成的结果照常入库。
export function useModeSearch(mode: SearchMode, settings: UserSettings, incoming: SearchRequest | null,
  onComplete: (request: SearchRequest, resultCount: number) => boolean) {
  const [initial] = useState(() => restoreSearch(mode, settings.customApi, incoming))
  const { session } = initial
  const state = useStore(session)
  const [filters] = useState(createResultFilters)
  const [draft, setDraft] = useState(initial.draft)
  const [work, setWork] = useState<VndbInfo | null>(initial.work)
  const [surveyOpen, setSurveyOpen] = useState(false)
  const recorded = useRef(0)

  const updateDraft = useCallback((next: SearchRequest) => {
    if (next.mode !== mode) { return }
    setDraft(next)
    saveSearchDraft(next)
  }, [mode])

  const changeApi = useCallback((api: string, previous?: string) => {
    const matches = (value: string) => previous === undefined || value.trim() === previous
    setDraft(value => matches(value.api) ? { ...value, api } : value)
    const current = readSearchDraft(mode)
    if (current && matches(current.api)) { saveSearchDraft({ ...current, api }) }
    const saved = loadSearchState(mode)
    if (saved && matches(saved.customApi) && saved.customApi !== api) { saveSearchState({ ...saved, customApi: api }) }
  }, [mode])

  useEffect(() => () => { session.cancel() }, [session])
  useEffect(() => {
    if (state.status === 'error') { playCaution() }
  }, [state.status])

  useEffect(() => {
    const { request, generation, status, platforms } = state
    // 第 0 代来自存档。恢复页面、切换模式和 VNDB 晚到都不重复计数。
    if (!request || !generation || status !== 'complete') { return }
    if (recorded.current !== generation) {
      recorded.current = generation
      const count = Array.from(platforms.values()).reduce((sum, platform) => sum + platform.items.length, 0)
      setSurveyOpen(onComplete(request, count))
    }
    saveSearchState({
      searchQuery: request.query,
      searchMode: mode,
      customApi: request.api,
      platformResults: Array.from(platforms, ([name, data]) => [name, { ...data, displayedCount: settings.resultsPerPage }]),
      vndbInfo: work,
    })
  }, [mode, state, settings.resultsPerPage, work, onComplete])

  function start(input: SearchRequest) {
    if (input.mode !== mode || !input.query.trim()) { return null }
    const previous = session.getSnapshot()
    void session.start(input)
    const started = session.getSnapshot()
    if (previous === started) { return null }
    setSurveyOpen(false)
    filters.setState(filters.getInitialState(), true)
    setWork(null)
    return started.request
  }

  return { session, state, draft, updateDraft, changeApi, start, work, setWork, filters, surveyOpen, setSurveyOpen }
}
