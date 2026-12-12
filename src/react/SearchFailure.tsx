import { Button } from '@cloudflare/kumo/components/button'
import { LayerCard } from '@cloudflare/kumo/components/layer-card'
import { Link } from '@cloudflare/kumo/components/link'
import { httpSearchMessage } from '@/api/search'
import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { describeSearchError } from '@/utils/searchError'
import { statusUrl } from './StatsCorner'

export function SearchFailure({ error, retry, dismiss }: { error: string; retry: () => void; dismiss: () => void }) {
  const info = describeSearchError(error)
  const chinese = getLocale() === 'zh'
  const message = info.httpStatus ? httpSearchMessage(info.httpStatus) : m.search_failed()
  const title = chinese ? info.title : message
  const detail = chinese ? info.message : error.replace(/^\[[^\]]+\]\s*/, '')
  return <LayerCard className="mt-5 space-y-3 p-4 text-sm break-words" role="alert">
    <div className="flex flex-wrap items-center gap-2">
      <strong className="text-base">{title}</strong>
      <code className="text-muted-foreground">{info.code} · {info.description}</code>
    </div>
    {detail !== title && <p>{detail}</p>}
    {info.details && info.details !== detail && <details>
      <summary className="cursor-pointer">{m.error_details()}</summary>
      <pre className="whitespace-pre-wrap">{info.details}</pre>
    </details>}
    <div className="flex flex-wrap items-center gap-3">
      <Button type="button" size="sm" variant="primary" onClick={retry}>{m.retry_search()}</Button>
      <Button type="button" size="sm" variant="secondary" onClick={dismiss}>{m.dismiss_error()}</Button>
      <Link variant="plain" href={statusUrl} target="_blank" rel="noopener noreferrer">{m.service_status()}</Link>
    </div>
  </LayerCard>
}
