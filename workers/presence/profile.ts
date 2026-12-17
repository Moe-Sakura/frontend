import { UAParser } from 'ua-parser-js'
import type { SearchBubble } from './danmaku'

type Profile = Omit<SearchBubble, 'query'>
type Location = { country?: unknown; region?: unknown; city?: unknown }

function place(value: unknown) {
  return typeof value === 'string' && /^[\p{L}\p{M}\p{N} .’'()-]{1,40}$/u.test(value) ? value.trim() : ''
}


const browserLabels: Record<string, string> = {
  'Mobile Chrome': 'Chrome', 'Chrome Mobile': 'Chrome', 'Mobile Safari': 'Safari',
  'Mobile Firefox': 'Firefox', 'Samsung Internet Browser': 'Samsung Internet',
  QQBrowser: 'QQ', UCBrowser: 'UC',
}

function major(version?: string) {
  return version?.match(/^[1-9]\d{0,2}\b/)?.[0] ?? ''
}

function systemName(os: { name?: string; version?: string }, ua: string) {
  if (/\biPad\b/i.test(ua)) { return ['iPadOS', major(os.version)].filter(Boolean).join(' ') }
  if (/Macintosh.*Mobile/i.test(ua)) { return 'iPadOS' }
  const name = place(os.name)
  if (!name) { return '' }
  if (name === 'Windows' && /Windows NT 10\.0/i.test(ua)) { return 'Windows' }
  // 部分浏览器故意将系统版本固定为占位值。
  if (name === 'Android' && /Android 10; K\b/i.test(ua)) { return name }
  if (name === 'macOS' && os.version?.startsWith('10.15.7')) { return name }
  return [name, major(os.version)].filter(Boolean).join(' ')
}

// 只接收短型号或已知产品名。避免把原始 UA、构建号、长数字和任意文案写入历史。
export function modelLabel(value: unknown, system: string) {
  if (typeof value !== 'string') { return '' }
  const model = value.trim()
  if (model.length > 36 || /\d{7}/.test(model)) { return '' }
  if (/^iOS\b/.test(system) && /^(iPhone|iPod)$/.test(model)) { return model }
  if (/^iPadOS\b/.test(system) && model === 'iPad') { return model }
  if (!/^Android\b/.test(system)) { return '' }
  if (model === 'SM-S9280') { return 'Samsung Galaxy S24 Ultra' }
  if (/^SM-[A-Z0-9]{3,12}$/.test(model)) { return 'Samsung ' + model }
  if (!/\d/.test(model) || !/[A-Za-z]/.test(model)) { return '' }
  if (/^[A-Za-z0-9][A-Za-z0-9_-]{1,19}$/.test(model)) { return model }
  return /^(?:Pixel|Galaxy|Redmi|Xiaomi|POCO|OPPO|OnePlus|vivo|realme|HONOR|HUAWEI|Moto) [A-Za-z0-9][A-Za-z0-9 +-]{0,25}$/i.test(model) ? model : ''
}

export function bubbleProfile(location: Location | undefined, agent: string): Profile {
  const ua = agent.slice(0, 512)
  const parsed = new UAParser(ua).getResult()
  const product = place(parsed.browser.name)
  const name = browserLabels[product] ?? product
  const browser = name ? [name, major(parsed.browser.version)].filter(Boolean).join(' ').slice(0, 40) : ''
  const device = systemName(parsed.os, ua)
  const model = modelLabel(parsed.device.model, device)
  const country = location?.country
  return {
    country: typeof country === 'string' && /^(?!XX|ZZ)[A-Z]{2}$/.test(country) ? country : '',
    region: place(location?.region),
    city: place(location?.city),
    device,
    browser,
    ...(model && { model }),
  }
}

export function withPlatformVersion(device: string, major: unknown) {
  if (typeof major !== 'number' || !Number.isInteger(major) || major < 1 || major > 99) { return device }
  if (device === 'Windows') { return major >= 13 ? 'Windows 11' : major <= 10 ? 'Windows 10' : device }
  if (device === 'Android' || device === 'macOS') { return device + ' ' + major }
  return device
}

// 未开启公开机型时，即使握手包含真实型号也不下发、不入库。
export function publicProfile(profile: Profile, platform: unknown, shared: unknown): Profile {
  const { model: detected, ...base } = profile
  const device = withPlatformVersion(base.device, platform)
  const model = shared === true ? detected : modelLabel(shared, device)
  return { ...base, device, ...(model && { model }) }
}
