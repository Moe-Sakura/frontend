import { afterEach, expect, test, vi } from 'vitest'
import { imageFilename, loadWallpaper, wallpaperUrls } from './useWallpaper'

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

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

function mockImage(decode = async () => {}) {
  vi.stubGlobal('Image', class { decode = decode })
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:current')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
}

test('显示和下载共用随机图源的一次响应', async () => {
  mockImage()
  const fetchImage = vi.fn(async () => new Response('image', { headers: { 'Content-Type': 'image/webp' } }))
  vi.stubGlobal('fetch', fetchImage)
  const result = await loadWallpaper('https://example.test/current.jpg', new AbortController().signal)
  expect(result?.image.src).toBe('blob:current')
  expect(result?.filename).toBe('current.webp')
  expect(fetchImage).toHaveBeenCalledTimes(1)
})

test('跨域读取失败时保留原图用于手动保存', async () => {
  mockImage()
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('CORS')))
  const result = await loadWallpaper('https://example.test/image', new AbortController().signal)
  expect(result?.image.src).toBe('https://example.test/image')
  expect(result?.filename).toBeUndefined()
})

test('轮换中取消时丢弃并释放临时地址', async () => {
  const controller = new AbortController()
  mockImage(async () => { controller.abort() })
  vi.stubGlobal('fetch', vi.fn(async () => new Response('image')))
  expect(await loadWallpaper('/img', controller.signal)).toBeNull()
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:current')
})

test('解码失败时释放临时地址并允许尝试下一张', async () => {
  mockImage(async () => { throw new Error('decode') })
  vi.stubGlobal('fetch', vi.fn(async () => new Response('invalid image')))
  expect(await loadWallpaper('/img', new AbortController().signal)).toBeNull()
  expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:current')
})
