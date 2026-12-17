import { queryOptions } from '@tanstack/react-query'
import { getVndbApiBaseUrl, getVndbImageProxyUrl } from '@/api/config'
import { fetchVndbData } from '@/api/vndb'
import { queryClient } from './requestCache'

export function workQuery(value: string, field: 'search' | 'id') {
  return queryOptions({
    queryKey: ['vndb', getVndbApiBaseUrl(), getVndbImageProxyUrl(), field, value.trim().toLowerCase()],
    queryFn: async () => {
      const work = await fetchVndbData(value, field)
      if (!work || (field === 'id' && work.id !== value)) { throw new Error('VNDB lookup failed') }
      return work
    },
  })
}

export async function lookupWork(query: string) {
  const options = workQuery(query, 'search')
  const work = await queryClient.fetchQuery(options)
  // 搜索期间用户可能切换数据源，按发起请求时的配置填充详情缓存。
  if (work.id) {
    const [, base, proxy] = options.queryKey
    queryClient.setQueryData(['vndb', base, proxy, 'id', work.id], work)
  }
  return work
}
