import { Banner } from '@cloudflare/kumo/components/banner'
import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import 'artalk/dist/Artalk.css'
import { useEffect, useRef, useState } from 'react'
import { config } from '@/config'

export function CommentsPanel() {
  const container = useRef<HTMLDivElement>(null)
  const locale = getLocale()
  const [error, setError] = useState(false)
  useEffect(() => {
    let cancelled = false
    let instance: { destroy(): void } | undefined
    const element = container.current
    if (!element) { return }
    void import('artalk/dist/Artalk.mjs').then(({ default: Artalk }) => {
      if (cancelled) { return }
      instance = Artalk.init({
        el: element,
        pageKey: '/',
        pageTitle: document.title,
        server: config.services.artalkServer,
        site: config.services.artalkSite,
        darkMode: 'auto',
        locale: locale === 'zh' ? 'zh-CN' : locale,
      })
    }).catch(() => { if (!cancelled) { setError(true) } })
    return () => {
      cancelled = true
      instance?.destroy()
    }
  }, [locale])

  return (
    <div className="px-2 py-3 sm:p-5">
      {error && <Banner role="alert" variant="error">{m.comments_load_failed()}</Banner>}
      <div id="Comments" className="rounded-lg border border-border bg-kumo-base p-3 sm:p-5" ref={container} />
    </div>
  )
}
