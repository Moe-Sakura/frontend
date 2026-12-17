import { useQueryClient } from '@tanstack/react-query'
import { minute } from './requestCache'
import { m } from '@/paraglide/messages.js'
import type { VndbInfo } from '@/types/vndb'
import {
  ArrowsClockwiseIcon, CaretDownIcon, ListNumbersIcon, MicrophoneStageIcon, PauseIcon, PlayIcon,
  PlaylistIcon, RepeatOnceIcon, ShuffleIcon, SkipBackIcon, SkipForwardIcon, SpeakerHighIcon,
  SpeakerSlashIcon, SpinnerGapIcon, WaveformIcon, XIcon,
} from '@phosphor-icons/react'
import { createContext, type CSSProperties, type ReactNode, type Ref, useContext, useEffect, useImperativeHandle, useRef, useState } from 'react'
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

// 音频对象和队列跟随布局，路由只挂载缩略入口或播放页。
function usePlayback(ref: Ref<MusicHandle>, hidden: boolean) {
  const client = useQueryClient()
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
  const [mode, setMode] = useState<Mode>(() => {
    const value = stored(modeKey)
    return value === 'shuffle' || value === 'repeat' ? value : 'order'
  })
  const modeRef = useRef(mode)
  const [next, setNext] = useState<Selection | null>(null)
  const nextRef = useRef<(Selection & { tracks: Track[] }) | null>(null)
  const lastVolume = useRef(volume || 0.55)
  const [index, setIndex] = useState(0)
  const [status, setStatus] = useState<Status>('idle')
  const [position, setPosition] = useState(0)
  const [duration, setDuration] = useState(0)
  const [hint, setHint] = useState('')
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

  useEffect(() => {
    if (hidden || !fetching) { return }
    let disposed = false
    void client.fetchQuery({
      queryKey: ['playlist', playlistId],
      staleTime: playlist.length ? 5 * minute : 0,
      queryFn: () => loadTracks('playlist', playlistId, AbortSignal.timeout(20_000)),
    }).then(rows => {
      if (disposed) { return }
      fallback.current = rows
      setPlaylist(rows)
      setPlaylistFailed(false)
    }).catch(() => { if (!disposed) { setPlaylistFailed(true) } })
      .finally(() => { if (!disposed) { setFetching(false) } })
    return () => { disposed = true }
  }, [client, fetching, hidden, playlist.length])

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

  const progress = duration ? position / duration : 0
  function select(item: Selection) {
    cancel()
    if (item.source === next?.source && item.index === next.index) { prioritize(null) }
    play(item.source === 'default' ? playlist : related, item.index, item.source)
  }
  function changeFollow(on: boolean) {
    if (!on) { cancel() }
    setFollow(on)
    remember(autoKey, on ? 'on' : 'off')
  }

  return {
    current, title, playing, progress, position, duration, volume, source, work, index, mode, next, follow,
    playlist, playlistMessage, related, fetching, active, status, hint, queueLength: audioQueue.length,
    step, toggle, changeMode, adjust, seek, prioritize, select, changeFollow,
    retry: () => setFetching(true), mute: () => adjust(volume ? 0 : lastVolume.current),
  }
}

const MusicContext = createContext<ReturnType<typeof usePlayback> | null>(null)

export function MusicProvider({ ref, hidden, children }: { ref: Ref<MusicHandle>; hidden: boolean; children: ReactNode }) {
  const player = usePlayback(ref, hidden)
  return <MusicContext value={player}>{children}</MusicContext>
}

function useMusic() {
  const player = useContext(MusicContext)
  if (!player) { throw new Error('Missing MusicProvider') }
  return player
}

export function MusicDock({ onOpen }: { onOpen: () => void }) {
  const { current, title, playing, progress } = useMusic()
  return <div className="media-dock sg-music" data-playing={playing}>
    <button type="button" className="music-expand" aria-label={m.music_open()} title={`${m.music_open()} · ${title}`} onClick={onOpen}>
      <span className="music-ring" style={rangeStyle(progress)} />
      <Artwork track={current} /><span className="music-dot">{playing ? <Equalizer /> : <WaveformIcon size={13} />}</span>
    </button>
  </div>
}

