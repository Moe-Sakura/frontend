import { useEffect, useRef, useState } from 'react'
import { DEFAULT_API_CONFIG } from './preferencesDefaults'

// 每轮只读取一次最新输入，避免把逐键输入变成图片请求。
export function wallpaperUrls(source: string, name: string, dark: boolean, vertical: boolean) {
  const base = new URL(source || DEFAULT_API_CONFIG.backgroundImageApiUrl, window.location.href)
  if (!['https:', 'http:'].includes(base.protocol)) { return [] }
  base.searchParams.set('t', String(Date.now()))
  const named = new URL(base)
  if (name.trim()) { named.searchParams.set('name', name.trim()) }
  const tailored = new URL(named)
  if (dark) { tailored.searchParams.set('maxbrightness', '0.5') }
  if (vertical) { tailored.searchParams.set('view', 'vertical') }
  return [...new Set([tailored.href, named.href, base.href])]
}

type Wallpaper = { image: HTMLImageElement; filename?: string }

// 随机接口即使 URL 一样也可能返回不同图片。显示与下载必须使用同一份响应。
export async function loadWallpaper(url: string, signal: AbortSignal): Promise<Wallpaper | null> {
  const image = new Image()
  image.alt = ''
  image.fetchPriority = 'low'
  image.decoding = 'async'
  let objectUrl: string | undefined
  try {
    // 自定义图源可能不允许跨域读取，这时只展示原图，供长按或右键保存。
    const response = await fetch(url, { signal, credentials: 'omit', priority: 'low' }).catch(() => null)
    if (signal.aborted || (response && !response.ok)) { return null }
    let filename: string | undefined
    if (response) {
      const blob = await response.blob()
      if (signal.aborted || !blob.size) { return null }
      objectUrl = URL.createObjectURL(blob)
      filename = imageFilename(response.url || url, blob.type)
    }
    image.src = objectUrl ?? url
    await image.decode()
    signal.throwIfAborted()
    return { image, filename }
  } catch {
    if (objectUrl) { URL.revokeObjectURL(objectUrl) }
    return null
  }
}

export function useWallpaper(source: string, query: string, vertical: boolean) {
  const [background, setBackground] = useState<Wallpaper | null>(null)
  const latest = useRef({ query, vertical })
  useEffect(() => { latest.current = { query, vertical } }, [query, vertical])
  useEffect(() => {
    if (background?.filename) {
      const url = background.image.src
      return () => URL.revokeObjectURL(url)
    }
  }, [background])
  useEffect(() => {
    let request: AbortController | undefined
    async function refresh() {
      request?.abort()
      request = new AbortController()
      const { signal } = request
      let urls: string[]
      try {
        urls = wallpaperUrls(source, latest.current.query, document.documentElement.classList.contains('dark'), latest.current.vertical)
      } catch { return }
      for (const url of urls) {
        const next = await loadWallpaper(url, signal)
        if (signal.aborted) {
          if (next?.filename) { URL.revokeObjectURL(next.image.src) }
          return
        }
        if (next) { setBackground(next); return }
      }
    }
    void refresh()
    const timer = window.setInterval(refresh, 30000)
    return () => { window.clearInterval(timer); request?.abort() }
  }, [source])
  return background
}

export function imageFilename(url: string, type: string) {
  const extensions: Record<string, string> = {
    'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/png': 'png', 'image/gif': 'gif',
    'image/webp': 'webp', 'image/avif': 'avif', 'image/bmp': 'bmp', 'image/svg+xml': 'svg',
  }
  let filename = ''
  try { filename = decodeURIComponent(new URL(url).pathname.split('/').pop() ?? '') } catch { /* 使用默认文件名 */ }
  const name = filename.replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|]/g, '').trim().replace(/\s+/g, '_').slice(0, 50)
  return `${name || 'searchgal-background'}.${extensions[type] || 'jpg'}`
}
