import { LayerCard } from '@cloudflare/kumo/components/layer-card'
import { Link as KumoLink } from '@cloudflare/kumo/components/link'
import { m } from '@/paraglide/messages.js'
import { Activity, Eye, MessagesSquare, Users, Wifi, WifiOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { watchPresence } from './presence'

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

export function StatsCorner({ onChat }: { onChat: () => void }) {
  const [latency, setLatency] = useState<number | null>()
  const [online, setOnline] = useState<number | null>(null)
  const [counts, setCounts] = useState<Counts | null>(null)

  useEffect(() => watchPresence(setOnline), [])

  useEffect(() => {
    let active = true
    function check() {
      const start = performance.now()
      void fetch(statusUrl, { method: 'HEAD', mode: 'no-cors', signal: AbortSignal.timeout(5000) })
        .then(() => { if (active) { setLatency(Math.round(performance.now() - start)) } })
        .catch(() => { if (active) { setLatency(null) } })
    }
    check()
    const timer = setInterval(check, 30000)
    void countVisit().then((result) => { if (active) { setCounts(result) } })
    return () => { active = false; clearInterval(timer) }
  }, [])

  const Icon = latency === undefined ? Activity : latency === null ? WifiOff : Wifi
  const statusClass = latency === undefined ? 'text-gray-500' : latency === null ? 'text-red-600 dark:text-red-400' : 'text-green-600 dark:text-green-400'
  return (
    <>
      <div className="service-status">
        <KumoLink variant="plain" className={`status-link flex items-center gap-1.5 px-2 py-2 ${statusClass}`} aria-label={m.service_status()} target="_blank" rel="noopener noreferrer" href={statusUrl}>
          <Icon size={16} /><span className="text-sm font-medium tabular-nums">{latency === undefined ? '...' : latency === null ? '--' : `${latency}ms`}</span>
        </KumoLink>
      </div>
      <LayerCard className="stats-card fixed bottom-4 left-4 z-floating flex flex-col gap-2 px-4 py-3">
        <button type="button" className="online-count" data-panel-trigger="chat" aria-haspopup="dialog" onClick={onChat}
          title={m.chat_title()} data-online={online !== null}
          aria-label={online === null ? m.chat_title() : `${m.online_visitors({ count: online })} · ${m.chat_title()}`}>
          <span>{online === null ? m.chat_title() : m.online_visitors({ count: online })}</span>
          <MessagesSquare size={16} aria-hidden="true" />
        </button>
        {counts && <>
          <hr className="border-border" />
          <div className="flex items-center gap-2"><Eye size={16} className="text-theme-primary" /><span className="sr-only">{m.page_views()}</span>{counts.site_pv}</div>
          <hr className="border-border" />
          <div className="flex items-center gap-2"><Users size={16} className="text-theme-primary" /><span className="sr-only">{m.unique_visits()}</span>{counts.site_uv}</div>
        </>}
      </LayerCard>
    </>
  )
}
