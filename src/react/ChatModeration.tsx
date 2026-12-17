import { m } from '@/paraglide/messages.js'
import {
  ArrowLeftIcon, ArrowsClockwiseIcon, CaretLeftIcon, CaretRightIcon, FlagIcon, ShieldCheckIcon, TrashIcon,
} from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import type { ChatMessage, Moderation, ModResult, ReportReason, Review } from './chat'

const reasons = {
  spam: m.chat_spam, abuse: m.chat_abuse, privacy: m.chat_privacy, other: m.chat_other,
}
const problems = {
  slow: m.chat_slow, storage: m.chat_storage, invalid: m.chat_invalid, muted: m.chat_muted,
  denied: m.chat_denied, gone: m.chat_gone, duplicate: m.chat_duplicate, legacy: m.chat_legacy, noIp: m.chat_ip_missing, self: m.chat_self,
}
export type ModView =
  | { kind: 'admin' }
  | { kind: 'report' | 'manage'; message: ChatMessage; queue?: boolean }

export function moderationNotice(result: ModResult) {
  if (result.error) { return problems[result.error]() }
  if (result.action === 'report') { return m.chat_reported() }
  if (['login', 'logout', 'list'].includes(result.action)) { return '' }
  return m.chat_done()
}

function Message({ item }: { item: ChatMessage }) {
  return <div className="chat-quote">
    <strong><bdi>{item.name || m.chat_guest()}</bdi> #{item.sender.slice(0, 8)}</strong>
    <time>{new Date(item.at).toLocaleString()}</time>
    <p dir="auto">{item.text}</p>
  </div>
}

