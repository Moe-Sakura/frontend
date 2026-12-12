import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { expect, test, vi } from 'vitest'

const script = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8')
const scope = 'https://www.searchgal.top/'

function workerWithCaches(initialNames, { failOnce = false } = {}) {
  const names = new Set(initialNames)
  const handlers = new Map()
  const unregister = vi.fn(async () => true)
  const skipWaiting = vi.fn(async () => {})
  const warn = vi.fn()
  const remove = vi.fn(async (name) => {
    if (failOnce) {
      failOnce = false
      throw new Error('temporary Cache Storage failure')
    }
    return names.delete(name)
  })
  runInNewContext(script, {
    caches: { keys: async () => [...names], delete: remove },
    console: { warn },
    self: {
      registration: { scope, unregister },
      skipWaiting,
      addEventListener: (event, handler) => handlers.set(event, handler),
    },
  })

  async function emit(event, data) {
    let work
    handlers.get(event)?.({ data, waitUntil: (promise) => { work = promise } })
    await work
  }

  return { names, handlers, unregister, skipWaiting, warn, emit }
}

test('retires the old worker without intercepting requests or deleting other caches', async () => {
  const kept = [`workbox-precache-v2-${scope}other/`, 'unrelated-cache', 'searchgal-settings']
  const datedCache = `searchgal-cache-${Date.UTC(2025, 11, 20).toString(36)}-a1b2c3d`
  const worker = workerWithCaches([
    `workbox-precache-v2-${scope}`, 'html-shell', 'local-fonts', 'api-cache',
    'searchgal-v1-static', datedCache, ...kept,
  ])

  expect(worker.handlers.has('fetch')).toBe(false)
  await worker.emit('install')
  expect(worker.skipWaiting).toHaveBeenCalledOnce()
  await worker.emit('activate')
  expect([...worker.names]).toEqual(kept)
  expect(worker.unregister).toHaveBeenCalledOnce()
})

test('keeps the retirement registration if cleanup fails and retries on the next visit', async () => {
  const worker = workerWithCaches(['html-shell', 'unrelated-cache'], { failOnce: true })
  await worker.emit('activate')
  expect(worker.unregister).not.toHaveBeenCalled()
  expect(worker.warn).toHaveBeenCalledOnce()

  await worker.emit('message', { type: 'SEARCHGAL_RETIRE_SW' })
  expect([...worker.names]).toEqual(['unrelated-cache'])
  expect(worker.unregister).toHaveBeenCalledOnce()
})
