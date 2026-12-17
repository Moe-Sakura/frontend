import { m } from '@/paraglide/messages.js'
import {
  CheckIcon, CrosshairIcon, MagnifyingGlassIcon, MicrophoneStageIcon, QueueIcon, VinylRecordIcon,
  WaveformIcon, XIcon,
} from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { formatTime, type LyricLine, parseLyrics, type Track } from './music'

export type Source = 'default' | 'related'
export type Selection = { source: Source; index: number }

export function Artwork({ track, lazy = false }: { track?: Track; lazy?: boolean }) {
  const [failed, setFailed] = useState('')
  if (!track?.pic || failed === track.pic) { return <span className="music-placeholder"><VinylRecordIcon size={26} /></span> }
  return <img src={track.pic} alt="" draggable={false} loading={lazy ? 'lazy' : 'eager'} decoding="async"
    referrerPolicy="strict-origin-when-cross-origin" onError={() => setFailed(track.pic)} />
}

export function Equalizer() {
  return <span className="music-bars" aria-hidden="true"><i /><i /><i /><i /></span>
}

type LyricState = 'loading' | 'error' | 'instrumental' | LyricLine[]

export function Lyrics({ track, position, duration, seek }: {
  track?: Track; position: number; duration: number; seek: (time: number) => void
}) {
  const [lines, setLines] = useState<LyricState>('loading')
  const [retry, setRetry] = useState(0)
  const [manual, setManual] = useState(false)
  const scroll = useRef<HTMLDivElement>(null)
  const url = track?.lrc
  useEffect(() => {
    if (!url) { setLines([]); return }
    const request = new AbortController()
    let disposed = false
    const timer = window.setTimeout(() => request.abort(), 12000)
    setLines('loading')
    void fetch(url, { cache: retry ? 'reload' : 'default', signal: request.signal, credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin' })
      .then(response => {
        if (!response.ok) { throw new Error(`LRC ${response.status}`) }
        return response.text()
      })
      .then(text => { if (!disposed) { setLines(parseLyrics(text)) } })
      .catch(() => { if (!disposed) { setLines('error') } })
      .finally(() => window.clearTimeout(timer))
    return () => { disposed = true; request.abort(); window.clearTimeout(timer) }
  }, [url, retry])

  const active = Array.isArray(lines) ? lines.reduce((at, line, i) => line.time <= position + 0.05 ? i : at, -1) : -1
  useEffect(() => {
    const pane = scroll.current
    if (!pane || manual) { return }
    function center() {
      const line = pane?.children[Math.max(0, active)] as HTMLElement | undefined
      if (!pane || !line) { return }
      pane.scrollTo({ top: line.offsetTop + (line.offsetHeight - pane.clientHeight) / 2,
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })
    }
    function browse() { setManual(true) }
    pane.addEventListener('wheel', browse, { passive: true })
    pane.addEventListener('touchmove', browse, { passive: true })
    center()
    const observer = new ResizeObserver(center)
    observer.observe(pane)
    return () => {
      pane.removeEventListener('wheel', browse)
      pane.removeEventListener('touchmove', browse)
      observer.disconnect()
    }
  }, [active, manual])

  if (!Array.isArray(lines) || !lines.length) {
    return <div className="music-instrumental" role="status">
      <span className="music-record"><Artwork track={track} /></span>
      <div>{lines === 'instrumental' ? <WaveformIcon size={20} /> : <MicrophoneStageIcon size={18} />}
        {lines === 'loading' ? m.loading() : lines === 'instrumental' ? m.music_instrumental()
          : lines === 'error' ? m.music_lyrics_error() : m.music_no_lyrics()}</div>
      {lines === 'error' && <button type="button" onClick={() => setRetry(value => value + 1)}>{m.music_reload()}</button>}
    </div>
  }

  return <div className="music-lyrics">
    <div className="music-lines" ref={scroll}>
      {lines.map((line, i) => <button key={line.time} type="button" aria-current={i === active ? 'true' : undefined}
        onKeyDown={e => { if (['ArrowDown', 'ArrowUp', 'Tab', 'PageUp', 'PageDown'].includes(e.key)) { setManual(true) } }}
        disabled={!duration || line.time >= duration} title={m.music_lyrics_seek({ time: formatTime(line.time) })}
        onClick={() => { seek(line.time); setManual(false) }}>{line.text}</button>)}
    </div>
    {manual && <button type="button" className="music-follow-line" onClick={() => setManual(false)}>
      <CrosshairIcon size={15} />{m.music_lyrics_resume()}</button>}
  </div>
}

type QueueProps = {
  playlistMessage: string
  resumePlaylist: boolean; playlist: Track[]; related: Track[]; fetching: boolean; playing: boolean; work: string
  current: Selection; next: Selection | null; follow: boolean
  onFollow: (follow: boolean) => void; onSelect: (item: Selection) => void
  onNext: (item: Selection | null) => void; onRetry: () => void
}

export function MusicQueue({ resumePlaylist, playlist, playlistMessage, related, fetching, playing, current, next, follow, work, onRetry, onFollow, onSelect, onNext }: QueueProps) {
  const [tab, setTab] = useState(current.source)
  const [filter, setFilter] = useState('')
  const list = useRef<HTMLOListElement>(null)
  const tracks = tab === 'default' ? playlist : related
  const query = filter.trim().toLowerCase()
  const visible = tracks.map((track, index) => ({ track, index })).filter(({ track }) =>
    !query || `${track.title} ${track.artist}`.toLowerCase().includes(query))
  const following = resumePlaylist && !query && tab === 'related' && current.source === 'related' && !next && related.length < 6
    ? playlist.slice(0, 7).map((track, index) => ({ track, index })) : []
  useEffect(() => {
    if (!list.current) { return }
    const row = list.current.children[current.index] as HTMLElement | undefined
    list.current.scrollTop = !query && tab === current.source && row ? row.offsetTop - list.current.clientHeight / 3 : 0
  }, [tab, current.index, current.source, query])
  function rows(items: typeof visible, origin: Source) {
    return items.map(({ track, index }) => {
      const selected = current.source === origin && current.index === index
      const priority = next?.source === origin && next.index === index
      return <li key={`${origin}-${track.id}`} data-selected={selected}>
        <button type="button" aria-current={selected ? 'true' : undefined} className="music-row" title={track.title}
          onClick={() => { setTab(origin); onSelect({ source: origin, index }) }}>
          <span className="music-num">{selected && playing ? <Equalizer /> : String(index + 1).padStart(2, '0')}</span>
          <span className="music-thumb"><Artwork track={track} lazy /></span>
          <span className="music-row-copy"><strong>{track.title}</strong>
            <small>{priority && <b>{m.music_up_next()} · </b>}{track.artist}</small>
          </span>
        </button>
        {!selected && <button type="button" className="music-pin" aria-pressed={priority}
          title={priority ? m.music_remove_next() : m.music_play_next()} aria-label={priority ? m.music_remove_next() : m.music_play_next()}
          onClick={() => onNext(priority ? null : { source: origin, index })}>
          {priority ? <CheckIcon size={17} /> : <QueueIcon size={17} />}
        </button>}
      </li>
    })
  }
  return <section className="music-queue" aria-label={m.music_queue()}>
    <div className="music-sources">
      {(['default', 'related'] as const).map(name =>
        <button key={name} type="button" aria-pressed={name === tab} disabled={name === 'related' && !related.length}
          title={name === 'related' && work ? work : undefined}
          onClick={() => { setFilter(''); setTab(name) }}>
          {name === 'related' ? m.music_related() : m.music_default()}
          <span>{name === 'related' ? related.length : playlist.length}</span>
        </button>)}
    </div>
    <div className="music-filter">
      <MagnifyingGlassIcon size={16} />
      <input type="search" value={filter} aria-label={m.music_find()} placeholder={m.music_find()}
        onChange={event => setFilter(event.currentTarget.value)} />
      {filter && <button type="button" aria-label={m.clear_query()} onClick={() => setFilter('')}><XIcon size={15} /></button>}
    </div>
    <ol ref={list}>
      {rows(visible, tab)}
      {following.length > 0 && <li className="music-after"><QueueIcon size={15} />{m.music_up_next()} · {m.music_default()}</li>}
      {rows(following, 'default')}
      {!visible.length && <li className="music-empty">
        {fetching ? m.loading() : !playlist.length && tab === 'default'
          ? <><span>{playlistMessage}</span><button type="button" onClick={onRetry}>{m.music_retry()}</button></> : m.music_empty()}
      </li>}
    </ol>
    <label className="music-follow">
      <span>{m.music_enable()}</span>
      <input type="checkbox" role="switch" aria-checked={follow} checked={follow}
        onChange={event => onFollow(event.currentTarget.checked)} />
    </label>
  </section>
}