export function ChatModeration({ control, view, review, dev, busy, change, send }: {
  control: boolean
  dev: boolean
  view: ModView
  review: Review | null
  busy: boolean
  change: (view: ModView | null) => void
  send: (command: Moderation) => void
}) {
  const [minutes, setMinutes] = useState(60)
  const [reason, setReason] = useState<ReportReason>('spam')
  const [byIp, setByIp] = useState(false)
  const [confirm, setConfirm] = useState<'delete' | 'ip' | null>(null)
  const durations = [
    { minutes: 10, label: m.chat_minutes({ n: 10 }) },
    { minutes: 60, label: m.chat_hours({ n: 1 }) },
    { minutes: 1440, label: m.chat_days({ n: 1 }) },
    { minutes: 10080, label: m.chat_days({ n: 7 }) },
  ]
  const back = useRef<HTMLButtonElement>(null)
  useEffect(() => { back.current?.focus({ preventScroll: true }) }, [])
  const queue = view.kind !== 'admin' && view.queue
  const title = view.kind === 'admin' ? m.chat_admin() : view.kind === 'report' ? m.chat_report_title() : m.chat_manage()
  return (
    <div className="chat-moderation custom-scrollbar">
      <div className="chat-line chat-mod-top">
        <button type="button" ref={back} disabled={busy} onClick={() => change(queue ? { kind: 'admin' } : null)}>
          <ArrowLeftIcon size={15} />{queue ? m.chat_admin() : m.chat_back()}
        </button>
        {review && <button type="button" disabled={busy} className="chat-logout" onClick={() => send({ action: 'logout' })}>{m.chat_logout()}</button>}
      </div>
      <h3>{view.kind === 'report' ? <FlagIcon size={17} /> : <ShieldCheckIcon size={18} />}{title}</h3>
      <fieldset disabled={busy}>
        {view.kind === 'report' && <>
          <Message item={view.message} />
          <label>{m.chat_reason()}
            <select value={reason} onChange={event => setReason(event.target.value as ReportReason)}>
              {Object.entries(reasons).map(([id, label]) => <option key={id} value={id}>{label()}</option>)}
            </select>
          </label>
          <p>{m.chat_report_tip()}</p>
          <button type="button" className="mod-primary report-submit" onClick={() => send({ action: 'report', id: view.message.id, reason })}>{m.chat_report()}</button>
        </>}
        {control && view.kind === 'admin' && !review && <form onSubmit={event => {
          event.preventDefault()
          const key = new FormData(event.currentTarget).get('key')
          event.currentTarget.reset()
          if (typeof key === 'string' && key.trim()) { send({ action: 'login', key: key.trim() }) }
        }}>
          <label>{m.chat_admin_key()}<input name="key" type="password" autoComplete="off" required maxLength={256} /></label>
          <p>{m.chat_login_tip()}</p>
          <button type="submit" className="mod-primary">{m.chat_login()}</button>
        </form>}
        {view.kind === 'admin' && review && <>
          <div className="chat-line">
            <h4>{m.chat_queue()}</h4>
            <button type="button" aria-label={m.chat_refresh()} onClick={() => send({ action: 'list', offset: review.offset })}><ArrowsClockwiseIcon size={15} /></button>
          </div>
          {!review.reports.length && <p>{m.chat_none()}</p>}
          {review.reports.map(item => <div key={item.id} className="review-entry">
            <Message item={item} />
            <p>{item.reasons.split(',').map(reason => reasons[reason as ReportReason]()).join(' · ')} × {item.total}</p>
            <div className="chat-line">
              <button type="button" className="report-dismiss" onClick={() => send({ action: 'dismiss', id: item.id })}>{m.chat_dismiss()}</button>
              <button type="button" className="mod-primary report-open" onClick={() => change({ kind: 'manage', message: item, queue: true })}>{m.chat_manage()}</button>
            </div>
          </div>)}
          <h4>{m.chat_banned()}</h4>
          {!review.mutes.length && <p>{m.chat_none()}</p>}
          {review.mutes.map(item => <div key={item.scope + item.id} data-scope={item.scope} className="chat-line review-entry">
            <div><strong className="mod-badge">{item.scope === 'ip' ? m.chat_ip() : m.chat_browser()}</strong>
              <bdi>{item.name || m.chat_guest()}</bdi> #{item.sender.slice(0, 8)}
              <p>{m.chat_until({ time: new Date(item.until).toLocaleString() })}</p>
            </div>
            <button type="button" className="mod-unban" onClick={() => send({ action: item.scope === 'ip' ? 'unmuteIp' : 'unmute', id: item.id })}>{m.chat_unban()}</button>
          </div>)}
          {(review.more || review.offset > 0) && <div className="chat-line">
            <button type="button" disabled={!review.offset} onClick={() => send({ action: 'list', offset: review.offset - 30 })}><CaretLeftIcon size={14} />{m.chat_prev()}</button>
            <button type="button" disabled={!review.more} onClick={() => send({ action: 'list', offset: review.offset + 30 })}>{m.chat_next()}<CaretRightIcon size={14} /></button>
          </div>}
          {review.sessions.length > 0 && <>
            <h4>{m.chat_sessions()}</h4>
            {review.sessions.map(session => <div key={session.grant} className="chat-line review-entry">
              <span>{session.operator} · {session.grant.slice(0, 8)}</span>
              <button type="button" className="mod-revoke" onClick={() => send({ action: 'revoke', grant: session.grant })}>{m.chat_revoke()}</button>
            </div>)}
          </>}
          <details>
            <summary>{m.chat_audit()}</summary>
            {review.audit.map(item => <p key={item.id}>
              {new Date(item.at).toLocaleString()} · {item.operator} · {item.action}
              {item.target ? ` #${item.target}` : ''} · {item.result}
            </p>)}
          </details>
        </>}
        {view.kind === 'manage' && review && <>
          <Message item={view.message} />
          {confirm === 'ip' ? <>
            <strong>{m.chat_ip_action()} · {durations.find(option => option.minutes === minutes)?.label}</strong>
            <div className="mod-ip-warning">
              <strong>{dev ? m.chat_ip_dev() : m.chat_ip_hint()}</strong>
              <p>{m.chat_ip_warn()}</p>
            </div>
            <div className="chat-line">
              <button type="button" onClick={() => setConfirm(null)}>{m.back()}</button>
              <button type="button" className="mod-danger confirm-ip" onClick={() => {
                send({ action: 'muteIp', id: view.message.id, minutes })
                setConfirm(null)
              }}>{m.chat_ip_confirm()}</button>
            </div>
          </> : confirm === 'delete' ? <>
            <p>{m.chat_delete_hint()}</p>
            <div className="chat-line">
              <button type="button" onClick={() => setConfirm(null)}>{m.back()}</button>
              <button type="button" className="mod-danger confirm-delete" onClick={() => send({ action: 'remove', id: view.message.id })}>{m.chat_confirm_delete()}</button>
            </div>
          </> : <>
            <fieldset className="mod-scope"><legend className="sr-only">{m.chat_scope()}</legend>
              <button type="button" aria-pressed={!byIp} onClick={() => setByIp(false)}>{m.chat_browser()}</button>
              <button type="button" className="mod-scope-ip" aria-pressed={byIp} onClick={() => setByIp(true)}>{m.chat_ip_action()}</button>
            </fieldset>
            <label>{m.chat_duration()}
              <select value={minutes} onChange={event => setMinutes(Number(event.target.value))}>
                {durations.map(item => <option key={item.minutes} value={item.minutes}>{item.label}</option>)}
              </select>
            </label>
            <div className="chat-line">
              <button type="button" className="mod-danger mod-delete" onClick={() => setConfirm('delete')}><TrashIcon size={15} />{m.chat_delete()}</button>
              <button type="button" className="mod-primary mod-ban" onClick={() => {
                if (byIp) { setConfirm('ip') } else { send({ action: 'mute', id: view.message.id, minutes }) }
              }}>{byIp ? m.chat_ip_action() : m.chat_ban()}</button>
            </div>
          </>}
        </>}
      </fieldset>
    </div>
  )
}
