import { Banner } from '@cloudflare/kumo/components/banner'
import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import 'artalk/dist/Artalk.css'
import { useEffect, useRef, useState } from 'react'
import { config } from '@/config'

export function CommentsPanel({ hash }: { hash: string }) {
  const container = useRef<HTMLDivElement>(null)
  const locale = getLocale()
  const [error, setError] = useState(false)
  useEffect(() => {
    const element = container.current
    if (!element || !/^#atk-comment-\d+$/.test(hash)) { return }
    let highlight: number | undefined
    const observer = new MutationObserver(locate)
    function locate() {
      const target = document.getElementById(hash.slice(1))
      if (!target || !element?.contains(target)) { return }
      observer.disconnect()
      target.scrollIntoView({ block: 'center' })
      target.classList.add('atk-comment-highlight')
      highlight = window.setTimeout(() => target.classList.remove('atk-comment-highlight'), 2000)
    }
    observer.observe(element, { childList: true, subtree: true })
    locate()
    return () => {
      observer.disconnect()
      window.clearTimeout(highlight)
      element.querySelector('.atk-comment-highlight')?.classList.remove('atk-comment-highlight')
    }
  }, [hash])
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
