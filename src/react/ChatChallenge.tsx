import { useEffect, useRef, useState } from 'react'
import { m } from '@/paraglide/messages.js'

type Widget = {
  render: (element: HTMLElement, options: {
    sitekey: string; action: string; cData: string; size: 'compact'
    callback: (token: string) => void; 'error-callback': () => void; 'expired-callback': () => void
  }) => string
  remove: (id: string) => void
}
let script: Promise<Widget> | undefined
function loadWidget() {
  script ??= new Promise<Widget>((resolve, reject) => {
    const el = document.createElement('script')
    const fail = () => { window.clearTimeout(timer); script = undefined; el.remove(); reject(new Error('Turnstile')) }
    const timer = window.setTimeout(fail, 15000)
    el.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit'
    el.async = true
    el.onerror = fail
    el.onload = () => {
      window.clearTimeout(timer)
      const api = (window as Window & { turnstile?: Widget }).turnstile
      if (api) { resolve(api) } else { fail() }
    }
    document.head.append(el)
  })
  return script
}

export function ChatChallenge({ sitekey, challenge, failed, submit, cancel, reset }: {
  sitekey: string | null; challenge: string; failed: boolean
  submit: (token: string) => void; cancel: () => void; reset: () => void
}) {
  const target = useRef<HTMLDivElement>(null)
  const [error, setError] = useState(false)
  const [waiting, setWaiting] = useState(false)
  const send = useRef(submit)
  useEffect(() => { send.current = submit }, [submit])
  useEffect(() => {
    if (!sitekey || failed || error || !target.current) { return }
    const container = target.current
    let alive = true
    let remove: (() => void) | undefined
    const fail = () => { if (alive) { setError(true); setWaiting(false) } }
    loadWidget().then(api => {
      if (!alive) { return }
      const id = api.render(container, {
        sitekey, action: 'chat_write', cData: challenge, size: 'compact',
        callback(token) { if (alive) { setWaiting(true); send.current(token) } },
        'error-callback': fail, 'expired-callback': fail,
      })
      remove = () => api.remove(id)
    }).catch(fail)
    return () => { alive = false; remove?.() }
  }, [challenge, sitekey, error, failed])
  return <div className="chat-challenge" role="status">
    <p>{!sitekey || error || failed ? m.chat_check_error() : waiting ? m.loading() : m.chat_check()}</p>
    <div ref={target} />
    <div className="chat-line">
      <button type="button" onClick={cancel}>{m.back()}</button>
      {sitekey && (error || failed) && <button type="button" onClick={() => {
        setWaiting(false)
        setError(false)
        reset()
      }}>{m.chat_refresh()}</button>}
    </div>
  </div>
}
