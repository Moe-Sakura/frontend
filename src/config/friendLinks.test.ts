import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { expect, test } from 'vitest'
import avifIcons from '@/data/friend-avif.json'
import { FALLBACK_FRIEND_LOGO, FRIEND_LINKS, friendLogoSources } from './friendLinks'

test('AVIF 清单与文件一致，保留的 AVIF 不大于对应 WebP', () => {
  const files = readdirSync('public/friend-icons').filter(file => file.endsWith('.avif'))
  expect(avifIcons).toEqual(files.sort().map(file => `/friend-icons/${file}`))
  for (const avif of avifIcons) {
    const webp = avif.replace(/\.avif$/, '.webp')
    expect(statSync(`public${avif}`).size).toBeLessThanOrEqual(statSync(`public${webp}`).size)
  }
})

test('友链只加载存在的本地图标，缺少 AVIF 时直接使用 WebP，SVG 直接加载', () => {
  for (const { logo } of FRIEND_LINKS) {
    const { sources, fallback } = friendLogoSources(logo)
    if (logo.endsWith('.svg')) {
      expect(sources).toEqual([])
      expect(fallback).toBe(logo)
      expect(existsSync(`public${logo}`)).toBe(true)
      continue
    }
    const base = logo.replace('/original/', '/').replace(/\.[a-z]+$/, '')
    const avif = `${base}.avif`
    const expected = [`${base}.webp`, logo]
    if (existsSync(`public${avif}`)) { expected.unshift(avif) }
    const urls = [...sources.map(({ src }) => src), fallback]
    expect(urls.slice(0, expected.length)).toEqual(expected)
    expect(fallback).toMatch(/\.(png|jpe?g|ico|svg)$/)
    expect(new Set(urls).size).toBe(urls.length)
    for (const url of urls) {
      expect(url).toMatch(/^\/friend-icons\/(original\/)?[a-z0-9-]+\.[a-z]+$/)
      const bytes = readFileSync(`public${url}`)
      expect(bytes.length).toBeGreaterThan(0)
      if (url.endsWith('.avif')) { expect(bytes.toString('ascii', 4, 12)).toBe('ftypavif') }
      if (url.endsWith('.webp')) { expect(bytes.toString('ascii', 8, 12)).toBe('WEBP') }
    }
  }
})

test('未转存的外链和非法路径不触发第三方图片请求', () => {
  for (const url of ['https://example.org/icon.png', '//example.org/icon.png', '/friend-icons/original/../foo.jpg']) {
    expect(friendLogoSources(url)).toEqual({ sources: [], fallback: FALLBACK_FRIEND_LOGO })
  }
})
