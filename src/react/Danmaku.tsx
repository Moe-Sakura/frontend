import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { Button } from '@cloudflare/kumo/components/button'
import { MagnifyingGlassIcon, PlayIcon, SignInIcon, SignOutIcon } from '@phosphor-icons/react'
import { type CSSProperties, type Ref, useCallback, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { SearchMode } from './searchSession'
import type { VisitBubble } from './presence'
import type { SearchBubble } from '../../workers/presence/danmaku'
import { appendBubbles, connectDanmaku, type Floating, modelKey, muteKey, preview, privateKey, readFlag, saveFlag } from './danmakuStream'
import { bubbleLocation } from './bubbleLocation'
import './danmaku.css'

type Bubble = (SearchBubble | VisitBubble) & { id: number }

function useBubbles() {
  const [items, setItems] = useState<Floating<Bubble>[]>([])
  const sequence = useRef(0)
  const add = useCallback((...events: (SearchBubble | VisitBubble)[]) => {
    setItems(appendBubbles(events.map(item => ({ ...item, id: ++sequence.current }))))
  }, [])
  const remove = useCallback((id: number) => setItems(old => old.filter(item => item.id !== id)), [])
  const clear = useCallback(() => setItems([]), [])
  return { items, add, remove, clear }
}

export type DanmakuHandle = { publish: (query: string, mode: SearchMode) => void }

export function useDanmakuPreferences() {
  const [hidden, setHidden] = useState(() => readFlag(muteKey))
  const [shareModel, setModel] = useState(() => readFlag(modelKey))
  const [privateSearch, setPrivate] = useState(() => readFlag(privateKey))
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === muteKey || event.key === null) { setHidden(readFlag(muteKey)) }
      if (event.key === modelKey || event.key === null) { setModel(readFlag(modelKey)) }
      if (event.key === privateKey || event.key === null) { setPrivate(readFlag(privateKey)) }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  return {
    hidden, privateSearch, shareModel,
    setShareModel(enabled: boolean) { saveFlag(modelKey, enabled); setModel(enabled) },
    setVisible(visible: boolean) { saveFlag(muteKey, !visible); setHidden(!visible) },
    setPrivateSearch(enabled: boolean) { saveFlag(privateKey, enabled); setPrivate(enabled) },
  }
}

export function Danmaku({ ref, animations }: { ref: Ref<DanmakuHandle>; animations: boolean }) {
  const { hidden, privateSearch } = useDanmakuPreferences()
  const [skipped, setSkipped] = useState(false)
  const { items, add, remove, clear } = useBubbles()
  const connection = useRef<ReturnType<typeof connectDanmaku> | null>(null)

  useEffect(() => { if (hidden) { clear() } }, [hidden, clear])

  const enabled = !hidden || !privateSearch
  useEffect(() => {
    if (!enabled) { return }
    function receive(item: SearchBubble | VisitBubble) {
      if (readFlag(muteKey)) { return }
      add(item)
    }
    const visit = (event: Event) => receive((event as CustomEvent<VisitBubble>).detail)
    window.addEventListener('sg:visit', visit)
    const stream = connectDanmaku(receive, () => setSkipped(true))
    connection.current = stream
    return () => { window.removeEventListener('sg:visit', visit); stream.leave(); connection.current = null }
  }, [enabled, add])

  useEffect(() => {
    if (!skipped) { return }
    const timer = window.setTimeout(() => setSkipped(false), 3600)
    return () => window.clearTimeout(timer)
  }, [skipped])

  useImperativeHandle(ref, () => ({
    publish(query, mode) {
      if (privateSearch || readFlag(privateKey)) { return }
      setSkipped(!connection.current?.publish(query, mode))
    },
  }), [privateSearch])

  return <>
    {!hidden && <div className="sea-sky" aria-hidden="true">
      {items.map(item => <BubbleLine key={item.id} item={item} animations={animations} remove={remove} />)}
    </div>}
    <span id="sea-notice" role="status" className="sr-only">
      {privateSearch ? m.sea_private_hint() : skipped ? m.sea_skipped() : m.sea_hint()}
    </span>
  </>
}

// 设置中的试播仅播放本地示例，不订阅实时弹幕。
export function DanmakuPreview({ animations }: { animations: boolean }) {
  const { items, add, remove } = useBubbles()
  function demo() {
    const examples: (VisitBubble | SearchBubble)[] = [
      { country: 'CN', region: 'Guangdong', city: 'Shenzhen', model: 'Samsung Galaxy S24 Ultra', device: 'Android 16', browser: 'Chrome 145', event: 'join' },
      { country: 'US', region: 'California', city: 'Los Angeles', device: 'Windows 11', browser: 'Chrome 143', query: '夏日口袋' },
      { country: 'JP', region: 'Tokyo', city: 'Tokyo', model: 'iPhone', device: 'iOS 18', browser: 'Safari 18', query: '白色相簿 2' },
      { country: 'KR', region: 'Seoul', city: 'Seoul', model: 'Pixel 9', device: 'Android 16', browser: 'Chrome 143', event: 'leave' },
    ]
    add(...examples)
  }

  return <>
    <Button type="button" variant="outline" size="sm" onClick={demo}>
      <PlayIcon size={13} weight="fill" />{m.sea_demo()}
    </Button>
    {items.length > 0 && <div className="sea-sky sea-preview" aria-hidden="true">
      {items.map(item => <BubbleLine key={item.id} item={item} animations={animations} remove={remove} demo />)}
    </div>}
  </>
}

function BubbleLine({ item, animations, remove, demo }: {
  item: Floating<Bubble>; animations: boolean; remove: (id: number) => void; demo?: boolean
}) {
  useEffect(() => {
    const timer = window.setTimeout(() => remove(item.id), animations ? 14000 : 6000)
    return () => window.clearTimeout(timer)
  }, [item.id, animations, remove])
  const locale = getLocale()
  const location = bubbleLocation(item, locale) || (preview ? m.sea_local() : '')
  const client = [item.model, item.device, item.browser].filter(Boolean).join(' · ')
  const event = 'event' in item ? item.event : null
  const Icon = event === 'join' ? SignInIcon : event === 'leave' ? SignOutIcon : MagnifyingGlassIcon
  return <div className="sea-line" data-event={event} data-moving={animations} style={{ '--sea-y': item.heightRatio } as CSSProperties}
    onAnimationEnd={() => remove(item.id)}>
    <Icon size={16} weight="bold" />
    {demo && <em>{m.sea_sample()}</em>}
    {'event' in item ? <strong>{item.event === 'join' ? m.sea_join() : m.sea_leave()}</strong> : <span className="sea-phrase">
      {locale !== 'ja' && <span className="sea-action">{m.sea_search()}{locale === 'en' && ' '}</span>}
      <strong>{locale === 'en' ? '“' : '「'}<bdi>{item.query}</bdi>{locale === 'en' ? '”' : '」'}</strong>
      {locale === 'ja' && <span className="sea-action">{m.sea_search()}</span>}
    </span>}
    {location && <span className="sea-meta"><bdi>{location}</bdi></span>}
    {client && <span className="sea-meta">{client}</span>}
  </div>
}
