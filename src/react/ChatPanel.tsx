import { create } from 'zustand'
import { Button } from '@cloudflare/kumo/components/button'
import { m } from '@/paraglide/messages.js'
import {
  ArrowDownIcon, CaretUpIcon, ChatsIcon, FlagIcon, GavelIcon, PaperPlaneTiltIcon, ShieldCheckIcon,
  SpeakerSlashIcon, UserCircleIcon,
} from '@phosphor-icons/react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChatChallenge } from './ChatChallenge'
import { joinChat } from './chat'
import type { ChatMessage, Review } from './chat'
import { ChatModeration, moderationNotice } from './ChatModeration'
import type { ModView } from './ChatModeration'
import './chat.css'

const errors = { slow: m.chat_slow, invalid: m.chat_invalid, storage: m.chat_storage, muted: m.chat_muted }
const clock = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })

const windowSize = 90

// 仅在当前标签页保留未发送的草稿，不持久化凭证或聊天记录。
const useComposer = create(() => ({ name: '', draft: '' }))
const setDraft = (draft: string) => useComposer.setState({ draft })
const setName = (name: string) => useComposer.setState({ name })

export function ChatPanel({ control = false, active = true }: { control?: boolean; active?: boolean }) {
  const [challenge, setChallenge] = useState<{ sitekey: string | null; challenge: string; failed: boolean } | null>(null)
  const [newer, setNewer] = useState(false)
  const detached = useRef(false)
  const length = useRef(0)
  const chat = useRef<ReturnType<typeof joinChat> | null>(null)
  const log = useRef<HTMLDivElement>(null)
  const atBottom = useRef(true)
  const anchor = useRef<{ node: Element; top: number } | null>(null)
  const pending = useRef(false)
  const [status, setStatus] = useState<'connecting' | 'ready' | 'offline'>('connecting')
  const [count, setCount] = useState(0)
  const [dev, setDev] = useState<boolean>()
  const [mine, setMine] = useState<Set<string>>(new Set())
  const [muted, setMuted] = useState<Set<string>>(new Set())
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [more, setMore] = useState(false)
  const [paging, setPaging] = useState(false)
  const { name, draft } = useComposer()
  const [sending, setSending] = useState(false)
  const [cooldown, setCooldown] = useState(false)
  const [error, setError] = useState('')
  const [jump, setJump] = useState(false)
  const [review, setReview] = useState<Review | null>(null)
  const [view, setView] = useState<ModView | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [until, setUntil] = useState(0)
  const [ipMuted, setIpMuted] = useState(false)
  const ready = status === 'ready'

  function changeView(next: ModView | null) {
    setNotice('')
    setView(next)
  }

  useEffect(() => {
    if (!until) { return }
    const timer = window.setTimeout(() => setUntil(0), Math.max(0, until - Date.now()))
    return () => window.clearTimeout(timer)
  }, [until])

  useEffect(() => {
    if (!review) { return }
    const timer = window.setTimeout(() => {
      setReview(null)
      setView(null)
      setNotice(m.chat_denied())
    }, Math.max(0, review.expires - Date.now()))
    return () => window.clearTimeout(timer)
  }, [review])

  useEffect(() => {
    const first = review?.mutes[0]
    if (!first) { return }
    const timer = window.setTimeout(() => {
      setReview(current => current ? { ...current, mutes: current.mutes.filter(item => item.until > Date.now()) } : null)
    }, Math.max(0, first.until - Date.now()))
    return () => window.clearTimeout(timer)
  }, [review])

  useEffect(() => {
    if (!notice) { return }
    const timer = window.setTimeout(() => setNotice(''), 5000)
    return () => window.clearTimeout(timer)
  }, [notice])

  // 软键盘弹起时，浏览器可能只缩小可视视口，100dvh 仍然挡住输入框。
  useLayoutEffect(() => {
    const viewport = window.visualViewport
    const dialog = log.current?.closest<HTMLElement>('.sg-comments')
    if (!active || !viewport || !dialog) { return }
    const syncViewport = () => {
      if (viewport.scale !== 1) { return }
      dialog.toggleAttribute('data-keyboard', window.innerHeight - viewport.height > 90)
      dialog.style.setProperty('--chat-height', `${viewport.height}px`)
      dialog.style.setProperty('--chat-top', `${viewport.offsetTop}px`)
      const list = log.current
      if (list && atBottom.current) { list.scrollTop = list.scrollHeight }
    }
    syncViewport()
    viewport.addEventListener('resize', syncViewport)
    viewport.addEventListener('scroll', syncViewport)
    return () => {
      viewport.removeEventListener('resize', syncViewport)
      viewport.removeEventListener('scroll', syncViewport)
      dialog.removeAttribute('data-keyboard')
      dialog.style.removeProperty('--chat-height')
      dialog.style.removeProperty('--chat-top')
    }
  }, [active])

  useEffect(() => {
    function markNewer(value: boolean) { detached.current = value; setNewer(value) }
    let sender: string
    let timer: number
    function finish() {
      pending.current = false
      setSending(false)
    }
    const session = joinChat(event => {
      switch (event.type) {
        case 'offline':
          setChallenge(null)
          setStatus('offline')
          setReview(null)
          setView(null)
          setBusy(false)
          setNotice('')
          setPaging(false)
          if (pending.current) { setError(m.chat_uncertain()); finish() }
          break
        case 'hello':
          sender = event.sender
          setMine(previous => new Set(previous).add(sender))
          setDev(event.dev)
          setCount(0)
          length.current = event.messages.length
          markNewer(false)
          if (control) { setView({ kind: 'admin' }) }
          setMessages(event.messages)
          setMore(event.before !== null)
          atBottom.current = true
          anchor.current = null
          setJump(false)
          break
        case 'identified':
        case 'restriction':
          if (event.type === 'identified') { setStatus('ready') } else { setError('') }
          setIpMuted(event.scope === 'ip')
          setUntil(event.until)
          break
        case 'removed':
          setMessages(previous => previous.filter(message => message.id !== event.id))
          setView(current => current && current.kind !== 'admin' && current.message.id === event.id
            ? current.kind === 'report' ? null : { kind: 'admin' }
            : current)
          break
        case 'challenge':
          finish()
          setBusy(false)
          setChallenge({ ...event, failed: false })
          break
        case 'verified':
          if (event.ok) {
            setChallenge(null)
            setNotice(m.chat_check_pass())
          } else {
            setChallenge(current => current && { ...current, failed: true })
          }
          break
        case 'review':
          setReview(event)
          break
        case 'result':
          setBusy(false)
          setNotice(moderationNotice(event))
          if (event.error === 'denied' || event.action === 'logout') {
            setReview(null)
            setView(event.action === 'logout' ? null : { kind: 'admin' })
          } else if (!event.error && event.action === 'report') { setView(null) }
          break
        case 'count':
          setCount(event.count)
          break
        case 'error':
          if (event.action === 'older') { setPaging(false) } else { finish() }
          setError(errors[event.code]())
          break
        case 'history': {
          if (event.direction === 'latest') {
            markNewer(false)
            setMore(Boolean(event.before))
            length.current = event.messages.length
            setMessages(event.messages)
            atBottom.current = true
            anchor.current = null
          } else {
            const forward = event.direction === 'newer'
            const visible = log.current?.querySelectorAll('article')
            const node = visible?.[forward ? visible.length - 1 : 0]
            if (node) { anchor.current = { node, top: node.getBoundingClientRect().top } }
            const excess = length.current + event.messages.length > windowSize
            length.current = Math.min(windowSize, length.current + event.messages.length)
            if (forward) {
              markNewer(Boolean(event.after))
              if (excess) { setMore(true) }
              setMessages(previous => [...previous, ...event.messages].slice(-windowSize))
            } else {
              if (excess) { markNewer(true) }
              setMore(Boolean(event.before))
              setMessages(previous => [...event.messages, ...previous].slice(0, windowSize))
            }
          }
          setPaging(false)
          break
        }
        case 'message':
          if (event.sender === sender && pending.current) {
            finish()
            setDraft('')
            setCooldown(true)
            timer = window.setTimeout(() => setCooldown(false), 3000)
            atBottom.current = true
          }
          if (detached.current || (!atBottom.current && length.current >= windowSize)) {
            markNewer(true)
            setJump(true)
          } else {
            if (length.current >= windowSize) { setMore(true) }
            length.current = Math.min(windowSize, length.current + 1)
            setMessages(previous => [...previous, event].slice(-windowSize))
          }
          break
      }
    }, control)
    chat.current = session
    return () => { session.leave(); chat.current = null; window.clearTimeout(timer) }
  }, [control])

  useLayoutEffect(() => { length.current = messages.length }, [messages])

  // 向上翻页时保留当前阅读位置。只有在底部阅读或刚发言时才追随新消息。
  useLayoutEffect(() => {
    const list = log.current
    if (!active || view || challenge || !list || !messages.length) { return }
    const saved = anchor.current
    if (saved?.node.isConnected) {
      list.scrollTop += saved.node.getBoundingClientRect().top - saved.top
      anchor.current = null
    } else if (atBottom.current) {
      list.scrollTop = list.scrollHeight
      setJump(false)
    } else { setJump(true) }
  }, [active, messages, view, challenge])

  function page(type: 'older' | 'newer' | 'latest') {
    const cursor = type === 'older' ? messages[0]?.id : messages[messages.length - 1]?.id
    if (!paging && chat.current?.send({ type, cursor })) { setPaging(true); setError('') }
  }

  function send() {
    if (until || pending.current || cooldown || !draft.trim() || !ready) { return }
    if (!chat.current?.send({ type: 'say', text: draft.trim(), name: name.trim() })) { setError(m.chat_retry()); return }
    setError('')
    pending.current = true
    setSending(true)
  }

  return (
    <div className="chat-panel">
      <div className="chat-meta">
        <div className="chat-line">
          <span role="status" className="chat-status" data-ready={ready}>
            {ready && count ? m.chat_count({ count }) : status === 'offline' ? m.chat_retry() : m.chat_connecting()}
          </span>
          {muted.size > 0
            ? <button type="button" onClick={() => setMuted(new Set())}>{m.chat_unmute({ count: muted.size })}</button>
            : dev !== undefined && <span>{dev ? m.chat_dev() : m.chat_public()}</span>}
          {control ? <button type="button" disabled={!ready || busy} className="chat-admin" aria-pressed={Boolean(review)}
            aria-label={m.chat_admin()} title={m.chat_admin()} onClick={() => changeView(view ? null : { kind: 'admin' })}>
            <ShieldCheckIcon size={17} />{review && review.reports.length > 0 && <span>{review.reports.length}</span>}
          </button> : dev !== undefined && <a className="chat-admin" title={m.chat_admin()} aria-label={m.chat_admin()}
            target="_blank" rel="noopener noreferrer" href={dev ? 'https://online.searchgal.top/admin-dev' : 'https://online.searchgal.top/admin'}>
            <ShieldCheckIcon size={17} />
          </a>}
        </div>
        <p>{m.chat_notice()}</p>
        {control && <p className="flex flex-wrap gap-3">
          <a className="underline" href={import.meta.env.SG_SOURCE_URL} target="_blank" rel="noreferrer">{m.source_version()}</a>
          <a className="underline" href="/assets/licenses.txt" target="_blank" rel="noreferrer">AGPL-3.0-only</a>
        </p>}
      </div>
      {notice && <p className="chat-notice" role="status">{notice}</p>}
      {challenge && <ChatChallenge {...challenge}
        cancel={() => setChallenge(null)}
        reset={() => setChallenge({ ...challenge, failed: false })}
        submit={token => {
          if (!chat.current?.send({ type: 'verify', token })) { setChallenge({ ...challenge, failed: true }) }
        }} />}
      {view && !challenge && <ChatModeration control={control} key={view.kind} dev={Boolean(dev)} view={view} review={review} busy={busy} change={changeView} send={command => {
        if (busy || !ready) { return }
        setNotice('')
        if (chat.current?.send({ type: 'moderate', ...command })) { setBusy(true) }
        else { setNotice(m.chat_retry()) }
      }} />}
      <div className="chat-feed" hidden={Boolean(view || challenge)}>
        <div ref={log} role="log" aria-label={m.chat_title()} aria-live="polite" className="chat-log custom-scrollbar"
          onScroll={event => {
            const el = event.currentTarget
            atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 30
            setJump(!atBottom.current)
          }}>
          {more && <button className="chat-older" type="button" disabled={paging || !ready}
            onClick={() => page('older')}><CaretUpIcon size={14} />{paging ? m.loading() : m.chat_older()}</button>}
          {!messages.length && ready && <div className="chat-empty">
            <ChatsIcon size={32} weight="regular" />
            <strong>{m.chat_empty()}</strong>
            <p>{m.chat_start()}</p>
          </div>}
          {messages.map(message => {
            if (muted.has(message.sender)) { return null }
            const self = mine.has(message.sender)
            const label = message.name || m.chat_guest()
            return <article key={message.id} data-self={self}>
              <div className="chat-byline">
                <bdi>{label}</bdi>
                <span>#{message.sender.slice(0, 8)}</span>
                <time dateTime={new Date(message.at).toISOString()} title={new Date(message.at).toLocaleString()}>{clock.format(message.at)}</time>
                {!self && <button type="button" title={m.chat_mute({ name: label })} aria-label={m.chat_mute({ name: label })}
                  onClick={() => setMuted(previous => new Set(previous).add(message.sender))}><SpeakerSlashIcon size={14} /></button>}
                {review
                  ? <button type="button" className="mod-open" aria-label={m.chat_manage()} title={m.chat_manage()}
                    onClick={() => changeView({ kind: 'manage', message })}><GavelIcon size={14} /></button>
                  : !self && <button type="button" disabled={!ready || Boolean(until)} className="report-open" title={m.chat_report()}
                    aria-label={m.chat_report()} onClick={() => changeView({ kind: 'report', message })}><FlagIcon size={14} /></button>}
              </div>
              <p dir="auto">{message.text}</p>
            </article>
          })}
          {newer && <button type="button" className="chat-older chat-newer" disabled={paging || !ready}
            onClick={() => page(messages.length ? 'newer' : 'latest')}>{m.chat_newer()}</button>}
        </div>
        {(jump || newer) && <button type="button" className="chat-jump" disabled={paging || !ready} onClick={() => {
          if (newer) { page('latest'); return }
          if (log.current) { log.current.scrollTop = log.current.scrollHeight }
        }}><ArrowDownIcon size={14} />{m.chat_latest()}</button>}
      </div>
      <form hidden={Boolean(view || challenge || control)} className="chat-composer" onSubmit={event => { event.preventDefault(); send() }}>
        {until > 0 && <p className="chat-restriction" role="status">{(ipMuted ? m.chat_ip_until : m.chat_until)({ time: new Date(until).toLocaleString() })}</p>}
        {error && !until && <p role="alert">{error}</p>}
        <div className="chat-line">
          <label><UserCircleIcon size={15} />
            <input autoComplete="off" maxLength={16} aria-label={m.chat_nickname()} placeholder={m.chat_nickname()}
              value={name} onChange={e => setName(e.target.value)} />
          </label>
          <span>{draft.length} / 240</span>
        </div>
        <div className="chat-input">
          <textarea rows={2} maxLength={240} aria-label={m.chat_placeholder()} placeholder={m.chat_placeholder()}
            readOnly={sending} value={draft} onChange={e => { setDraft(e.target.value); setError('') }}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
                e.preventDefault()
                send()
              }
            }} />
          <Button size="sm" variant="primary" type="submit" disabled={!ready || Boolean(until) || !draft.trim() || sending || cooldown}>
            <PaperPlaneTiltIcon size={15} />{m.chat_send()}
          </Button>
        </div>
      </form>
    </div>
  )
}
