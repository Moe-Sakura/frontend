import { m } from '@/paraglide/messages.js'
import { API_CONFIG } from '@/config/env'
/**
 * 搜索 API
 * 处理 Galgame 聚合搜索功能
 * 
 * 重构说明：
 * - 配置函数已移至 ./config.ts
 * - VNDB API 已移至 ./vndb.ts
 * - 翻译 API 已移至 ./translate.ts
 * - 此文件保留搜索功能和向后兼容的重新导出
 */

import type { PlatformResult, VndbApiItem } from '@/types/vndb'

export function httpSearchMessage(status: number) {
  const statusMessages: Record<number, string> = {
    400: m.bad_request(),
    401: m.unauthorized(),
    403: m.forbidden(),
    404: m.endpoint_missing(),
    405: m.method_not_allowed(),
    408: m.request_timeout(),
    429: m.too_many_requests(),
    500: m.internal_error(),
    502: m.bad_gateway(),
    503: m.service_unavailable(),
    504: m.gateway_timeout(),
  }
  return statusMessages[status] || m.request_failed()
}

// ============================================
// 向后兼容：重新导出其他模块的函数和类型
// ============================================

export {
  getVndbApiBaseUrl,
  getAiTranslateApiUrl,
  getAiTranslateApiKey,
  getAiTranslateModel,
  getVndbImageProxyUrl,
  getVideoParseApiUrl,
} from './config'

export {
  ENABLE_VNDB_IMAGE_PROXY,
  fetchVndbData,
  fetchVndbCharacters,
  fetchVndbQuotes,
  fetchGameVideoUrl,
} from './vndb'

export {
  translateText,
  translateAllContent,
} from './translate'

export type {
  VndbInfo,
  VndbCharacter,
  VndbQuote,
  VndbTag,
  VndbVoiceActor,
  VndbDeveloper,
  VndbRelation,
  VndbExtLink,
  PlatformResult,
  VideoParseResult,
  TranslateMode,
  TranslateAllResult,
} from '@/types/vndb'

// ============================================
// 搜索 API
// ============================================

/**
 * 搜索游戏（流式处理）
 * 根据 Cloudflare Workers API 文档: https://github.com/Moe-Sakura/SearchGal
 *
 * API 端点:
 * - POST /gal - 搜索游戏资源
 * - POST /patch - 搜索补丁资源
 *
 * 请求格式: multipart/form-data
 * 表单字段: game (string)，可选 platforms（每个站点重复传一个同名字段）
 *
 * 响应格式: text/event-stream (SSE)
 * - {"total": 33} - 总平台数
 * - {"progress": {"completed": 1, "total": 33}} - 进度更新
 * - {"progress": {...}, "result": {...}} - 平台结果
 * - {"done": true} - 完成标记
 */
export interface SearchStreamOptions {
  onTotal?: (total: number) => void
  onProgress?: (current: number, total: number) => void
  onPlatformResult?: (data: PlatformResult) => void
  onComplete?: () => void
  onError?: (error: string) => void
  /** 外部取消信号，调用 .abort() 即可中止搜索 */
  signal?: AbortSignal
  /** 整体超时（毫秒），默认 60 000；传 0 关闭 */
  timeoutMs?: number
}

export async function searchGameStream(
  searchParams: URLSearchParams,
  callbacks: SearchStreamOptions,
) {
  // 合并外部 signal 与内部超时：任一触发都会取消
  const internalCtrl = new AbortController()
  const timeoutMs = callbacks.timeoutMs ?? 60_000
  const timeoutId = timeoutMs > 0
    ? setTimeout(() => { internalCtrl.abort(new DOMException('Timeout', 'TimeoutError')) }, timeoutMs)
    : null
  const externalAbortHandler = () => { internalCtrl.abort(callbacks.signal?.reason) }
  callbacks.signal?.addEventListener('abort', externalAbortHandler, { once: true })

  try {
    const apiUrl = searchParams.get('api') || API_CONFIG.defaultApiUrl
    const gameName = searchParams.get('game')
    const searchMode = searchParams.get('mode') || 'game'

    if (!gameName) {
      throw new Error(m.empty_game_name())
    }

    const formData = new FormData()
    formData.append('game', gameName)
    for (const site of searchParams.getAll('platforms')) { formData.append('platforms', site) }

    const endpoint = searchMode === 'patch' ? '/patch' : '/gal'

    const response = await fetch(`${apiUrl}${endpoint}`, {
      method: 'POST',
      body: formData,
      mode: 'cors',
      credentials: 'omit',
      signal: internalCtrl.signal,
    }).catch((err) => {
      const errorName = err?.name || 'NetworkError'
      const errorMessage = err?.message || ''

      if (errorName === 'TimeoutError') {
        throw new Error(`[ERR_TIMEOUT] ${m.search_timeout_slow()}`)
      }
      if (errorName === 'AbortError') {
        throw new Error(`[ERR_ABORTED] ${m.request_cancelled()}`)
      }
      if (errorMessage.includes('Failed to fetch') || errorName === 'TypeError') {
        throw new Error(`[ERR_NETWORK] ${m.connect_api_failed({ api: apiUrl })}`)
      }

      throw new Error(`[ERR_NETWORK] ${m.network_failed({ detail: errorMessage || m.unknown_error() })}`)
    })

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}))
      const message = errorData.error || httpSearchMessage(response.status)
      throw new Error(`[${response.status}] ${message}`)
    }

    const reader = response.body?.getReader()
    const decoder = new TextDecoder()

    if (!reader) {
      throw new Error(m.stream_unavailable())
    }

    let buffer = ''
    let totalCount = 0

    while (true) {
      const { done, value } = await reader.read()

      if (done) {break}

      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''

      for (const line of lines) {
        if (!line.trim()) {continue}

        try {
          const data = JSON.parse(line)

          if (data.total !== undefined) {
            totalCount = data.total
            callbacks.onTotal?.(totalCount)
          } else if (data.progress && data.result) {
            callbacks.onProgress?.(data.progress.completed, data.progress.total)

            const items = data.result.items.map((item: VndbApiItem) => ({
              platform: data.result.name,
              title: item.name,
              url: item.url,
              tags: data.result.tags || [],
            }))

            let platformUrl = data.result.url || data.result.website || ''

            if (!platformUrl && items.length > 0 && items[0].url) {
              try {
                const firstUrl = new URL(items[0].url)
                platformUrl = `${firstUrl.protocol}//${firstUrl.host}`
              } catch {
                // URL解析失败，保持为空
              }
            }

            const platformResult: PlatformResult = {
              name: data.result.name,
              color: data.result.color || 'white',
              url: platformUrl,
              items: items,
              error: data.result.error || '',
            }

            callbacks.onPlatformResult?.(platformResult)
          } else if (data.progress && !data.result) {
            callbacks.onProgress?.(data.progress.completed, data.progress.total)
          } else if (data.done === true) {
            callbacks.onComplete?.()
          }
        } catch (err) {
          // 单行 JSON 解析失败不影响整流，仅记录
          console.warn('[SearchStream] 跳过无法解析的 SSE 行:', line, err)
        }
      }
    }
  } catch (error) {
    // 静默处理用户主动取消
    if (error instanceof DOMException && error.name === 'AbortError') {
      callbacks.onError?.(`[ERR_ABORTED] ${m.request_cancelled()}`)
    } else {
      callbacks.onError?.(error instanceof Error ? error.message : '搜索失败')
    }
  } finally {
    if (timeoutId !== null) {clearTimeout(timeoutId)}
    callbacks.signal?.removeEventListener('abort', externalAbortHandler)
  }
}
