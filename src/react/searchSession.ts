import { m } from '@/paraglide/messages.js'
import type { SearchStreamOptions } from '@/api/search'
import type { PlatformResult } from '@/types/vndb'

export type SearchMode = 'game' | 'patch'

export interface SearchRequest {
  query: string
  mode: SearchMode
  api: string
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
  let snapshot: SearchSnapshot = initial ? { ...initial, generation: 0 } : {
    generation: 0,
    request: null,
    status: 'idle',
    progress: { current: 0, total: 0 },
    platforms: new Map(),
    error: '',
  }
  let startedAt = 0
  let current: AbortController | undefined
  const listeners = new Set<() => void>()

  function publish(update: Partial<SearchSnapshot>) {
    snapshot = { ...snapshot, ...update }
    for (const listener of listeners) { listener() }
  }

  function invalidate() {
    const previous = current
    current = undefined
    previous?.abort()
  }

  async function start(input: SearchRequest) {
    const request = { ...input, query: input.query.trim(), api: input.api.trim() }
    if (!request.query) { return }

    const previous = snapshot.request
    const now = Date.now()
    if (previous && previous.query === request.query && previous.mode === request.mode && previous.api === request.api
      && (snapshot.status === 'loading' || (snapshot.status === 'complete' && now - startedAt < 800))) { return }
    startedAt = now
    invalidate()
    const controller = new AbortController()
    current = controller
    publish({
      generation: snapshot.generation + 1,
      request,
      status: 'loading',
      progress: { current: 0, total: 0 },
      platforms: new Map(),
      error: '',
    })

    const params = new URLSearchParams({ game: request.query, mode: request.mode })
    if (request.api) { params.set('api', request.api) }

    const update = (value: Partial<SearchSnapshot>) => {
      if (current === controller) { publish(value) }
    }
    const fail = (error: string) => {
      if (snapshot.status === 'loading') { update({ status: 'error', error }) }
    }

    try {
      await stream(params, {
        signal: controller.signal,
        onTotal: (total) => { update({ progress: { current: 0, total } }) },
        onProgress: (count, total) => { update({ progress: { current: count, total } }) },
        onPlatformResult: (result) => {
          if (current !== controller) { return }
          const platforms = new Map(snapshot.platforms)
          platforms.set(result.name, result)
          publish({ platforms })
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
    if (snapshot.status === 'loading' || snapshot.status === 'error') { publish({ status: 'idle', error: '' }) }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    start,
    cancel,
  }
}
