import { m } from '@/paraglide/messages.js'
import type { VndbInfo } from '@/types/vndb'
import { X, AudioLines, ChevronDown, ListMusic, ListOrdered, LoaderCircle, Maximize2, MicVocal, Pause, Play, RefreshCw, Repeat1, Shuffle, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react'
import { type CSSProperties, type Ref, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { findMusic, formatTime, loadTracks, matchesDuration, type Mode, nextIndex, playlistId, shortTitle, type Track } from './music'
import { Artwork, Equalizer, Lyrics, MusicQueue, type Selection, type Source } from './MusicPanels'
import './music.css'

export type MusicHandle = {
  match: (query: string, details: Promise<VndbInfo | null>) => void
  cancel: () => void
}

type View = 'cover' | 'lyrics' | 'queue'
type Status = 'idle' | 'loading' | 'playing' | 'blocked' | 'error'
const autoKey = 'sg:music-follow'
const volumeKey = 'sg:music-volume'
const modeKey = 'sg:music-mode'
const rangeStyle = (ratio: number) => ({ '--music-progress': `${Math.min(100, ratio * 100)}%` }) as CSSProperties

function stored(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}

function remember(key: string, value: string) {
  try { localStorage.setItem(key, value) } catch { /* 隐私模式仍可在当前页面播放。 */ }
}

export function MusicPlayer({ ref, panelOpen }: { ref: Ref<MusicHandle>; panelOpen: boolean }) {
  const [audio] = useState(() => {
    const element = new Audio()
    element.preload = 'none'
    return element
  })
  const [follow, setFollow] = useState(() => stored(autoKey) !== 'off')
  const [volume, setVolume] = useState(() => Math.max(0, Math.min(1, Number(stored(volumeKey) ?? 0.55) || 0)))
  const [playlist, setPlaylist] = useState<Track[]>([])
  const [fetching, setFetching] = useState(true)
  const [playlistFailed, setPlaylistFailed] = useState(false)
  const [related, setRelated] = useState<Track[]>([])
  const [work, setWork] = useState('')
  const [source, setSource] = useState<Source>('default')
  const [layout] = useState(() => window.matchMedia('(min-width: 800px), (min-width: 530px) and (max-height: 530px)'))
  const [wide, setWide] = useState(layout.matches)
  const [view, setView] = useState<View>('cover')
  const [mode, setMode] = useState<Mode>(() => {
    const value = stored(modeKey)
    return value === 'shuffle' || value === 'repeat' ? value : 'order'
  })
  const modeRef = useRef(mode)
  const [next, setNext] = useState<Selection | null>(null)
  const nextRef = useRef<(Selection & { tracks: Track[] }) | null>(null)
  const [levelOpen, setLevelOpen] = useState(false)
  const lastVolume = useRef(volume || 0.55)
  const dialog = useRef<HTMLDialogElement>(null)
  const [index, setIndex] = useState(0)
  const [status, setStatus] = useState<Status>('idle')
  const [position, setPosition] = useState(0)
  const [duration, setDuration] = useState(0)
  const [hint, setHint] = useState('')
  const [open, setOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const slot = useRef<HTMLDivElement>(null)
  const fallback = useRef<Track[]>([])
  const pending = useRef<AbortController | null>(null)
  const attempt = useRef(0)
  const checkTimer = useRef<number | undefined>(undefined)
  const audioQueue = source === 'related' ? related : playlist
  const current = audioQueue[index]
  const playing = status === 'playing'
  const active = playing || status === 'loading'
  const playlistMessage = playlistFailed ? m.music_no_tracks() : m.music_playlist_empty()
  const title = current?.title || (fetching ? m.music_default() : playlistMessage)

  // 搜索区滚出视野时吸附到底部，原位置仍占位，避免页面跳动。
  useEffect(() => {
    const anchor = slot.current
    if (!anchor) { return }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) { anchor.dataset.docked = String(entry.boundingClientRect.top < 72) }
    }, { rootMargin: '-72px 0px 0px', threshold: 1 })
    observer.observe(anchor)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!fetching) { return }
    const request = new AbortController()
    const timeout = window.setTimeout(() => request.abort(), 20000)
    let disposed = false
    void loadTracks('playlist', playlistId, request.signal)
      .then(rows => {
        if (request.signal.aborted) { return }
        fallback.current = rows
        setPlaylist(rows)
        setPlaylistFailed(false)
      })
      .catch(() => { if (!disposed) { setPlaylistFailed(true) } })
      .finally(() => {
        window.clearTimeout(timeout)
        if (!disposed) { setFetching(false) }
      })
    return () => { disposed = true; window.clearTimeout(timeout); request.abort() }
  }, [fetching])

  useEffect(() => {
    audio.volume = volume
    audio.muted = volume === 0
  }, [audio, volume])

  useEffect(() => {
    function update() {
      setPosition(audio.currentTime)
      setDuration(Number.isFinite(audio.duration) ? audio.duration : 0)
    }
    audio.ontimeupdate = update
    audio.ondurationchange = update
    audio.onpause = () => setStatus(previous => previous === 'playing' ? 'idle' : previous)
    audio.onplaying = () => setStatus('playing')
    return () => {
      attempt.current++
      pending.current?.abort()
      pending.current = null
      window.clearTimeout(checkTimer.current)
      audio.onloadedmetadata = null
      audio.onended = audio.onerror = audio.ontimeupdate = audio.ondurationchange = null
      audio.onplaying = audio.onpause = null
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
    }
  }, [audio])

  useEffect(() => {
    if (panelOpen) { setOpen(false) }
  }, [panelOpen])

  useEffect(() => {
    if (!open) { return }
    const panel = dialog.current
    panel?.showModal()
    return () => panel?.close()
  }, [open])

  useEffect(() => {
    if (!levelOpen) { return }
    function outside(event: Event) {
      if (!(event.target instanceof Element && event.target.closest('.music-level'))) { setLevelOpen(false) }
    }
    function closeVolume(event: KeyboardEvent) {
      if (event.key === 'Escape') { event.preventDefault(); setLevelOpen(false) }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', closeVolume)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', closeVolume)
    }
  }, [levelOpen])

  useEffect(() => {
    if (!hint || pending.current) { return }
    const timer = window.setTimeout(() => setHint(''), 4200)
    return () => window.clearTimeout(timer)
  }, [hint])

  function cancel() {
    pending.current?.abort()
    pending.current = null
    setHint('')
  }

  function prioritize(item: Selection | null) {
    nextRef.current = item && { ...item, tracks: item.source === 'default' ? playlist : related }
    setNext(item)
  }

  // 音频事件可能比下一次渲染晚数分钟，读取最新的播放模式和插队项。
  function playPriority() {
    const item = nextRef.current
    if (!item) { return false }
    prioritize(null)
    const list = item.tracks
    if (!list[item.index]) { return false }
    play(list, item.index, item.source)
    return true
  }

  function clearCheck() {
    window.clearTimeout(checkTimer.current)
    audio.onloadedmetadata = null
  }

  function play(list: Track[], next: number, origin: Source, skip = 0, resume = false) {
    const track = list[next]
    if (!track) { return }
    const serial = ++attempt.current
    clearCheck()
    setSource(origin)
    setIndex(next)
    setStatus('loading')
    const reload = !resume || audio.src !== track.url || audio.error
    if (reload) {
      audio.preload = track.expectedMs ? 'metadata' : 'none'
      audio.src = track.url
      setDuration(0)
      setPosition(0)
    }
    audio.onended = () => {
      if (serial === attempt.current) { advance(list, next, origin, modeRef.current) }
    }
    function failed() {
      if (serial !== attempt.current) { return }
      clearCheck()
      if (skip < Math.min(2, list.length - 1)) {
        play(list, (next + 1) % list.length, origin, skip + 1)
      } else {
        attempt.current++
        setStatus('error')
      }
    }
    // 确认坏链或时长不一致时，从当前队列移除，避免循环时再次尝试。
    function rejectCandidate() {
      if (serial !== attempt.current) { return }
      if (list.length <= 1 || skip >= 2) { failed(); return }
      const remaining = list.filter((_, i) => i !== next)
      if (origin === 'default') {
        fallback.current = remaining
        setPlaylist(remaining)
      } else {
        setRelated(remaining)
      }
      const pinned = nextRef.current
      if (pinned?.source === origin && pinned.tracks === list) {
        const index = pinned.index > next ? pinned.index - 1 : pinned.index
        const item = pinned.index === next ? null : { source: origin, index }
        nextRef.current = item && { ...item, tracks: remaining }
        setNext(item)
      }
      play(remaining, next % remaining.length, origin, skip + 1)
    }
    audio.onerror = track.expectedMs ? rejectCandidate : failed
    const start = () => {
      if (serial !== attempt.current) { return }
      clearCheck()
      if (track.expectedMs && !matchesDuration(audio.duration, track.expectedMs)) {
        rejectCandidate()
        return
      }
      audio.onerror = failed
      void audio.play().catch(error => {
        if (serial !== attempt.current) { return }
        if (error.name === 'NotAllowedError') {
          // 放弃这次播放，避免后续媒体错误覆盖浏览器要求用户点击的提示。
          attempt.current++
          audio.onerror = null
          setCollapsed(false)
          setStatus('blocked')
        } else if (error.name !== 'AbortError') { failed() }
      })
    }
    if (track.expectedMs && (reload || audio.readyState < HTMLMediaElement.HAVE_METADATA)) {
      // Meting 要求二次校验时，媒体就绪后先核对整曲时长，再允许发声。
      audio.onloadedmetadata = start
      checkTimer.current = window.setTimeout(failed, 12000)
      audio.load()
    } else {
      start()
    }
  }

  function toggle() {
    cancel()
    if (!current) { setFetching(true); return }
    if (active) {
      attempt.current++
      clearCheck()
      audio.pause()
      setStatus('idle')
      return
    }
    play(audioQueue, index, source, 0, true)
  }

  function advance(list: Track[], from: number, origin: Source, order: Mode) {
    if (playPriority()) { return }
    const shouldResume = order === 'order' || (order === 'shuffle' && list.length === 1)
    if (shouldResume && origin === 'related' && from + 1 === list.length && fallback.current.length) {
      play(fallback.current, 0, 'default')
    } else {
      play(list, nextIndex(from, list.length, order), origin)
    }
  }

  function step(by: number) {
    cancel()
    const length = audioQueue.length
    if (!length) { return }
    if (by > 0) { advance(audioQueue, index, source, mode === 'repeat' ? 'order' : mode) }
    else { play(audioQueue, (index + length - 1) % length, source) }
  }

  useImperativeHandle(ref, () => ({
    cancel,
    match(query, details) {
      if (!follow) { return }
      cancel()
      const controller = new AbortController()
      pending.current = controller
      setHint(m.music_wait({ query }))
      const timeout = window.setTimeout(() => controller.abort(), 16000)
      void findMusic(query, details, controller.signal).then(rows => {
        if (pending.current !== controller) { return }
        pending.current = null
        if (!rows.length) { setHint(m.music_miss()); return }
        setRelated(rows)
        setWork(query)
        prioritize(null)
        setHint('')
        play(rows, 0, 'related')
      }).catch(() => {
        if (pending.current !== controller) { return }
        pending.current = null
        setHint(m.music_failure())
      }).finally(() => window.clearTimeout(timeout))
    },
  }))

  function adjust(value: number) {
    if (value > 0) { lastVolume.current = value }
    setVolume(value)
    remember(volumeKey, String(value))
  }

  function changeMode() {
    const value = mode === 'order' ? 'shuffle' : mode === 'shuffle' ? 'repeat' : 'order'
    modeRef.current = value
    setMode(value)
    remember(modeKey, value)
  }

  function seek(time: number) {
    if (!duration) { return }
    audio.currentTime = Math.min(duration, Math.max(0, time))
    setPosition(audio.currentTime)
  }

  useEffect(() => {
    function resize() {
      setWide(layout.matches)
      if (layout.matches) { setView(value => value === 'cover' ? 'queue' : value) }
    }
    layout.addEventListener('change', resize)
    return () => layout.removeEventListener('change', resize)
  }, [layout])

  function expand(target: View) {
    setView(target === 'cover' && wide ? 'queue' : target)
    setLevelOpen(false)
    setOpen(true)
  }

  function close() {
    setLevelOpen(false)
    setOpen(false)
  }

  const coverLabel = view === 'cover' ? m.music_lyrics() : !wide ? m.music_cover()
    : view === 'lyrics' ? m.music_queue() : m.music_lyrics()
  const playLabel = !current && !fetching ? m.music_retry() : active ? m.music_pause() : m.music_play()
  const retryTrack = status === 'blocked' || status === 'error' || (!current && !fetching)
  const trackAction = retryTrack ? playLabel : m.music_full()
  const notice = hint || (status === 'blocked' ? (source === 'related' ? m.music_blocked() : m.music_start())
    : status === 'error' ? m.music_stalled() : '')
  const context = source === 'related' ? m.music_matched({ query: work }) : m.music_default()
  const subtitle = notice || (source === 'related' ? context : current?.artist) || (fetching ? m.loading() : m.music_retry())
  const modeLabel = mode === 'order' ? m.music_order() : mode === 'shuffle' ? m.music_shuffle() : m.music_repeat()
  const ModeIcon = mode === 'order' ? ListOrdered : mode === 'shuffle' ? Shuffle : Repeat1
  const progress = duration ? position / duration : 0
  const displayTitle = current ? shortTitle(current) : title
  const disabled = !current && fetching
  const volumeLabel = volume ? m.music_mute() : m.music_unmute()
  const queued = next ? (next.source === 'default' ? playlist : related)[next.index] : null
  const seekBar = <input type="range" aria-label={m.music_seek()} value={Math.min(position, duration)}
    aria-valuetext={formatTime(position)} min={0} max={duration || 1} step="0.1" style={rangeStyle(progress)} disabled={!duration}
    onChange={event => seek(event.currentTarget.valueAsNumber)} />
  const volumeIcon = volume > 0 ? <Volume2 size={18} /> : <VolumeX size={18} />
  const level = <div className="music-level">
    <button type="button" className="music-volume-button" title={m.music_volume()} aria-label={m.music_volume()}
      aria-expanded={levelOpen} onClick={() => setLevelOpen(!levelOpen)}>{volumeIcon}</button>
    <div className="music-volume" data-open={levelOpen}>
      <button type="button" title={volumeLabel} aria-label={volumeLabel} onClick={() => adjust(volume ? 0 : lastVolume.current)}>{volumeIcon}</button>
      <input type="range" step="0.01" min={0} max={1} value={volume} aria-label={m.music_volume()}
        style={rangeStyle(volume)} onChange={event => adjust(event.currentTarget.valueAsNumber)} />
      <span>{Math.round(volume * 100)}%</span>
    </div>
  </div>

  function transport(large: boolean) {
    const size = large ? 24 : 16
    return <>
      <button type="button" className="music-prev" disabled={!current} aria-label={m.music_prev()} title={m.music_prev()}
        onClick={() => step(-1)}><SkipBack size={size} fill="currentColor" /></button>
      <button type="button" className="music-play" disabled={disabled} aria-label={playLabel} title={playLabel} onClick={toggle}>
        {!large && <span className="music-ring" style={rangeStyle(progress)} />}
        <span>{status === 'loading' || disabled ? <LoaderCircle className="animate-spin" size={size + 3} /> : !current ? <RefreshCw size={size} /> : active
          ? <Pause size={size + 1} fill="currentColor" /> : <Play size={size + 1} fill="currentColor" />}</span>
      </button>
      <button type="button" className="music-next" disabled={!current} aria-label={m.music_next()} title={m.music_next()}
        onClick={() => step(1)}><SkipForward size={size} fill="currentColor" /></button>
    </>
  }

  return <div className="music-slot" ref={slot}>
    <div className="sg-music" data-mini={collapsed} data-playing={playing}>
      {collapsed ? <button type="button" className="music-expand" aria-label={m.music_open()} title={title}
        onClick={() => setCollapsed(false)}>
        <span className="music-ring" style={rangeStyle(progress)} />
        <Artwork track={current} /><span className="music-dot"><AudioLines size={13} /></span>
      </button> : <section className="music-bar" data-empty={!current || undefined} aria-label={m.music_player()}>
        <button type="button" className="music-track" aria-haspopup={retryTrack ? undefined : 'dialog'}
          aria-label={current ? `${trackAction} · ${title} · ${subtitle}` : `${trackAction} · ${title}`} title={`${title} · ${trackAction}`}
          onClick={() => { if (retryTrack) { toggle() } else { expand('cover') } }}>
          <span className="music-art"><Artwork track={current} /><span>{retryTrack ? <RefreshCw size={16} /> : <Maximize2 size={16} />}</span></span>
          <span className="music-copy">
            <strong>{displayTitle}</strong>
            <small aria-live="polite" data-notice={Boolean(notice)}>{playing && <Equalizer />}{subtitle}</small>
          </span>
        </button>
        <div className="music-transport">{transport(false)}</div>
        {!open && level}
        <button type="button" className="music-mic" onClick={() => expand('lyrics')} aria-label={m.music_lyrics()} title={m.music_lyrics()}><MicVocal size={17} /></button>
        <button type="button" className="music-list-button" onClick={() => expand('queue')} aria-haspopup="dialog"
          aria-label={m.music_queue()} title={m.music_queue()}><ListMusic size={20} /></button>
        <button type="button" className="music-collapse" title={m.music_collapse()} aria-label={m.music_collapse()}
          onClick={() => { setLevelOpen(false); setCollapsed(true) }}><ChevronDown size={17} /></button>
        <div className="music-scrub">{seekBar}</div>
      </section>}
      <dialog ref={dialog} className="music-stage" data-view={view} aria-label={m.music_player()}
        onCancel={event => { event.preventDefault(); close() }}>
        {open && <>
          <div className="music-halo" aria-hidden="true"><Artwork track={current} /></div>
          <header className="music-head">
            <button type="button" aria-label={m.music_collapse()} onClick={close}><ChevronDown size={22} /></button>
            <span className="music-brand"><AudioLines size={18} />{m.music_now()}</span>
            {level}
          </header>
          <div className="music-board">
            <div className="music-identity">
              <button type="button" className="music-cover" title={coverLabel}
                aria-label={coverLabel} onClick={() => {
                  if (!wide) { setView(view === 'cover' ? 'lyrics' : 'cover') }
                  else { setView(view === 'lyrics' ? 'queue' : 'lyrics') }
                }}>
                <Artwork track={current} />
              </button>
              <div className="music-info">
                <small>{playing && <Equalizer />}{context}</small>
                <h2 title={title}>{displayTitle}</h2>
                <p>{notice || current?.artist || subtitle}</p>
              </div>
            </div>
            <div className="music-views">
              <div className="music-tabs">
                <button type="button" className="music-album-tab" aria-pressed={view === 'cover'} onClick={() => setView('cover')}>{m.music_cover()}</button>
                <button type="button" aria-pressed={view === 'lyrics'} onClick={() => setView('lyrics')}><MicVocal size={16} />{m.music_lyrics()}</button>
                <button type="button" aria-pressed={view === 'queue'} onClick={() => setView('queue')}><ListMusic size={17} /><span className="music-wide-label">{m.music_queue()}</span><span className="music-narrow-label">{m.music_list()}</span></button>
              </div>
              <div className="music-pane">
                {view === 'cover' ? null : view === 'lyrics' ? <Lyrics key={current?.id} track={current} position={position} duration={duration} seek={seek} /> :
                  <MusicQueue key={`${source}:${work}`} resumePlaylist={mode === 'order'} playlist={playlist} playlistMessage={playlistMessage} related={related} fetching={fetching} playing={playing} work={work}
                    current={{ source, index }} next={next} follow={follow} onNext={prioritize} onRetry={() => setFetching(true)}
                    onFollow={on => {
                      if (!on) { cancel() }
                      setFollow(on)
                      remember(autoKey, on ? 'on' : 'off')
                    }}
                    onSelect={item => {
                      cancel()
                      if (item.source === next?.source && item.index === next.index) { prioritize(null) }
                      play(item.source === 'default' ? playlist : related, item.index, item.source)
                    }} />}
              </div>
            </div>
            <div className="music-deck">
              <div className="music-timeline">
                {seekBar}
                <div><span>{formatTime(position)}</span><span>{duration ? formatTime(duration) : '–:––'}</span></div>
              </div>
              <div className="music-controls">
                <button type="button" className="music-mode" aria-label={modeLabel} title={modeLabel} onClick={changeMode}><ModeIcon size={21} /></button>
                {transport(true)}
                <button type="button" className="music-view-toggle" aria-label={view === 'queue' ? m.music_lyrics() : m.music_queue()}
                  onClick={() => setView(view === 'queue' ? 'lyrics' : 'queue')}>
                  {view === 'queue' ? <MicVocal size={21} /> : <ListMusic size={23} />}
                </button>
              </div>
              <div className="music-order" aria-live="polite">{queued
                ? <button type="button" title={m.music_remove_next()} onClick={() => prioritize(null)}>
                    <span>{m.music_up_next()} · {shortTitle(queued)}</span><X size={13} />
                  </button>
                : `${modeLabel}  ·  ${audioQueue.length ? index + 1 : 0} / ${audioQueue.length}`}</div>
            </div>
          </div>
        </>}
      </dialog>
    </div>
  </div>
}
