import { QueryClient } from '@tanstack/react-query'

export const minute = 60_000
export const hour = 60 * minute

// 缓存只在当前应用实例中共享。切回网页时不自动重打第三方 API。
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30 * minute,
      gcTime: hour,
      retry: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    },
  },
})
