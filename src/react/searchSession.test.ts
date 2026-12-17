import { afterEach, describe, expect, it, vi } from 'vitest'
import { searchGameStream } from '@/api/search'
import { readSearchLocation, writeSearchLocation } from './searchLocation'
import { createSearchSession } from './searchSession'

afterEach(() => { vi.unstubAllGlobals() })

describe('React 搜索协议', () => {
  it.each([['game', '/gal'], ['patch', '/patch']])('未指定节点时 %s 使用环境默认后端', async (mode, endpoint) => {
    const request = vi.fn(async () => new Response('{"done":true}\n'))
    vi.stubGlobal('fetch', request)
    await searchGameStream(new URLSearchParams({ game: '测试', mode }), {})
    const base = import.meta.env.VITE_API_BASE_URL || import.meta.env.VITE_DEFAULT_API_URL || 'https://cf.api.searchgal.top'
    expect(request).toHaveBeenCalledWith(base.replace(/\/+$/, '') + endpoint, expect.objectContaining({ method: 'POST' }))
  })

  it('站点范围变化允许立即重搜，只在部分选择时发送站点字段', async () => {
    const bodies: string[][] = []
    vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
      bodies.push((init.body as FormData).getAll('platforms').map(String))
      return new Response('{"done":true}\n')
    })
    const session = createSearchSession(searchGameStream)
    const input = { query: '测试', mode: 'game' as const, api: '' }
    await session.start(input)
    await session.start({ ...input, sites: ['甲', '乙'] })
    await session.start({ ...input, sites: ['甲', '乙'] })
    await session.start({ ...input, sites: [] })
    await session.start({ ...input, sites: ['乙'] })
    expect(bodies).toEqual([[], ['甲', '乙'], ['乙']])
  })

  it('在 done 前渲染拆成多个字节段的玖黎结果，保留 /patch 表单协议', async () => {
    const encoder = new TextEncoder()
    const { readable, writable } = new TransformStream<Uint8Array>()
    const writer = writable.getWriter()
    const fakeFetch = vi.fn(async () => new Response(readable, {
      headers: { 'Content-Type': 'text/event-stream' },
    }))
    vi.stubGlobal('fetch', fakeFetch)
    const session = createSearchSession(searchGameStream)
    const observed = vi.fn()
    const unsubscribe = session.subscribe(observed)

    const running = session.start({ query: ' 测试 ', mode: 'patch', api: 'https://example.test' })
    expect(fakeFetch).toHaveBeenCalledWith('https://example.test/patch', expect.objectContaining({
      method: 'POST',
      body: expect.any(FormData),
    }))
    const request = vi.mocked(fetch).mock.calls[0]?.[1]
    const body = request?.body
    expect(body instanceof FormData && body.get('game')).toBe('测试')

    const line = JSON.stringify({
      progress: { completed: 1, total: 2 },
      result: { name: '玖黎', items: [{ name: '测试资源', url: 'https://example.test/result' }] },
    })
    const frame = encoder.encode(`${line}\n`)
    const splitAt = encoder.encode(line.split('玖')[0]).length + 1
    await writer.write(encoder.encode('{"total":2}\n'))
    await writer.write(frame.slice(0, splitAt))
    await writer.write(frame.slice(splitAt))
    await vi.waitFor(() => { expect(session.getSnapshot().platforms.has('玖黎')).toBe(true) })
    expect(session.getSnapshot()).toMatchObject({ status: 'loading', progress: { current: 1, total: 2 } })
    expect(observed).toHaveBeenCalled()

    await writer.write(encoder.encode('{"done":true}\n'))
    await writer.close()
    await running
    expect(session.getSnapshot().status).toBe('complete')
    unsubscribe()
  })

  it('离开搜索页后继续接收进度和结果，重新订阅不重发请求', async () => {
    let finish = () => {}
    const stream = vi.fn<typeof searchGameStream>(() => new Promise<void>(resolve => { finish = () => resolve() }))
    const session = createSearchSession(stream)
    const leave = session.subscribe(vi.fn())
    const running = session.start({ query: '测试', mode: 'game', api: '' })
    const callbacks = stream.mock.calls[0]?.[1]
    if (!callbacks) { throw new Error('搜索未启动') }
    leave()
    callbacks.onProgress?.(1, 2)
    callbacks.onPlatformResult?.({ name: '测试平台', color: 'white', error: '', items: [] })
    expect(session.getState().progress.current).toBe(1)
    const onReturn = vi.fn()
    const unsubscribe = session.subscribe(onReturn)
    callbacks.onComplete?.()
    finish()
    await running
    expect(callbacks.signal?.aborted).toBe(false)
    expect(stream).toHaveBeenCalledTimes(1)
    expect(onReturn).toHaveBeenCalled()
    expect(session.getState().platforms.has('测试平台')).toBe(true)
    expect(session.getState().status).toBe('complete')
    unsubscribe()
  })

  it('阻止已经取消的搜索写入新搜索状态', async () => {
    let finishOld = () => {}
    const old = new Promise<void>((resolve) => { finishOld = resolve })
    let finishLatest = () => {}
    const latest = new Promise<void>((resolve) => { finishLatest = resolve })
    const stream = vi.fn<typeof searchGameStream>()
      .mockReturnValueOnce(old)
      .mockReturnValueOnce(latest)
    const session = createSearchSession(stream)

    const first = session.start({ query: '旧搜索', mode: 'game', api: '' })
    const firstCallbacks = stream.mock.calls[0]?.[1]
    const second = session.start({ query: '新搜索', mode: 'game', api: '' })
    expect(firstCallbacks?.signal?.aborted).toBe(true)
    firstCallbacks?.onError?.('[ERR_ABORTED] 请求已取消')
    firstCallbacks?.onTotal?.(5)
    firstCallbacks?.onComplete?.()
    finishOld()
    await first

    expect(session.getSnapshot()).toMatchObject({
      request: { query: '新搜索' }, status: 'loading', progress: { current: 0, total: 0 }, error: '',
    })
    stream.mock.calls[1]?.[1].onComplete?.()
    finishLatest()
    await second
    expect(session.getSnapshot().status).toBe('complete')
  })

  it('兼容现有分享参数编码，并保留其他查询参数', () => {
    const input = new URLSearchParams('mode=patch&ref=site')
    const draft = { query: '命运石之门 + 100%', mode: 'patch', api: 'https://example.test' } as const
    const updated = writeSearchLocation(input, draft)
    expect(updated.get('s')).toBe(encodeURIComponent(draft.query))
    expect(updated.get('ref')).toBe('site')
    expect(readSearchLocation(updated)).toEqual(draft)
  })
})

