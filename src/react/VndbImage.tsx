import { useState } from 'react'
import type { ReactNode } from 'react'
import { DEFAULT_API_CONFIG } from './preferencesDefaults'

// 默认代理失败时只重试一次 VNDB 的公开图片。保留用户自定义代理的访问边界。
export function originalVndbImage(url: string) {
  const proxy = DEFAULT_API_CONFIG.vndbImageProxyUrl
  if (!url.startsWith(proxy)) { return }
  const original = url.slice(proxy.length)
  if (/^https:\/\/t\.vndb\.org\/(ch|cv|sf|st)\/\d+\/\d+\.(jpg|png|webp)$/.test(original)) { return original }
}

export function VndbImage({ src, alt, className, fallback, loading = 'lazy', onSettled }: {
  src: string
  alt: string
  className: string
  fallback?: ReactNode
  loading?: 'lazy' | 'eager'
  onSettled?: () => void
}) {
  const [failed, setFailed] = useState<{ src: string; retry?: string }>()
  const url = failed?.src === src ? failed.retry : src
  if (!url) { return fallback ?? <span className="block p-3 text-sm">{alt}</span> }
  return <img src={url} alt={alt} className={className} loading={loading} onLoad={onSettled} onError={() => {
    const retry = originalVndbImage(url)
    setFailed({ src, retry })
    if (!retry) { onSettled?.() }
  }} />
}
