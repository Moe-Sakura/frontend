import { Button } from '@cloudflare/kumo/components/button'
import { Loader } from '@cloudflare/kumo/components/loader'
import { Toolbar } from '@cloudflare/kumo/components/toolbar'
import { m } from '@/paraglide/messages.js'
import { getLocale, getTextDirection } from '@/paraglide/runtime.js'
import {
  ChatsIcon, ClockCounterClockwiseIcon, DownloadIcon, GameControllerIcon, GearIcon, InfoIcon,
  MagnifyingGlassIcon, ShareNetworkIcon, WrenchIcon,
} from '@phosphor-icons/react'
import { AnimatePresence } from 'motion/react'
import { MotionPanel, ripple, useNavigationMotion, Wallpaper } from './pageMotion'
import { NavLink, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router'
import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useStore } from 'zustand'
import { lookupWork } from './workSession'
import { shouldFallBackFromApi } from '@/utils/apiHealth'
import { copyText } from './clipboard'
import { useWallpaper } from './useWallpaper'
import { DEFAULT_API_CONFIG } from './preferencesDefaults'
import { applyCustomCSS, applyCustomHTML, applyCustomJS, loadCustomCSS, watchSystemTheme, applyTheme } from '@/utils/theme'
import { loadSearchHistory, saveAllSearchHistory, saveSearchHistory } from '@/utils/persistence'
import { applyAppearance, readAppearance } from './appearance'
import { getPreferences } from './preferences'
import { MusicDock, MusicProvider, type MusicHandle } from './MusicPlayer'
import { SearchStats, StatsProvider } from './StatsCorner'
import { ShortcutList } from './ShortcutList'
import { usePurchases } from './usePurchases'
import { Dialog } from './ui/dialog'
import { clearSearchLocation, hasSearchLocation, readSearchLocation, readSitePanel, searchPaths, writeSearchLocation, writeSitePanel } from './searchLocation'
import { useModeSearch } from './useModeSearch'
import { recordSurveySearch } from './survey'
import type { SearchMode, SearchRequest, SearchSnapshot } from './searchSession'
import { playSelect, playSwipe, playTap, playTransitionUp, playTransitionDown, playNotification, playCelebration, playCaution, syncSoundWithSettings } from '@/composables/useSound'
import './shell.css'
import './app.css'

export const searchModes = [
  { value: 'game', to: searchPaths.game, label: m.game_mode, icon: GameControllerIcon },
  { value: 'patch', to: searchPaths.patch, label: m.patch_mode, icon: WrenchIcon },
] as const
const searchTab = { to: '/', label: m.search, icon: MagnifyingGlassIcon }
const activityTabs = [
  { to: '/community', label: m.nav_community, icon: ChatsIcon },
  { to: '/history', label: m.nav_history, icon: ClockCounterClockwiseIcon },
]
const moreTabs = [
  { to: '/settings', label: m.settings, icon: GearIcon },
  { to: '/about', label: m.nav_about, icon: InfoIcon },
]

const railTabs = [...searchModes, ...activityTabs, ...moreTabs]
const bottomTabs = [...activityTabs, searchTab, ...moreTabs]

const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
function subscribeToMotion(change: () => void) {
  motionPreference.addEventListener('change', change)
  return () => motionPreference.removeEventListener('change', change)
}

