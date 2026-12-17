import { Button } from '@cloudflare/kumo/components/button'
import { ArrowClockwiseIcon, CaretLeftIcon, CaretRightIcon, MagnifyingGlassIcon, UserIcon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense, useRef, useState } from 'react'
import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { bubbleLocation } from './bubbleLocation'
import type { LiveStats } from './presence'
import { chartPoints, fetchHistory, type Metric, type Visitor } from './statsHistory'
import './statsHistory.css'

const HistoryChart = lazy(() => import('./HistoryChart'))

export function historyTitle(metric: Metric) {
  return metric === 'online' ? m.stats_visits_title() : metric === 'game' ? m.stats_game_title() : m.stats_patch_title()
}

function clock(at: number) {
  return new Date(at).toLocaleString(getLocale(), { year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
}

function ProfileDetails({ profile }: { profile: Visitor['profile'] }) {
  const location = bubbleLocation(profile, getLocale()) || (import.meta.env.MODE === 'development' ? m.sea_local() : '')
  const label = [location, profile.model, profile.device, profile.browser].filter(Boolean).join(' · ')
  return label ? <p className="mt-0.5 wrap-anywhere text-xs"><bdi>{label}</bdi></p> : null
}

function VisitorRows({ rows }: { rows: Visitor[] }) {
  return rows.length ? <ul>{rows.map(({ id, profile, joined, departed }) =>
    <li key={id}>
      <span className="visit-avatar" data-online={!departed}><UserIcon size={17} /></span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center justify-between gap-x-2">
          <b>{m.stats_guest()} <span className="font-mono">#{id}</span></b>
          <time dateTime={new Date(joined).toISOString()}>
            {departed ? `${clock(joined)} – ${clock(departed)}` : m.stats_arrived({ time: clock(joined) })}
          </time>
        </div>
        <ProfileDetails profile={profile} />
      </div>
    </li>
  )}</ul> : <p className="py-3 text-center text-xs">{m.stats_none()}</p>
}

function usePages() {
  const [stack, setStack] = useState<number[]>([])
  return {
    before: stack[stack.length - 1],
    older: (next: number) => setStack(old => [...old, next]),
    newer: () => setStack(old => old.slice(0, -1)),
    reset: () => setStack([]),
  }
}

function Records({ metric }: { metric: Metric }) {
  const visitors = metric === 'online'
  const page = usePages()
  const section = useRef<HTMLElement>(null)
  const refresh = { staleTime: 5000, gcTime: 0, refetchInterval: page.before ? 0 : 15000 }
  const people = useQuery({
    queryKey: ['stats', 'visitors', page.before], queryFn: ({ signal }) => fetchHistory('visitors', signal, page.before), enabled: visitors, ...refresh,
  })
  const terms = useQuery({
    queryKey: ['stats', 'queries', metric, page.before],
    queryFn: ({ signal }) => fetchHistory(metric === 'patch' ? 'queries/patch' : 'queries/game', signal, page.before), enabled: !visitors, ...refresh,
  })
  const records = visitors ? people : terms
  const searches = visitors ? undefined : terms.data?.entries
  const next = records.data?.next
  function turn(move: () => void) {
    move()
    section.current?.scrollIntoView({ block: 'start' })
  }
  return <section className="stats-records" ref={section}>
    <div className="flex items-center justify-between gap-2">
      <h3>{visitors ? page.before ? m.stats_departed() : m.stats_active() : m.stats_public()}</h3>
      <Button shape="square" size="sm" variant="ghost" aria-label={m.stats_refresh()} title={m.stats_refresh()}
        disabled={records.isFetching} onClick={() => void records.refetch()}><ArrowClockwiseIcon size={16} /></Button>
    </div>
    <p className="pb-2 text-xs">{visitors ? m.stats_visitor_hint() : m.stats_query_hint()}</p>
    {records.isPending && <p role="status">{m.loading()}</p>}
    {records.isError && <p role="alert">{m.stats_error()}</p>}
    {people.data && visitors && <>
      {!page.before && <>
        <VisitorRows rows={people.data.active} />
        <h3 className="mt-4">{m.stats_departed()}</h3>
      </>}
      <VisitorRows rows={people.data.recent} />
    </>}
    {searches && (searches.length ? <ul>{searches.map(({ at, query, profile }) =>
      <li key={`${at}-${query}`}>
        <MagnifyingGlassIcon className="shrink-0" size={15} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center justify-between gap-x-2">
            <bdi className="min-w-0 font-semibold wrap-anywhere">{query}</bdi>
            <time dateTime={new Date(at).toISOString()}>{clock(at)}</time>
          </div>
          {profile && <ProfileDetails profile={profile} />}
        </div>
      </li>)}</ul> : <p className="py-3 text-center text-xs">{m.stats_none()}</p>)}
    {(page.before || next) && <div className="mt-3 flex items-center justify-between gap-2">
      <Button size="sm" variant="ghost" disabled={!page.before} onClick={() => turn(page.newer)}>{m.stats_newer()}</Button>
      {page.before && <Button size="sm" variant="ghost" onClick={() => turn(page.reset)}>{m.stats_latest()}</Button>}
      <Button size="sm" variant="secondary" disabled={!next} onClick={() => next && turn(() => page.older(next))}>{m.stats_older()}</Button>
    </div>}
  </section>
}

export function StatsHistory({ metric, live }: { metric: Metric; live: LiveStats | null }) {
  const [week, setWeek] = useState(false)
  const span = usePages()
  const stats = useQuery({
    queryKey: ['stats', 'history', span.before], queryFn: ({ signal }) => fetchHistory('history', signal, span.before),
    staleTime: 5000, refetchInterval: span.before ? false : 60000,
  })
  const online = metric === 'online'
  const label = online ? m.stats_peak() : m.stats_search_total()
  const current = online ? m.stats_active() : metric === 'game' ? m.stats_game_searches() : m.stats_patch_searches()
  const points = stats.data && chartPoints(stats.data, metric, week)
  const start = points?.[0]?.time
  const older = start !== undefined && stats.data?.since != null && stats.data.since < start
  const total = points?.reduce((n, row) => online ? Math.max(n, row.value ?? 0) : n + (row.value ?? 0), 0)
  const count = (n?: number | null) => n == null ? '—' : new Intl.NumberFormat(getLocale()).format(n)
  return <div className="stats-history" data-metric={metric}>
    <div className="stats-summary">
      <div><p>{current}</p><strong>{count(live?.[metric])}</strong></div>
      <div><p>{label}</p><strong>{count(stats.data?.hours.length ? total : null)}</strong></div>
      <div className="stats-period">
        <button type="button" aria-pressed={!week} onClick={() => { setWeek(false); span.reset() }}>{m.stats_day()}</button>
        <button type="button" aria-pressed={week} onClick={() => { setWeek(true); span.reset() }}>{m.stats_week()}</button>
      </div>
    </div>
    <div className="stats-plot">
      {points && stats.data?.hours.length ? <Suspense fallback={<p>{m.loading()}</p>}>
        <HistoryChart points={points} label={label} week={week} />
      </Suspense> : stats.isError ?
        <Button size="sm" variant="ghost" onClick={() => void stats.refetch()}>{m.stats_error()} · {m.site_retry()}</Button> :
        <p role="status">{stats.isPending ? m.loading() : m.stats_empty_chart()}</p>}
    </div>
    {(older || span.before) && <div className="stats-range">
      <Button variant="ghost" size="sm" shape="square" disabled={!older} aria-label={m.stats_older()}
        onClick={() => start !== undefined && span.older(start)}><CaretLeftIcon /></Button>
      {start !== undefined && stats.data && <span>{clock(start)} – {clock(stats.data.now)}</span>}
      <Button variant="ghost" size="sm" shape="square" disabled={!span.before} aria-label={m.stats_newer()}
        onClick={span.newer}><CaretRightIcon /></Button>
    </div>}
    <Records metric={metric} />
  </div>
}
