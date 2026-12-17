import { skipToken, useQuery } from '@tanstack/react-query'
import { minute } from './requestCache'
import { fetchVndbPurchases, normalizeTitle, purchaseTarget } from '@/api/vndbPurchases'
import type { VndbInfo } from '@/types/vndb'
import type { SearchRequest } from './searchSession'

export function usePurchases(work: VndbInfo | null, request: SearchRequest | null, draft: SearchRequest, baseUrl: string) {
  const id = request?.mode === 'game' && draft.mode === 'game' && normalizeTitle(draft.query) === normalizeTitle(request.query)
    ? purchaseTarget(work, request.query) : undefined
  const { data } = useCatalog(id, baseUrl)
  return data?.groups.length ? data : null
}

export function useCatalog(id: string | undefined, baseUrl: string) {
  return useQuery({
    queryKey: ['purchases', baseUrl, id],
    staleTime: 10 * minute,
    queryFn: id ? () => fetchVndbPurchases(baseUrl, id, AbortSignal.timeout(30_000)) : skipToken,
  })
}
