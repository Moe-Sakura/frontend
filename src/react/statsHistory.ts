import type { SearchBubble } from '../../workers/presence/danmaku'
import type { SearchMode } from './searchSession'

export type Metric = 'online' | SearchMode
type Hour = { peak: number; game: number; patch: number }
export type Series = { now: number; since: number | null; hours: Hour[] }
type PublicProfile = Omit<SearchBubble, 'query'>
export type Visitor = {
  id: string
  profile: PublicProfile
  joined: number
  departed?: number
}
type Visitors = { active: Visitor[]; recent: Visitor[]; next: number | null }
type Searches = { entries: { at: number; query: string; profile?: PublicProfile }[]; next: number | null }
type HistoryData = { history: Series; visitors: Visitors } & Record<`queries/${SearchMode}`, Searches>

const base = import.meta.env.MODE === 'development' ? 'http://127.0.0.1:15523/stats/' : 'https://online.searchgal.top/stats/'

function validProfile(profile: PublicProfile) {
  return [profile?.country, profile?.region, profile?.city, profile?.device, profile?.browser,
    profile?.model ?? ''].every(field => typeof field === 'string' && field.length <= 40)
}

export async function fetchHistory<K extends keyof HistoryData>(part: K, signal: AbortSignal, before?: number): Promise<HistoryData[K]> {
  const response = await fetch(base + part + (before ? `?before=${before}` : ''), {
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]), credentials: 'omit', cache: 'no-store',
  })
  if (!response.ok) { throw new Error('History unavailable') }
  const data = await response.json()
  if (part !== 'history' && data?.next !== null && !(Number.isSafeInteger(data?.next) && data.next > 0)) {
    throw new Error('Invalid cursor')
  }
  if (part === 'history') {
    if ((data?.since !== null && !Number.isSafeInteger(data?.since)) || !Number.isSafeInteger(data?.now) || !Array.isArray(data.hours) || data.hours.length > 168 ||
      !data.hours.every((row: Hour) => [row?.peak, row?.game, row?.patch].every(n => Number.isSafeInteger(n) && n >= 0))) {
      throw new Error('Invalid history')
    }
  } else if (part === 'visitors') {
    if (!Array.isArray(data?.active) || !Array.isArray(data?.recent) ||
      ![...data.active, ...data.recent].every(item => typeof item?.id === 'string' && Number.isSafeInteger(item.joined) &&
        (item.departed === undefined || Number.isSafeInteger(item.departed)) &&
        validProfile(item.profile))) {
      throw new Error('Invalid visitor list')
    }
  } else if (!Array.isArray(data?.entries) || !data.entries.every((row: Searches['entries'][number]) =>
    typeof row?.query === 'string' && Number.isSafeInteger(row.at) && (row.profile === undefined || validProfile(row.profile)))) {
    throw new Error('Invalid queries')
  }
  return data
}

// 按查看者的本地日期汇总。在线取峰值，搜索按模式累加，启用前的时间留空。
export function chartPoints(series: Series, metric: Metric, week: boolean) {
  const hour = 3600000
  const end = Math.floor(series.now / hour) * hour
  const every = week ? 7 : 24
  const result = Array.from({ length: every }, (_, i) => {
    const start = new Date(series.now)
    if (week) {
      start.setHours(0, 0, 0, 0)
      start.setDate(start.getDate() - (every - 1 - i))
    }
    return { time: week ? start.getTime() : end - (every - 1 - i) * hour, value: null as number | null }
  })
  const first = end - (series.hours.length - 1) * hour
  let index = 0
  for (const [i, row] of series.hours.entries()) {
    const at = first + i * hour
    while (index < every - 1 && at >= (result[index + 1]?.time ?? Infinity)) { index++ }
    const point = result[index]
    if (!point || at < point.time) { continue }
    point.value = metric === 'online' ? Math.max(point.value ?? 0, row.peak) : (point.value ?? 0) + row[metric]
  }
  return result
}
