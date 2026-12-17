import { createStore } from 'zustand/vanilla'
import { m } from '@/paraglide/messages.js'
import type { SearchStreamOptions } from '@/api/search'
import type { PlatformResult } from '@/types/vndb'

export type SearchMode = 'game' | 'patch'

export interface SearchRequest {
  query: string
  mode: SearchMode
  api: string
  sites?: string[]
}

export interface SearchSnapshot {
  generation: number
  request: SearchRequest | null
  status: 'idle' | 'loading' | 'complete' | 'error'
  progress: { current: number; total: number }
  platforms: ReadonlyMap<string, PlatformResult>
  error: string
}

type SearchStream = (params: URLSearchParams, options: SearchStreamOptions) => Promise<void>

export function createSearchSession(stream: SearchStream, initial?: Omit<SearchSnapshot, 'generation'>) {
  const store = createStore<SearchSnapshot>(() => initial ? { ...initial, generation: 0 } : {
    generation: 0,
    request: null,
    status: 'idle',
    progress: { current: 0, total: 0 },
    platforms: new Map(),
    error: '',
  })
  let startedAt = 0
  let current: AbortController | undefined
  function invalidate() {
    const previous = current
    current = undefined
    previous?.abort()
  }

  async function start(input: SearchRequest) {
    const request = { ...input, query: input.query.trim(), api: input.api.trim() }
    if (!request.query || request.sites?.length === 0) { return }

    const snapshot = store.getState()
    const previous = snapshot.request
    const now = Date.now()
    if (previous && previous.query === request.query && previous.mode === request.mode && previous.api === request.api
      && JSON.stringify(previous.sites) === JSON.stringify(request.sites)
      && (snapshot.status === 'loading' || (snapshot.status === 'complete' && now - startedAt < 800))) { return }
    startedAt = now
    invalidate()
    const controller = new AbortController()
    current = controller
    store.setState({
      generation: snapshot.generation + 1,
      request,
      status: 'loading',
      progress: { current: 0, total: 0 },
      platforms: new Map(),
      error: '',
    })

    const params = new URLSearchParams({ game: request.query, mode: request.mode })
    if (request.api) { params.set('api', request.api) }
    for (const site of request.sites ?? []) { params.append('platforms', site) }

    const update = (value: Partial<SearchSnapshot>) => {
      if (current === controller) { store.setState(value) }
    }
    const fail = (error: string) => {
      if (store.getState().status === 'loading') { update({ status: 'error', error }) }
    }

    try {
      await stream(params, {
        signal: controller.signal,
        onTotal: (total) => { update({ progress: { current: 0, total } }) },
        onProgress: (count, total) => { update({ progress: { current: count, total } }) },
        onPlatformResult: (result) => {
          if (current !== controller) { return }
          const platforms = new Map(store.getState().platforms)
          platforms.set(result.name, result)
          store.setState({ platforms })
        },
        onComplete: () => { update({ status: 'complete' }) },
        onError: fail,
      })
      fail(m.stream_closed())
    } catch (error) {
      fail(error instanceof Error ? error.message : m.search_failed())
    } finally {
      if (current === controller) { current = undefined }
    }
  }

  function cancel() {
    invalidate()
    const { status } = store.getState()
    if (status === 'loading' || status === 'error') { store.setState({ status: 'idle', error: '' }) }
  }

  return {
    getState: store.getState,
    getInitialState: store.getInitialState,
    getSnapshot: store.getState,
    subscribe: store.subscribe,
    start,
    cancel,
  }
}