// 搜索流、播放器和完成后的副作用由常驻布局持有，路由只决定当前内容。
function useAppController() {
  const location = useLocation()
  const navigate = useNavigate()
  const reducedMotion = useSyncExternalStore(subscribeToMotion, () => motionPreference.matches)
  const [locale, setAppLocale] = useState(getLocale)
  const params = new URLSearchParams(location.search)
  const path = location.pathname.replace(/\/+$/, '') || '/'
  const home = path === searchPaths.game || path === searchPaths.patch
  const [lastMode, setLastMode] = useState<SearchMode>('game')
  const mode = home ? (path === searchPaths.patch ? 'patch' : 'game') : lastMode
  const searchPath = searchPaths[mode]
  const pageTitle = !home ? m.site_title({}, { locale })
    : mode === 'patch' ? m.patch_search_title({}, { locale }) : m.game_search_title({}, { locale })
  const [keyboard, setKeyboard] = useState(false)
  const [historyVersion, refreshHistory] = useState(0)
  const positions = useRef(new Map<string, number>())
  const focusSearch = useRef(false)
  const content = useRef<HTMLElement>(null)
  const preferences = getPreferences()
  const settings = useStore(preferences)
  const [appearance, setAppearance] = useState(readAppearance)
  const [navigationOpen, setNavigationOpen] = useState(false)
  const [smallScreen] = useState(() => window.matchMedia('(max-width: 767px)'))
  const [mobile, setMobile] = useState(smallScreen.matches)

  useEffect(() => {
    function update() { setMobile(smallScreen.matches) }
    smallScreen.addEventListener('change', update)
    return () => { smallScreen.removeEventListener('change', update) }
  }, [smallScreen])

  const animations = settings.enableAnimations && !reducedMotion
  const [announcement, setAnnouncement] = useState('')
  const [manualShare, setManualShare] = useState('')
  const [manualImage, setManualImage] = useState<HTMLImageElement | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const scrollTarget = useRef<SearchRequest | null>(null)
  const music = useRef<MusicHandle>(null)
  const gameRequest = useRef<SearchRequest | null>(null)
  const onComplete = useCallback((request: SearchRequest, resultCount: number) => {
    playCelebration()
    const label = request.mode === 'patch' ? m.patch_mode() : m.game_mode()
    setAnnouncement(`${label} · ${m.search_finished({ count: resultCount })}`)
    const invite = recordSurveySearch(preferences.getSnapshot().enableNotifications)
    saveSearchHistory({ query: request.query, mode: request.mode, resultCount, timestamp: Date.now() })
    refreshHistory(value => value + 1)
    const history = loadSearchHistory()
    if (history.length > 50) { saveAllSearchHistory(history.slice(0, 50)) }
    return invite
  }, [preferences])
  const incoming = hasSearchLocation(params) ? readSearchLocation(params, path) : null
  if (incoming && !params.has('api')) { incoming.api = settings.customApi }
  const game = useModeSearch('game', settings, incoming, onComplete)
  const patch = useModeSearch('patch', settings, incoming, onComplete)
  const searches = { game, patch }
  const active = searches[mode]
  const { state, session, draft, updateDraft, work, filters, surveyOpen, setSurveyOpen } = active
  const changeGameApi = game.changeApi
  const changePatchApi = patch.changeApi
  const changeApi = useCallback((api: string, previous?: string) => {
    changeGameApi(api, previous)
    changePatchApi(api, previous)
  }, [changeGameApi, changePatchApi])
  const updateGame = game.updateDraft
  const updatePatch = patch.updateDraft
  const pending = new Map<string, SearchSnapshot['progress']>()
  for (const search of [game, patch]) {
    if (search.state.status === 'loading') {
      pending.set(mobile ? searchTab.to : searchPaths[search.draft.mode], search.state.progress)
    }
  }
  const purchases = usePurchases(work, state.request, draft, settings.vndbApiBaseUrl || DEFAULT_API_CONFIG.vndbApiBaseUrl)
  const loading = state.status === 'loading'
  const progress = state.progress.total > 0
    ? Math.min(100, 100 * state.progress.current / state.progress.total)
    : 0

  useEffect(() => {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : locale
    document.documentElement.dir = getTextDirection(locale)
    document.title = `SearchGal - ${pageTitle}`
  }, [locale, pageTitle])

  useEffect(() => { syncSoundWithSettings(settings.enableSound) }, [settings.enableSound])

  useEffect(() => {
    applyAppearance(appearance)
    return watchSystemTheme((next) => {
      if (appearance.themeMode === 'system') { applyTheme(next) }
    })
  }, [appearance])

  useEffect(() => {
    applyCustomCSS(settings.customCSS || loadCustomCSS())
    applyCustomHTML(settings.customHTML)
  }, [settings.customCSS, settings.customHTML])

  useEffect(() => {
    applyCustomJS(settings.customJS)
  }, [settings.customJS])

  const background = useWallpaper(settings.backgroundImageApiUrl, draft.query, mobile)

  const previousPath = useRef(path)
  const target = useCallback((pathname: string) => ({
    pathname,
    search: writeSitePanel(clearSearchLocation(new URLSearchParams(location.search)), null).toString(),
  }), [location.search])

  // 旧的分享参数、站点面板和 Artalk 邮件直达链接继续工作。
  useEffect(() => {
    const query = new URLSearchParams(location.search)
    const panel = readSitePanel(query, location.hash)
    const incoming = hasSearchLocation(query)
    const parsed = readSearchLocation(query, path)
    if (incoming) {
      const next = { ...parsed, api: query.has('api') ? parsed.api : settings.customApi }
      if (next.mode === 'patch') { updatePatch(next) } else { updateGame(next) }
      setLastMode(next.mode)
    }
    if (panel === 'keyboard') { setKeyboard(true) }
    const destination = panel === 'comments' ? '/community/comments' : panel === 'chat' ? '/community'
      : panel === 'settings' || panel === 'history' ? `/${panel}` : incoming && home ? searchPaths[parsed.mode] : path
    if (!incoming && !query.has('panel') && destination === path) { return }
    void navigate({ ...target(destination), hash: location.hash }, { replace: true, state: location.state })
  }, [location.hash, location.search, location.state, path, home, navigate, settings.customApi, target, updateGame, updatePatch])

  useEffect(() => {
    const previous = history.scrollRestoration
    history.scrollRestoration = 'manual'
    return () => { history.scrollRestoration = previous }
  }, [])

  const showUsage = path === '/about' && location.hash === '#usage'
  useLayoutEffect(() => {
    setNavigationOpen(false)
    setKeyboard(false)
    if (home) { setLastMode(mode) }
    scrollTarget.current = null
    setManualShare('')
    // 从搜索页直达须知时，忽略上一次在友情链接区的滚动位置。
    const y = showUsage ? 0 : positions.current.get(path) ?? 0
    window.scrollTo({ top: y, behavior: 'instant' })
    if (home && focusSearch.current) {
      focusSearch.current = false
      inputRef.current?.focus({ preventScroll: true })
    } else if (!home || !content.current?.contains(document.activeElement)) {
      content.current?.focus({ preventScroll: true })
    }
    const save = () => positions.current.set(path, window.scrollY)
    window.addEventListener('scroll', save, { passive: true })
    return () => window.removeEventListener('scroll', save)
  }, [path, showUsage, home, mode])

  function goSearch(focus = false, nextMode = mode) {
    const destination = searchPaths[nextMode]
    if (focus) { positions.current.set(destination, 0) }
    if (path === destination) {
      if (focus) { inputRef.current?.focus() }
      return
    }
    focusSearch.current = focus
    void navigate(target(destination))
  }

  function selectHistory(query: string, selected: SearchMode) {
    const search = searches[selected]
    search.updateDraft({ ...search.draft, query })
    goSearch(true, selected)
  }

  function openPage(pathname: string) {
    void navigate(target(pathname), { state: { fromApp: true } })
  }

  function openWork() {
    if (work?.id) { openPage(`/game/${work.id}`) }
  }

  function openPurchase(id: string) {
    openPage(`/game/${id}/purchase`)
  }

  function back() {
    if (location.state?.fromApp || location.state?.fromSearch) {
      void navigate(-1)
      return
    }
    // 直接打开购买链接时返回对应作品，直接打开播放器时返回首页。
    const game = path.match(/^(\/game\/v[1-9]\d*)\/purchase$/)?.[1]
    void navigate(target(game ?? '/'), { replace: true })
  }

  const closeOverlay = useCallback(() => setKeyboard(false), [])

  useEffect(() => {
    if (previousPath.current === path) { return }
    previousPath.current = path
    if (home) { playTransitionDown() } else { playTransitionUp() }
  }, [path, home])

  useEffect(() => {
    if (!announcement) { return }
    const timer = window.setTimeout(() => setAnnouncement(''), 3000)
    return () => window.clearTimeout(timer)
  }, [announcement])

  useEffect(() => {
    const selected = draft.api.trim()
    if (!/^https?:\/\//i.test(selected)) { return }
    let active = true
    queueMicrotask(async () => {
      if (!active) { return }
      const fallback = await shouldFallBackFromApi(selected)
      if (!active || !fallback) { return }
      // 探活只改变对应的节点，不覆盖等待期间输入的新关键词或另一条已保存配置。
      changeApi('', selected)
      if (preferences.getSnapshot().customApi === selected) { preferences.update({ customApi: '' }) }
      setAnnouncement(m.backend_fallback())
    })
    return () => { active = false }
  }, [draft.api, preferences, changeApi])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const el = event.target
      if (el instanceof HTMLElement && (el.isContentEditable || el.closest('input:not([type=range]), textarea, select, .atk-layer-wrap'))) { return }
      if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || event.defaultPrevented) { return }
      const key = event.key.toLowerCase()
      if (keyboard) {
        if (key === '?') { closeOverlay() }
        return
      }
      if (document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"], .atk-layer-wrap')) { return }
      const routes: Record<string, string> = { ',': '/settings', c: '/community', y: '/history' }
      if (key === '/') {
        event.preventDefault()
        playTap()
        goSearch(true)
      } else if (routes[key]) {
        event.preventDefault()
        void navigate(target(path.startsWith(routes[key]) ? searchPath : routes[key]))
      } else if (key === 'v' && path.startsWith('/game/')) { goSearch() }
      else if (key === 'v' && work?.id) { openWork() }
      else if (key === '?') { setKeyboard(true) }
      else if (key === 'escape' && !home) {
        if (path === '/music' || path.startsWith('/game/')) { back() } else { goSearch() }
      }
      else if (key === 'h' && !home) { goSearch(true) }
      else if (home) {
        switch (key) {
        case 'n': document.getElementById('platform-navigation')?.click(); break
        case 'h': {
          playSwipe()
          setNavigationOpen(false)
          window.scrollTo({ top: 0, behavior: animations ? 'smooth' : 'auto' })
          break
        }
        case 't': playSwipe(); window.scrollTo({ top: 0, behavior: animations ? 'smooth' : 'auto' }); break
        case '[':
        case ']': {
          playSwipe()
          const cards = Array.from(document.querySelectorAll('.result-card'))
          const offset = Number.parseFloat(getComputedStyle(cards[0] ?? document.body).scrollMarginTop) || 0
          const candidate = event.key === '['
            ? cards.reverse().find((card) => card.getBoundingClientRect().top < offset - 6)
            : cards.find((card) => card.getBoundingClientRect().top > offset + 6)
          candidate?.scrollIntoView({ behavior: animations ? 'smooth' : 'auto' })
          break
        }
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey) }
  })

  // 仅发起搜索的页面自动滚到结果，手动导航后恢复上次阅读位置。
  useEffect(() => {
    if (!state.request || scrollTarget.current !== state.request || (!state.platforms.size && !surveyOpen)) { return }
    if (state.status !== 'complete' && state.platforms.size < 3) { return }
    if (!home || keyboard) { scrollTarget.current = null; return }
    // 等搜索框的焦点滚动和邀请卡布局完成，避免 Firefox 把视口拉回输入框。
    const frame = window.requestAnimationFrame(() => {
      if (scrollTarget.current !== state.request) { return }
      scrollTarget.current = null
      document.getElementById('results')?.scrollIntoView({ behavior: animations ? 'smooth' : 'instant' })
    })
    return () => window.cancelAnimationFrame(frame)
  }, [animations, home, keyboard, state.request, state.status, state.platforms.size, surveyOpen])

  function startSearch(input = draft) {
    const request = active.start(input)
    if (!request) { return }
    playSwipe()
    setManualShare('')
    setAnnouncement('')
    scrollTarget.current = request
    if (request.mode === 'game') {
      gameRequest.current = request
      music.current?.cancel()
      const details = lookupWork(request.query).catch(() => null)
      music.current?.match(request.query, details)
      void details.then(value => {
        if (gameRequest.current === request) { game.setWork(value) }
      })
    }
    return request
  }

  function cancelSearch() {
    if (mode === 'game') {
      music.current?.cancel()
      gameRequest.current = null
    }
    scrollTarget.current = null
    session.cancel()
  }

  function saveBackground() {
    if (!background) { return }
    playSwipe()
    if (!background.filename) {
      setManualImage(background.image)
      return
    }
    const link = document.createElement('a')
    link.href = background.image.src
    link.download = background.filename
    link.click()
    setAnnouncement(m.background_saved())
  }

  async function shareSearch() {
    if (!state.request) { return }
    playTap()
    const url = new URL(searchPaths[state.request.mode], window.location.origin)
    url.search = writeSearchLocation(url.searchParams, state.request).toString()
    if (await copyText(url.href)) {
      playNotification()
      setManualShare('')
      setAnnouncement(m.link_copied())
    } else {
      playCaution()
      setManualShare(url.href)
    }
  }

  const pageActions = <>
    {state.platforms.size > 0 && <Toolbar.Button type="button" shape="square" className="fab-button share-btn"
      title={m.share()} aria-label={m.share()} onClick={() => { void shareSearch() }}>
      <ShareNetworkIcon size={20} />
    </Toolbar.Button>}
    {background && <Toolbar.Button type="button" shape="square" className="fab-button wallpaper-save"
      title={background.filename ? m.background_save() : m.save_original()} aria-label={m.background_save()} onClick={saveBackground}>
      <DownloadIcon size={19} />
    </Toolbar.Button>}
  </>

  return {
    animations, settings, appearance, setAppearance, locale, setAppLocale, preferences, draft, updateDraft,
    state, session, startSearch, cancelSearch, loading, progress, work, purchases, openWork, filters, historyVersion,
    goSearch, searchPath, pageTitle, selectHistory, changeApi, pending, inputRef, surveyOpen, setSurveyOpen, navigationOpen, setNavigationOpen, mobile, target,
    home, keyboard, openPage, openPurchase, back, closeOverlay, background, pageActions, music,
    announcement, manualShare, setManualShare, manualImage, setManualImage, content, path,
  }
}

