// 只保留本页最近的请求。面板关闭时允许已发出的请求完成，重开时复用同一 Promise。
export function createRequestCache<T>(capacity = 50, ttl = 30 * 60 * 1000) {
  const entries = new Map<string, { expires: number; promise: Promise<T> }>()

  function peek(key: string) {
    const current = entries.get(key)
    if (!current) { return }
    if (current.expires > Date.now()) { return current.promise }
    entries.delete(key)
  }

  function load(key: string, fetchValue: () => Promise<T>, keep: (value: T) => boolean = () => true) {
    const cached = peek(key)
    if (cached) { return cached }
    const promise = fetchValue()
    if (entries.size >= capacity) {
      const oldest = entries.keys().next()
      if (!oldest.done) { entries.delete(oldest.value) }
    }
    entries.set(key, { expires: Date.now() + ttl, promise })
    function discard() {
      if (entries.get(key)?.promise === promise) { entries.delete(key) }
    }
    void promise.then((value) => { if (!keep(value)) { discard() } }, discard)
    return promise
  }

  return { load, peek }
}
