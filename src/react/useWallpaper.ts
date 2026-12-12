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

export function useWallpaper(source: string, query: string, vertical: boolean) {
  const [background, setBackground] = useState('')
  const latest = useRef({ query, vertical })
  useEffect(() => { latest.current = { query, vertical } }, [query, vertical])
  useEffect(() => {
    let image: HTMLImageElement | null = null
    function detach() {
      if (image) { image.onload = null; image.onerror = null }
    }
    function refresh() {
      detach()
      let urls: string[]
      try {
        urls = wallpaperUrls(source, latest.current.query, document.documentElement.classList.contains('dark'), latest.current.vertical)
      } catch { return }
      const next = () => {
        const url = urls.shift()
        if (!url) { return }
        image = new Image()
        image.fetchPriority = 'low'
        image.decoding = 'async'
        image.onload = () => setBackground(url)
        image.onerror = next
        image.src = url
      }
      next()
    }
    refresh()
    const timer = window.setInterval(refresh, 30000)
    return () => { window.clearInterval(timer); detach() }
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