export function useApp() {
  return useOutletContext<ReturnType<typeof useAppController>>()
}

// 不支持 CORS 的随机图源只能移动当前图片节点，重新指定 src 会换图。
function OriginalImage({ image }: { image: HTMLImageElement }) {
  const mount = useCallback((node: HTMLDivElement | null) => {
    if (!node) { return }
    const parent = image.parentElement
    node.append(image)
    return () => { parent?.append(image) }
  }, [image])
  return <div className="wallpaper-original">
    <div ref={mount} />
    <p>{m.save_original()}</p>
  </div>
}

export function AppLayout() {
  const app = useAppController()
  const { animations, settings, locale, state, home, keyboard, closeOverlay, music, target,
    pending, searchPath, path, background, pageActions, announcement, manualShare, setManualShare, manualImage, setManualImage } = app
  const page = home ? 'search' : path.split('/')[1]
  const community = page === 'community'
  const player = page === 'music'
  const detail = path.startsWith('/game/')
  const pages = app.mobile ? bottomTabs : railTabs
  const activePath = home || detail ? (app.mobile ? searchTab.to : searchPath) : path
  const index = pages.findIndex(({ to }) => activePath === to || activePath.startsWith(`${to}/`))
  const step = player ? pages.length : index + (path.endsWith('/purchase') ? 0.75 : detail ? 0.5 : 0)
  const nav = useNavigationMotion(index, animations)
  return <StatsProvider animations={animations}><MusicProvider ref={music} hidden={community}>
    <div dir={getTextDirection(locale)} className="searchgal-provider min-h-screen relative" data-page={page} data-wallpaper={Boolean(background)} data-animations={animations ? 'on' : 'off'}
      onPointerDownCapture={animations ? ripple : undefined}>
      <div id="background-container" className="fixed inset-0 z-background overflow-hidden gpu-layer">
        <div id="background-pattern" className={`absolute inset-0 transition-opacity duration-800 ${background ? 'opacity-0' : ''}`} />
        <AnimatePresence>{background && <Wallpaper key={background.image.src} image={background.image} animations={animations} />}</AnimatePresence>
        <div className="wallpaper-overlay absolute inset-0 z-backdrop" />
      </div>
      <aside className="app-rail">
        <NavLink className="app-brand" to={target(searchPath)}><span><GameControllerIcon weight="bold" size={22} /></span>SearchGal</NavLink>
        <div className="rail-body">
          <nav ref={nav} aria-label={m.site_title()} className="app-nav">
            {pages.map(({ to, label, icon: Icon }, position) => {
              const bottomSearch = app.mobile && to === searchTab.to
              const destination = bottomSearch ? searchPath : to
              const progress = pending.get(to)
              return <NavLink key={to} end={destination === searchPaths.game} to={target(destination)}
                onClick={() => { playSelect(); if (destination === path) { window.scrollTo({ top: 0, behavior: animations ? 'smooth' : 'instant' }) } }}
                className={position === index ? 'app-link selected' : 'app-link'}>
                {position === index && <span className="nav-selection" aria-hidden="true" />}
                <Icon aria-hidden size={20} className={bottomSearch ? 'nav-search-icon' : undefined}
                  weight={bottomSearch ? 'bold' : undefined} />
                <span>{label()}</span>
                {progress && <span className="nav-progress"><Loader aria-label={m.loading()} size="sm" />{progress.total > 0 && <b>{progress.current}/{progress.total}</b>}</span>}
              </NavLink>
            })}
          </nav>
          {!app.mobile && <SearchStats mode={app.draft.mode} sidebar />}
        </div>
        {!community && !player && <MusicDock onOpen={() => app.openPage('/music')} />}
      </aside>
      <header className="app-header">
        {!home && !community && !player && (background || state.platforms.size > 0) && (
          <Toolbar orientation="vertical" className="search-command-bar z-floating" aria-label={m.site_title()}>{pageActions}</Toolbar>
        )}
        <output className={settings.enableNotifications && announcement ? 'sg-feedback' : 'sr-only'}>{announcement}</output>
      </header>
      {manualShare && <div className="sg-fallback space-y-2" role="status">
        <label className="block">{m.share_copy_error()}
          <input className="block w-full rounded border p-2" readOnly value={manualShare} onFocus={(event) => event.currentTarget.select()} />
        </label>
        <Button type="button" size="sm" variant="secondary" onClick={() => { setManualShare('') }}>{m.close()}</Button>
      </div>}
      <main className="app-main" ref={app.content} tabIndex={-1}>
        <Suspense fallback={<div className="route-loader"><Loader aria-label={m.loading()} /></div>}>
          {/* 返回搜索时沿用标题、表单和结果的独立入场，不移动固定工具栏。 */}
          <MotionPanel className="route-content" step={step} enabled={animations && !home} horizontal={app.mobile}>
            <Outlet context={app} />
          </MotionPanel>
        </Suspense>
      </main>
      <AnimatePresence mode="wait" custom={animations}>
        {manualImage && <Dialog key="wallpaper" panel="image" title={m.background_save()} animations={animations} onClose={() => setManualImage(null)}>
          <OriginalImage image={manualImage} />
        </Dialog>}
        {keyboard && <Dialog key="keyboard" panel="keyboard" title={m.keyboard()} animations={animations} onClose={closeOverlay}>
          <ShortcutList compact />
        </Dialog>}
      </AnimatePresence>
    </div>
  </MusicProvider></StatsProvider>
}
