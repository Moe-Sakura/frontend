import { useEffect, useState } from 'react'
import { fetchVndbPurchases, normalizeTitle, purchaseTarget } from '@/api/vndbPurchases'
import type { PurchaseCatalog } from '@/api/vndbPurchases'
import type { VndbInfo } from '@/types/vndb'
import type { SearchRequest } from './searchSession'

export function usePurchases(work: VndbInfo | null, request: SearchRequest | null, draft: SearchRequest, baseUrl: string) {
  const id = request?.mode === 'game' && draft.mode === 'game' && normalizeTitle(draft.query) === normalizeTitle(request.query)
    ? purchaseTarget(work, request.query) : undefined
  const [result, setResult] = useState<{ id: string; baseUrl: string; catalog: PurchaseCatalog } | null>(null)

  useEffect(() => {
    setResult(null)
    if (!id) { return }
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 30000)
    // StrictMode 恢复页面时会先挂载、清理再挂载，等本轮清理完成后再发请求。
    queueMicrotask(async () => {
      if (controller.signal.aborted) { return }
      try {
        const catalog = await fetchVndbPurchases(baseUrl, id, controller.signal)
        if (!controller.signal.aborted && catalog.groups.length) { setResult({ id, baseUrl, catalog }) }
      } catch {
        // 发行记录不可用时隐藏两个购买入口，不影响主搜索和作品介绍。
      } finally {
        window.clearTimeout(timeout)
      }
    })
    return () => {
      window.clearTimeout(timeout)
      controller.abort()
    }
  }, [id, baseUrl])

  return result && result.id === id && result.baseUrl === baseUrl ? result.catalog : null
}
