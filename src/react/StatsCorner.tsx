import { Link as KumoLink } from '@cloudflare/kumo/components/link'
import { m } from '@/paraglide/messages.js'
import { EyeIcon, MagnifyingGlassIcon, PulseIcon, UsersIcon, WifiHighIcon, WifiSlashIcon } from '@phosphor-icons/react'
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { getLocale } from '@/paraglide/runtime.js'
import { type LiveStats, watchPresence } from './presence'
import { AnimatePresence } from 'motion/react'
import { Dialog } from './ui/dialog'
import { StatsHistory, historyTitle } from './StatsPanel'
import type { Metric } from './statsHistory'
import type { SearchMode } from './searchSession'

export const statusUrl = 'https://status.searchgal.top'
type Counts = { site_pv: number; site_uv: number }
let visits: Promise<Counts | null> | undefined

function countVisit() {
  visits ??= fetch('https://bsz.saop.cc/api', {
    method: 'POST',
    credentials: 'include',
    headers: { 'x-bsz-referer': window.location.href },
    signal: AbortSignal.timeout(5000),
  }).then(async (response) => {
    if (!response.ok) { return null }
    const { success, data } = await response.json() as { success?: boolean; data?: Counts }
    return success && data ? data : null
  }).catch(() => null)
  return visits
}

type SiteStats = { openHistory: (metric: Metric) => void; latency?: number | null; live: LiveStats | null; counts: Counts | null }
const StatsContext = createContext<SiteStats>({ openHistory: () => {}, live: null, counts: null })
const RecordContext = createContext<(mode: SearchMode) => void>(() => {})

export function useRecordSearch() {
  return useContext(RecordContext)
}

// 桌面侧栏和移动搜索页共用连接与访问计数，切换布局不重复上报。
export function StatsProvider({ children, animations }: { children: ReactNode; animations: boolean }) {
  const [history, openHistory] = useState<Metric | null>(null)
  const [latency, setLatency] = useState<number | null>()
  const [live, setLive] = useState<LiveStats | null>(null)
  const presence = useRef<ReturnType<typeof watchPresence> | null>(null)
  const record = useCallback((mode: SearchMode) => presence.current?.record(mode), [])
  const [counts, setCounts] = useState<Counts | null>(null)

  useEffect(() => {
    const connection = watchPresence(setLive)
    presence.current = connection
    return () => { presence.current = null; connection.dispose() }
  }, [])

  useEffect(() => {
    let active = true
    function check() {
      const start = performance.now()
      void fetch(statusUrl, { method: 'HEAD', mode: 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(5000) })
        .then(() => { if (active) { setLatency(Math.round(performance.now() - start)) } })
        .catch(() => { if (active) { setLatency(null) } })
    }
    check()
    const timer = setInterval(check, 30000)
    void countVisit().then((result) => { if (active) { setCounts(result) } })
    return () => { active = false; clearInterval(timer) }
  }, [])

  const stats = useMemo(() => ({ latency, live, counts, openHistory }), [latency, live, counts])
  return <RecordContext value={record}><StatsContext value={stats}>
    {children}
    <AnimatePresence custom={animations}>
      {history && <Dialog key="stats" panel="stats" title={historyTitle(history)} animations={animations} onClose={() => openHistory(null)}>
        <StatsHistory metric={history} live={live} />
      </Dialog>}
    </AnimatePresence>
  </StatsContext></RecordContext>
}

export function SearchStats({ mode, sidebar = false }: { mode: SearchMode; sidebar?: boolean }) {
  const { latency, live, counts, openHistory } = useContext(StatsContext)
  const online = live?.online ?? null
  const searches = live?.[mode] ?? '—'
  const searchLabel = mode === 'game' ? m.stats_game_searches() : m.stats_patch_searches()
  const searchNumber = typeof searches === 'number' && searches >= (sidebar ? 100000 : 10000000)
    ? new Intl.NumberFormat(getLocale(), { notation: 'compact', maximumFractionDigits: 1 }).format(searches)
    : searches
  const views = counts?.site_pv
  const visitors = counts?.site_uv
  const delay = latency === undefined ? '…' : latency ?? '—'
  const statusLabel = `${m.stats_latency()} ${delay}${typeof latency === 'number' ? 'ms' : ''} · ${m.service_status()}`
  const Icon = latency === undefined ? PulseIcon : latency === null ? WifiSlashIcon : WifiHighIcon
  return (
    <div className="search-stats">
      <KumoLink variant="plain" className="status-link" href={statusUrl} target="_blank" rel="noopener noreferrer"
        title={statusLabel} aria-label={statusLabel}>
        <Icon size={15} aria-hidden="true" className={latency === null ? 'text-kumo-danger' : latency === undefined ? '' : 'text-kumo-success'} />
        {sidebar && <span>{m.stats_network()}</span>}
        <strong>{delay}{sidebar && typeof latency === 'number' && ' ms'}</strong>
      </KumoLink>
      <button type="button" className="online-count" aria-haspopup="dialog" onClick={() => openHistory('online')}
        title={`${online === null ? m.stats_online() : m.online_visitors({ count: online })} · ${m.stats_open()}`}>
        <span className="online-dot" data-connected={online !== null} aria-hidden="true" />
        <span className={sidebar ? undefined : 'sr-only'}>{m.stats_online()}</span>
        <strong>{sidebar && online !== null ? m.stats_people({ count: online }) : online ?? '—'}</strong>
        <span className="sr-only">{m.stats_open()}</span>
      </button>
      <button type="button" className="search-count" aria-haspopup="dialog" onClick={() => openHistory(mode)}
        title={`${searchLabel} · ${searches} · ${m.stats_open()}`}>
        <MagnifyingGlassIcon size={15} aria-hidden="true" />
        {sidebar && <span aria-hidden="true">{m.search()}</span>}
        <span className="sr-only">{searchLabel} {searches} {m.stats_open()}</span>
        <strong aria-hidden="true">{sidebar && searches !== '—' ? m.stats_view_count({ count: searchNumber }) : searchNumber}</strong>
      </button>
      <div className="view-count" title={m.page_views()}>
        <EyeIcon size={15} aria-hidden="true" />
        {sidebar ? <span>{m.stats_views()}</span> : <span className="sr-only">{m.page_views()}</span>}
        <strong>{sidebar && views != null ? m.stats_view_count({ count: views }) : views ?? '—'}</strong>
      </div>
      <div className="visitor-count" title={m.unique_visits()}>
        <UsersIcon size={15} aria-hidden="true" />
        {sidebar ? <span>{m.stats_visitors()}</span> : <span className="sr-only">{m.unique_visits()}</span>}
        <strong>{sidebar && visitors != null ? m.stats_people({ count: visitors }) : visitors ?? '—'}</strong>
      </div>
    </div>
  )
}