export function MusicStage({ onBack }: { onBack: () => void }) {
  const { current, title, playing, progress, position, duration, volume, source, work, index, mode, next, follow,
    playlist, playlistMessage, related, fetching, active, status, hint, queueLength, step, toggle, changeMode,
    adjust, seek, prioritize, select, changeFollow, retry, mute } = useMusic()
  const [levelOpen, setLevelOpen] = useState(false)
  const [layout] = useState(() => window.matchMedia('(min-width: 1080px), (min-width: 530px) and (max-height: 530px)'))
  const [wide, setWide] = useState(layout.matches)
  const [view, setView] = useState<View>(() => layout.matches ? 'queue' : 'cover')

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
    function resize() {
      setWide(layout.matches)
      if (layout.matches) { setView(value => value === 'cover' ? 'queue' : value) }
    }
    layout.addEventListener('change', resize)
    return () => layout.removeEventListener('change', resize)
  }, [layout])

  const coverLabel = view === 'cover' ? m.music_lyrics() : !wide ? m.music_cover()
    : view === 'lyrics' ? m.music_queue() : m.music_lyrics()
  const playLabel = !current && !fetching ? m.music_retry() : active ? m.music_pause() : m.music_play()
  const notice = hint || (status === 'blocked' ? (source === 'related' ? m.music_blocked() : m.music_start())
    : status === 'error' ? m.music_stalled() : '')
  const context = source === 'related' ? m.music_matched({ query: work }) : m.music_default()
  const subtitle = notice || (source === 'related' ? context : current?.artist) || (fetching ? m.loading() : m.music_retry())
  const modeLabel = mode === 'order' ? m.music_order() : mode === 'shuffle' ? m.music_shuffle() : m.music_repeat()
  const ModeIcon = mode === 'order' ? ListNumbersIcon : mode === 'shuffle' ? ShuffleIcon : RepeatOnceIcon
  const displayTitle = current ? shortTitle(current) : title
  const disabled = !current && fetching
  const volumeLabel = volume ? m.music_mute() : m.music_unmute()
  const queued = next ? (next.source === 'default' ? playlist : related)[next.index] : null
  const seekBar = <input type="range" aria-label={m.music_seek()} value={Math.min(position, duration)}
    aria-valuetext={formatTime(position)} min={0} max={duration || 1} step="0.1" style={rangeStyle(progress)} disabled={!duration}
    onChange={event => seek(event.currentTarget.valueAsNumber)} />
  const volumeIcon = volume > 0 ? <SpeakerHighIcon size={18} /> : <SpeakerSlashIcon size={18} />
  const level = <div className="music-level">
    <button type="button" className="music-volume-button" title={m.music_volume()} aria-label={m.music_volume()}
      aria-expanded={levelOpen} onClick={() => setLevelOpen(!levelOpen)}>{volumeIcon}</button>
    <div className="music-volume" data-open={levelOpen}>
      <button type="button" title={volumeLabel} aria-label={volumeLabel} onClick={mute}>{volumeIcon}</button>
      <input type="range" step="0.01" min={0} max={1} value={volume} aria-label={m.music_volume()}
        style={rangeStyle(volume)} onChange={event => adjust(event.currentTarget.valueAsNumber)} />
      <span>{Math.round(volume * 100)}%</span>
    </div>
  </div>

  return <section className="sg-music music-stage" data-playing={playing} data-view={view} aria-label={m.music_player()}>
    <h1 className="sr-only">{m.music_player()}</h1>
    <div className="music-halo" aria-hidden="true"><Artwork track={current} /></div>
    <header className="music-head">
      <button type="button" aria-label={m.music_collapse()} onClick={onBack}><CaretDownIcon size={22} /></button>
      <span className="music-brand"><WaveformIcon size={18} />{m.music_now()}</span>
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
          <button type="button" aria-pressed={view === 'lyrics'} onClick={() => setView('lyrics')}><MicrophoneStageIcon size={16} />{m.music_lyrics()}</button>
          <button type="button" aria-pressed={view === 'queue'} onClick={() => setView('queue')}><PlaylistIcon size={17} /><span className="music-wide-label">{m.music_queue()}</span><span className="music-narrow-label">{m.music_list()}</span></button>
        </div>
        <div className="music-pane">
          {view === 'cover' ? null : view === 'lyrics' ? <Lyrics key={current?.id} track={current} position={position} duration={duration} seek={seek} /> :
            <MusicQueue key={`${source}:${work}`} resumePlaylist={mode === 'order'} playlist={playlist} playlistMessage={playlistMessage} related={related} fetching={fetching} playing={playing} work={work}
              current={{ source, index }} next={next} follow={follow} onNext={prioritize} onRetry={retry}
              onFollow={changeFollow} onSelect={select} />}
        </div>
      </div>
      <div className="music-deck">
        <div className="music-timeline">
          {seekBar}
          <div><span>{formatTime(position)}</span><span>{duration ? formatTime(duration) : '–:––'}</span></div>
        </div>
        <div className="music-controls">
          <button type="button" className="music-mode" aria-label={modeLabel} title={modeLabel} onClick={changeMode}><ModeIcon size={21} /></button>
          <button type="button" className="music-prev" disabled={!current} aria-label={m.music_prev()} title={m.music_prev()}
            onClick={() => step(-1)}><SkipBackIcon size={24} weight="fill" /></button>
          <button type="button" className="music-play" disabled={disabled} aria-label={playLabel} title={playLabel} onClick={toggle}>
            <span>{status === 'loading' || disabled ? <SpinnerGapIcon className="animate-spin" size={27} /> : !current ? <ArrowsClockwiseIcon size={24} /> : active
              ? <PauseIcon size={25} weight="fill" /> : <PlayIcon size={25} weight="fill" />}</span>
          </button>
          <button type="button" className="music-next" disabled={!current} aria-label={m.music_next()} title={m.music_next()}
            onClick={() => step(1)}><SkipForwardIcon size={24} weight="fill" /></button>
          <button type="button" className="music-view-toggle" aria-label={view === 'queue' ? m.music_lyrics() : m.music_queue()}
            onClick={() => setView(view === 'queue' ? 'lyrics' : 'queue')}>
            {view === 'queue' ? <MicrophoneStageIcon size={21} /> : <PlaylistIcon size={23} />}
          </button>
        </div>
        <div className="music-order" aria-live="polite">{queued
          ? <button type="button" title={m.music_remove_next()} onClick={() => prioritize(null)}>
              <span>{m.music_up_next()} · {shortTitle(queued)}</span><XIcon size={13} />
            </button>
          : `${modeLabel}  ·  ${queueLength ? index + 1 : 0} / ${queueLength}`}</div>
      </div>
    </div>
  </section>
}