describe('搜索触发与重试', () => {
  const request = { query: 'Alpha', mode: 'game', api: '' } as const

  it('进行中和完成后短时间内合并同一请求，更换作品立即发新请求', async () => {
    const stream = vi.fn<typeof searchGameStream>(async (_params, callbacks) => {
      await Promise.resolve()
      callbacks.onComplete?.()
    })
    const session = createSearchSession(stream)
    const first = session.start(request)
    const running = session.getSnapshot()
    const duplicate = session.start({ ...request, query: ' Alpha ' })
    expect(session.getSnapshot()).toBe(running)
    await Promise.all([first, duplicate])
    await session.start(request)
    expect(stream).toHaveBeenCalledTimes(1)
    await session.start({ ...request, query: 'Beta' })
    expect(session.getSnapshot().generation).toBe(2)
    expect(stream).toHaveBeenCalledTimes(2)
  })

  it('允许立即重试失败请求，切换后端时使用新节点', async () => {
    const stream = vi.fn<typeof searchGameStream>(async (_params, callbacks) => { callbacks.onError?.('[503] offline') })
    const session = createSearchSession(stream)
    await session.start(request)
    await session.start(request)
    await session.start({ ...request, api: 'https://example.test' })
    expect(stream).toHaveBeenCalledTimes(3)
    expect(stream.mock.calls[2]?.[0].get('api')).toBe('https://example.test')
    session.cancel()
    expect(session.getSnapshot().error).toBe('')
  })
})
