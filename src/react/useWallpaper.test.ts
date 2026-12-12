import { afterEach, expect, test, vi } from 'vitest'
import { imageFilename, wallpaperUrls } from './useWallpaper'

afterEach(() => { vi.unstubAllGlobals() })

test('背景图逐步减少附加参数，保留用户提供的 API 查询参数', () => {
  vi.stubGlobal('window', { location: { href: 'https://example.test/' } })
  const urls = wallpaperUrls('/image?category=vn', ' Alpha & Beta ', true, true)
  const params = urls.map((url) => new URL(url).searchParams)
  expect(params.every((p) => p.get('category') === 'vn' && p.has('t'))).toBe(true)
  expect(params.map((p) => [p.get('name'), p.get('maxbrightness'), p.get('view')])).toEqual([
    ['Alpha & Beta', '0.5', 'vertical'], ['Alpha & Beta', null, null], [null, null, null],
  ])
  expect(wallpaperUrls('/image', '', false, false)).toHaveLength(1)
  expect(wallpaperUrls('data:text/plain,hello', 'A', true, true)).toEqual([])
})

test('使用重定向后的文件名，按图片类型修正扩展名', () => {
  expect(imageFilename('https://example.test/My%20VN.jpg?raw=1', 'image/avif')).toBe('My_VN.avif')
  expect(imageFilename('https://example.test/', 'image/webp')).toBe('searchgal-background.webp')
})
