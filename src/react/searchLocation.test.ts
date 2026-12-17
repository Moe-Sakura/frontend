import { expect, test } from 'vitest'
import { clearSearchLocation, hasSearchLocation, readSearchLocation, readSitePanel, writeSearchLocation, writeSitePanel } from './searchLocation'

test('panel navigation preserves the search link and unrelated query parameters', () => {
  const original = new URLSearchParams('ref=home')
  const search = { query: '命运石之门 + 100%', mode: 'patch', api: 'https://example.test' } as const
  const url = writeSearchLocation(original, search)
  const settings = writeSitePanel(url, 'settings')
  expect(readSitePanel(settings)).toBe('settings')
  expect(readSearchLocation(settings)).toEqual(search)
  expect(writeSitePanel(settings, null).toString()).toBe(url.toString())
  expect(settings.get('ref')).toBe('home')
})

test('unknown and contextual panel names do not open a site panel', () => {
  expect(readSitePanel(new URLSearchParams('panel=vndb'))).toBeNull()
  expect(readSitePanel(new URLSearchParams('panel=unknown'))).toBeNull()
})

test('only removes consumed search parameters, keeping the panel and campaign query', () => {
  const incoming = new URLSearchParams('s=%25E6%25B5%258B%25E8%25AF%2595&mode=patch&api=https%3A%2F%2Fexample.test&panel=keyboard&ref=home')
  expect(hasSearchLocation(incoming)).toBe(true)
  expect(readSearchLocation(incoming)).toEqual({ query: '测试', mode: 'patch', api: 'https://example.test' })
  const cleaned = clearSearchLocation(incoming)
  expect(cleaned.toString()).toBe('panel=keyboard&ref=home')
  expect(hasSearchLocation(cleaned)).toBe(false)
})

test('chat links preserve the search and campaign on close', () => {
  const base = new URLSearchParams('s=CLANNAD&ref=home')
  const chat = writeSitePanel(base, 'chat')
  expect(readSitePanel(chat)).toBe('chat')
  expect(writeSitePanel(chat, null).toString()).toBe(base.toString())
})
