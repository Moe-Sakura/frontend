import { Badge } from '@cloudflare/kumo/components/badge'
import { Banner } from '@cloudflare/kumo/components/banner'
import { Button } from '@cloudflare/kumo/components/button'
import { InputGroup } from '@cloudflare/kumo/components/input-group'
import { Link as KumoLink } from '@cloudflare/kumo/components/link'
import { Loader } from '@cloudflare/kumo/components/loader'
import { Meter } from '@cloudflare/kumo/components/meter'
import { Popover } from '@cloudflare/kumo/components/popover'
import { Tabs } from '@cloudflare/kumo/components/tabs'
import { Toolbar } from '@cloudflare/kumo/components/toolbar'
import { m } from '@/paraglide/messages.js'
import { getLocale, getTextDirection, setLocale } from '@/paraglide/runtime.js'
import { ArrowUp, Grid3X3, Download, Gamepad2, History, Info, Keyboard, MessageCircle, CornerDownLeft, Wrench, Search, Settings, Share2, ShoppingCart, X } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import * as motion from 'motion/react-m'
import { enter, ripple, Wallpaper } from './pageMotion'
import { useLocation, useNavigate } from 'react-router'
import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { searchGameStream } from '@/api/search'
import { fetchVndbData } from '@/api/vndb'
import { DEFAULT_API_CONFIG } from './preferencesDefaults'
import { applyCustomCSS, applyCustomHTML, applyCustomJS, loadCustomCSS, saveCustomCSS, watchSystemTheme, applyTheme } from '@/utils/theme'
import { loadSearchHistory, loadSearchState, saveAllSearchHistory, saveSearchHistory, saveSearchState } from '@/utils/persistence'
import { applyAppearance, readAppearance, saveAppearance } from './appearance'
import { getPreferences } from './preferences'
import { getPlatformIconComponent, Results } from './Results'
import { GithubIcon } from './GithubIcon'
import { StatsCorner } from './StatsCorner'
import { SHORTCUT_GROUPS } from '@/config/shortcuts'
import { usePurchases } from './usePurchases'
import { UsageNotice } from './UsageNotice'
import { LinkButton } from './ui/button'
import { Dialog } from './ui/dialog'
import type { VndbInfo } from '@/types/vndb'
import { clearSearchLocation, hasSearchLocation, readSearchLocation, readSitePanel, writeSearchLocation, writeSitePanel } from './searchLocation'
import { readSearchDraft, saveSearchDraft } from './searchDraft'
import type { SitePanel } from './searchLocation'
import { createSearchSession } from './searchSession'
import type { SearchRequest } from './searchSession'
import { playSwipe, playSelect, playType, syncSoundWithSettings } from '@/composables/useSound'
import './shell.css'

const SettingsPanel = lazy(() => import('./SettingsPanel').then(({ SettingsPanel }) => ({ default: SettingsPanel })))
const HistoryPanel = lazy(() => import('./HistoryPanel').then(({ HistoryPanel }) => ({ default: HistoryPanel })))
const CommentsPanel = lazy(() => import('./CommentsPanel').then(({ CommentsPanel }) => ({ default: CommentsPanel })))
const VndbPanel = lazy(() => import('./VndbPanel').then(({ VndbPanel }) => ({ default: VndbPanel })))

const PurchasePanel = lazy(() => import('./PurchasePanel').then(({ PurchasePanel }) => ({ default: PurchasePanel })))

type WorkPanel = 'vndb' | 'purchase'

const panelTitles: Record<SitePanel, () => string> = {
  settings: m.panel_settings,
  history: m.history,
  comments: m.comments,
  keyboard: m.keyboard,
}

const sitePanelState = { searchGalPanel: true }

const modes = [
  { value: 'game', label: m.game_mode, Icon: Gamepad2 },
  { value: 'patch', label: m.patch_mode, Icon: Wrench },
] as const

const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)')
function subscribeToMotion(change: () => void) {
  motionPreference.addEventListener('change', change)
  return () => motionPreference.removeEventListener('change', change)
}

export function SearchPage() {
  const location = useLocation()
  const navigate = useNavigate()
  const reducedMotion = useSyncExternalStore(subscribeToMotion, () => motionPreference.matches)
  const [locale, setAppLocale] = useState(getLocale)
  const params = new URLSearchParams(location.search)
  const sitePanel = readSitePanel(params)
  const preferences = getPreferences()
  const settings = useSyncExternalStore(preferences.subscribe, preferences.getSnapshot)
  const [appearance, setAppearance] = useState(readAppearance)
  const [navigationOpen, setNavigationOpen] = useState(false)
  const [smallScreen] = useState(() => window.matchMedia('(max-width: 767px)'))
  const [horizontalTools, setHorizontalTools] = useState(smallScreen.matches)

  useEffect(() => {
    function update() { setHorizontalTools(smallScreen.matches) }
    smallScreen.addEventListener('change', update)
    return () => { smallScreen.removeEventListener('change', update) }
  }, [smallScreen])

  const [saved] = useState(loadSearchState)
  const [draft, setDraft] = useState<SearchRequest>(() => {
    if (hasSearchLocation(params)) {
      const incoming = readSearchLocation(params)
      return { ...incoming, api: params.has('api') ? incoming.api : settings.customApi }
    }
    const lastDraft = readSearchDraft()
    if (lastDraft) { return lastDraft }
    if (saved) {
      return { query: saved.searchQuery, mode: saved.searchMode, api: saved.customApi }
    }
    return { query: '', mode: 'game', api: settings.customApi }
  })
  const [workPanel, setWorkPanel] = useState<WorkPanel | null>(null)
  const panel = sitePanel ?? workPanel
  const animations = settings.enableAnimations && !reducedMotion
  const [background, setBackground] = useState('')
  const [announcement, setAnnouncement] = useState('')
  const restore = saved && draft.query === saved.searchQuery && draft.mode === saved.searchMode && draft.api === saved.customApi
  const [work, setWork] = useState<VndbInfo | null>(() => restore ? saved.vndbInfo : null)
  const inputRef = useRef<HTMLInputElement>(null)
  const scrollTarget = useRef<SearchRequest | null>(null)
  const lastSaved = useRef<SearchRequest | null>(null)
  const lastTypingSound = useRef(0)
  const searchRequest = useRef<SearchRequest | null>(null)
  const [session] = useState(() => createSearchSession(searchGameStream, restore ? {
    request: { query: saved.searchQuery, mode: saved.searchMode, api: saved.customApi },
    status: 'idle',
    progress: { current: 0, total: 0 },
    platforms: new Map(saved.platformResults),
    error: '',
  } : undefined))
  const state = useSyncExternalStore(session.subscribe, session.getSnapshot)
  const purchases = usePurchases(work, state.request, draft, settings.vndbApiBaseUrl || DEFAULT_API_CONFIG.vndbApiBaseUrl)
  useEffect(() => {
    if (workPanel === 'purchase' && !purchases) { setWorkPanel(null) }
  }, [workPanel, purchases])
  const loading = state.status === 'loading'
  const progress = state.progress.total > 0
    ? Math.min(100, 100 * state.progress.current / state.progress.total)
    : 0

  useEffect(() => {
    document.documentElement.lang = locale === 'zh' ? 'zh-CN' : locale
    document.documentElement.dir = getTextDirection(locale)
    document.title = `SearchGal - ${m.site_title({}, { locale })}`
  }, [locale])

  useEffect(() => () => { session.cancel() }, [session])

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

  useEffect(() => {
    const image = new Image()
    image.fetchPriority = 'low'
    image.decoding = 'async'
    try {
      const url = new URL(settings.backgroundImageApiUrl || DEFAULT_API_CONFIG.backgroundImageApiUrl, window.location.href)
      if (url.protocol !== 'https:' && url.protocol !== 'http:') { return }
      url.searchParams.set('t', String(Date.now()))
      image.onload = () => { setBackground(url.href) }
      image.src = url.href
    } catch {
      return
    }
    return () => { image.onload = null }
  }, [settings.backgroundImageApiUrl])

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      const target = event.target
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select'))) { return }
      if (event.altKey || event.ctrlKey || event.metaKey || panel) { return }
      if (event.key === '/') {
        event.preventDefault()
        inputRef.current?.focus()
      }
      const openPanel = (next: SitePanel) => {
        const search = writeSitePanel(new URLSearchParams(location.search), next).toString()
        void navigate({ search, hash: location.hash }, { state: sitePanelState })
      }
      switch (event.key.toLowerCase()) {
        case '?': openPanel('keyboard'); break
        case ',': openPanel('settings'); break
        case 'c': openPanel('comments'); break
        case 'v': if (work) { setWorkPanel('vndb') } break
        case 'y': openPanel('history'); break
        case 'n': document.getElementById('platform-navigation')?.click(); break
        case 'h': {
          const home = { query: '', mode: 'game', api: settings.customApi } as const
          setDraft(home)
          saveSearchDraft(home)
          if (location.search || location.hash || location.pathname !== '/') { void navigate('/') }
          break
        }
        case 't': window.scrollTo({ top: 0, behavior: animations ? 'smooth' : 'auto' }); break
        case '[':
        case ']': {
          const cards = Array.from(document.querySelectorAll('.result-card'))
          const candidate = event.key === '['
            ? cards.reverse().find((card) => card.getBoundingClientRect().top < -6)
            : cards.find((card) => card.getBoundingClientRect().top > 6)
          candidate?.scrollIntoView({ behavior: animations ? 'smooth' : 'auto' })
          break
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey) }
  }, [animations, location.hash, location.pathname, location.search, navigate, panel, settings.customApi, work])

  // 和线上保持一致，三个站点返回或搜索结束后滚到结果。恢复页面时不抢滚动位置。
  useEffect(() => {
    if (!state.request || scrollTarget.current !== state.request || !state.platforms.size) { return }
    if (state.status !== 'complete' && state.platforms.size < 3) { return }
    scrollTarget.current = null
    if (!panel) { document.getElementById('results')?.scrollIntoView({ behavior: animations ? 'smooth' : 'instant' }) }
  }, [animations, panel, state.request, state.status, state.platforms.size])

  useEffect(() => {
    const request = state.request
    if (!request || state.status !== 'complete' || lastSaved.current === request) { return }
    lastSaved.current = request
    const resultCount = Array.from(state.platforms.values()).reduce((sum, platform) => sum + platform.items.length, 0)
    saveSearchHistory({ query: request.query, mode: request.mode, resultCount, timestamp: Date.now() })
    const history = loadSearchHistory()
    if (history.length > 50) { saveAllSearchHistory(history.slice(0, 50)) }
  }, [state.request, state.status, state.platforms])

  useEffect(() => {
    const request = state.request
    if (!request || state.status !== 'complete' || !state.platforms.size) { return }
    saveSearchState({
      searchQuery: request.query,
      searchMode: request.mode,
      customApi: request.api,
      platformResults: Array.from(state.platforms, ([name, data]) => [name, { ...data, displayedCount: settings.resultsPerPage }]),
      vndbInfo: work,
    })
  }, [state.request, state.status, state.platforms, settings.resultsPerPage, work])

  useEffect(() => {
    const params = new URLSearchParams(location.search)
    if (!hasSearchLocation(params)) { return }
    const incoming = readSearchLocation(params)
    const next = { ...incoming, api: params.has('api') ? incoming.api : settings.customApi }
    setDraft(next)
    saveSearchDraft(next)
    void navigate({ search: clearSearchLocation(params).toString(), hash: location.hash }, {
      replace: true,
      state: location.state,
    })
  }, [location.hash, location.search, location.state, navigate, settings.customApi])

  function updateDraft(next: SearchRequest) {
    setDraft(next)
    saveSearchDraft(next)
  }

  function closePanel() {
    if (!sitePanel) { setWorkPanel(null); return }
    if (location.state?.searchGalPanel) {
      void navigate(-1)
    } else {
      void navigate({ search: writeSitePanel(params, null).toString(), hash: location.hash }, { replace: true })
    }
  }

  function panelTarget(next: SitePanel) {
    return { search: writeSitePanel(params, next).toString(), hash: location.hash }
  }

  function startSearch(input = draft) {
    const query = input.query.trim()
    if (!query) { return }
    const request = { ...input, query }
    searchRequest.current = request
    playSwipe()
    setWork(null)
    void session.start(request)
    scrollTarget.current = session.getSnapshot().request
    if (request.mode === 'game') {
      void fetchVndbData(query).then((value) => {
        if (searchRequest.current === request) { setWork(value) }
      }).catch(() => {})
    }
  }

  function cancelSearch() {
    searchRequest.current = null
    scrollTarget.current = null
    session.cancel()
  }

  async function saveBackground() {
    try {
      const response = await fetch(background)
      if (!response.ok) { throw new Error(m.background_read_error()) }
      const image = await response.blob()
      const url = URL.createObjectURL(image)
      const link = document.createElement('a')
      link.href = url
      link.download = `searchgal-background.${image.type.split('/')[1] || 'jpg'}`
      link.click()
      setTimeout(() => URL.revokeObjectURL(url), 0)
      setAnnouncement(m.background_saved())
    } catch {
      setAnnouncement(m.background_save_error())
    }
  }

  async function shareSearch() {
    if (!state.request) { return }
    try {
      const url = new URL(window.location.origin)
      url.search = writeSearchLocation(url.searchParams, state.request).toString()
      await navigator.clipboard.writeText(url.href)
      setAnnouncement(m.link_copied())
    } catch {
      setAnnouncement(m.share_copy_error())
    }
  }

  return (
    <div dir={getTextDirection(locale)} className="searchgal-provider min-h-screen relative" data-wallpaper={Boolean(background)} data-animations={animations ? 'on' : 'off'}
      onPointerDownCapture={animations ? ripple : undefined}>
      <div id="background-container" className="fixed inset-0 z-background overflow-hidden gpu-layer">
        <div id="background-pattern" className={`absolute inset-0 transition-opacity duration-800 ${background ? 'opacity-0' : ''}`} />
        {background && <Wallpaper key={background} url={background} animations={animations} />}
        <div className="wallpaper-overlay absolute inset-0 z-backdrop" />
      </div>
      <header className="app-header">
        <StatsCorner />
        <Toolbar className="top-toolbar" aria-label={m.site_title()}>
          {background && <Toolbar.Button type="button" shape="square" className="toolbar-button" aria-label={m.background_save()} onClick={() => { void saveBackground() }}><Download size={20} /></Toolbar.Button>}
          {state.platforms.size > 0 && <Toolbar.Button type="button" shape="square" className="toolbar-button" aria-label={m.share()} onClick={() => { void shareSearch() }}><Share2 size={20} /></Toolbar.Button>}
          <Toolbar.Link shape="square" className="toolbar-button github-button" href="https://github.com/Moe-Sakura" target="_blank" rel="noopener noreferrer" aria-label={m.open_github()}><GithubIcon size={18} /></Toolbar.Link>
          <LinkButton className="toolbar-button keyboard-button" to={panelTarget('keyboard')} state={sitePanelState} data-panel-trigger="keyboard" aria-label={m.keyboard()}><Keyboard size={20} /></LinkButton>
          <LinkButton className="toolbar-button settings-button" to={panelTarget('settings')} state={sitePanelState} data-panel-trigger="settings" aria-label={m.settings()}><Settings size={20} /></LinkButton>
        </Toolbar>
        <output className="sr-only">{announcement}</output>
      </header>
      <main className="app-main">
        <div className="search-region">
          <div className="search-content">
            <motion.h1 className="search-title" {...enter(animations, -20)}>{m.site_title()}</motion.h1>
            <motion.form className="search-form" {...enter(animations)} onSubmit={(event) => {
              event.preventDefault()
              startSearch()
            }}>
              <div className="search-controls">
                <InputGroup size="lg" className="search-box">
                  <InputGroup.Addon className="search-icon">{loading ? <Loader size="sm" aria-label={m.loading()} /> : <Search size={21} />}</InputGroup.Addon>
                  <InputGroup.Input type="search" ref={inputRef} className="search-input" required
                    aria-label={m.search_label()} value={draft.query}
                    placeholder={draft.mode === 'game' ? m.game_placeholder() : m.patch_placeholder()}
                    onChange={(event) => {
                      const now = Date.now()
                      if (now - lastTypingSound.current >= 80) { lastTypingSound.current = now; playType() }
                      updateDraft({ ...draft, query: event.currentTarget.value })
                    }}
                  />
                  <InputGroup.Addon align="end">
                    {draft.query && <InputGroup.Button type="button" shape="square" variant="ghost"
                      aria-label={m.clear_query()} onClick={() => {
                        cancelSearch()
                        updateDraft({ ...draft, query: '' })
                        inputRef.current?.focus()
                      }}><X size={16} /></InputGroup.Button>}
                    <InputGroup.Button type="submit" variant="primary" className="search-submit" aria-label={m.search()} title={m.search()}>
                      <CornerDownLeft aria-hidden="true" size={15} /><span className="enter-label">Enter</span>
                    </InputGroup.Button>
                  </InputGroup.Addon>
                </InputGroup>
              </div>
              {loading && <div className="loading-actions">
                {state.progress.total ? <Meter className="min-w-0 flex-1" label={m.search()} value={progress} showValue={false} /> : <Loader aria-label={m.search()} />}
                <output className="tabular-nums text-muted-foreground">{state.progress.current}/{state.progress.total}</output>
                <Button type="button" variant="secondary" size="sm" onClick={cancelSearch}>{m.cancel_search()}</Button>
              </div>}
            </motion.form>
            <motion.fieldset {...enter(animations)} aria-label={m.search_mode()} className="min-w-0">
              <Tabs value={draft.mode} className="search-tabs" listClassName="mode-list" indicatorClassName="mode-indicator" onValueChange={(value) => {
                if (value === 'game' || value === 'patch') { playSelect(); updateDraft({ ...draft, mode: value }) }
              }} tabs={modes.map(({ value, label, Icon }) => ({
                value, className: 'search-tab', label: <span className="inline-flex items-center gap-1.5"><Icon size={16} />{label()}</span>,
              }))} />
            </motion.fieldset>
          </div>
          {state.error && <Banner role="alert" variant="error" description={state.error} action={
            <Banner.Action onClick={() => { startSearch(state.request ?? draft) }}>{m.retry_search()}</Banner.Action>
          } />}
        </div>
        <UsageNotice animations={animations} />
        <Results platforms={state.platforms} complete={state.status === 'complete'} animations={animations} {...settings} />
        <Toolbar orientation={horizontalTools ? 'horizontal' : 'vertical'} className="search-command-bar z-floating" aria-label={m.source_navigation()}>
          {state.platforms.size > 0 && <Toolbar.Button type="button" shape="square" className="fab-button" aria-label={m.back_top()} onClick={() => { window.scrollTo({ top: 0, behavior: animations ? 'smooth' : 'auto' }) }}><ArrowUp size={20} /></Toolbar.Button>}
          {state.platforms.size > 0 && <Popover open={navigationOpen} onOpenChange={setNavigationOpen}>
            <Popover.Trigger asChild><Toolbar.Button type="button" shape="square" className="fab-button nav-btn" aria-label={m.open_navigation()} id="platform-navigation"><Grid3X3 size={20} /></Toolbar.Button></Popover.Trigger>
            <Popover.Content side="top" align="end" sideOffset={12} className={`${animations ? '' : 'no-motion'} nav-panel z-floating flex max-h-[60dvh] w-72 max-w-[calc(100vw-2rem)] flex-col rounded-2xl`}>
                <div className="nav-header flex shrink-0 items-center gap-2 px-4 py-3">
                  <span className="section-icon grid size-8 place-items-center"><Grid3X3 size={16} /></span>
                  <div className="mr-auto">
                    <h2 className="text-sm font-bold">{m.source_navigation()}</h2>
                    <p className="text-xs text-muted-foreground">{m.history_count({ count: Array.from(state.platforms.values()).reduce((sum, { items }) => sum + items.length, 0) })}</p>
                  </div>
                  <Button variant="ghost" shape="square" size="sm" aria-label={m.close()} onClick={() => { setNavigationOpen(false); document.getElementById('platform-navigation')?.focus() }}><X /></Button>
                </div>
                <ul className="custom-scrollbar min-h-0 space-y-1 overflow-y-auto p-2">{Array.from(state.platforms.values(), ({ name, items, color }, index) => {
                  const Icon = getPlatformIconComponent(color)
                  return <motion.li key={name} {...enter(animations, 8, Math.min(index, 8) * 0.03, 0.3)}>
                    <KumoLink variant="plain" className="nav-item flex items-center gap-3 rounded-xl px-3 py-2.5" href={`#platform-${encodeURIComponent(name)}`} onClick={() => { setNavigationOpen(false) }}>
                      <span className="section-icon grid size-8 shrink-0 place-items-center"><Icon size={14} /></span>
                      <span className="min-w-0 flex-1 truncate text-sm font-medium">{name}</span><Badge variant="blue">{items.length}</Badge>
                    </KumoLink>
                  </motion.li>
                })}</ul>
            </Popover.Content>
          </Popover>}
          {purchases && <Toolbar.Button type="button" shape="square" className="fab-button purchase-btn"
            aria-label={m.purchase_title()} title={m.purchase_title()} data-panel-trigger="purchase"
            onClick={() => setWorkPanel('purchase')}><ShoppingCart size={20} /></Toolbar.Button>}
          {work && <Toolbar.Button type="button" shape="square" className={`fab-button vndb-btn${panel === 'vndb' ? ' vndb-open' : ''}`} aria-label={m.open_work_details()} data-panel-trigger="vndb" onClick={() => { setWorkPanel('vndb') }}><Info size={20} /></Toolbar.Button>}
          <LinkButton className="fab-button comments-btn" to={panelTarget('comments')} state={sitePanelState}
            data-panel-trigger="comments" aria-label={m.open_comments()}><MessageCircle size={20} /></LinkButton>
          <LinkButton className="fab-button history-btn" to={panelTarget('history')} state={sitePanelState}
            data-panel-trigger="history" aria-label={m.open_history()}><History size={20} /></LinkButton>
        </Toolbar>
        <AnimatePresence mode="wait" custom={animations}>
          {panel && panel !== 'vndb' && panel !== 'purchase' && (
            <Dialog
              key={panel}
              panel={panel}
              actions={panel === 'settings' && <Button type="submit" form="site-settings" size="sm" variant="primary">{m.save_settings()}</Button>}
              title={panelTitles[panel]()}
              animations={animations}
              onClose={closePanel}
              getFallbackFocus={() => document.querySelector<HTMLElement>(`[data-panel-trigger="${panel}"]`)}
            >
              <Suspense fallback={<Loader size="sm" aria-label={m.loading()} />}>
                {panel === 'settings' && (
                  <SettingsPanel locale={locale} onLocaleChange={(next) => {
                    void Promise.resolve(setLocale(next, { reload: false })).then(() => { setAppLocale(next) })
                  }} settings={{ ...settings, customApi: draft.api }} appearance={appearance} onSave={(next, look) => {
                    preferences.update(next)
                    saveCustomCSS(next.customCSS)
                    saveAppearance(look)
                    setAppearance(look)
                    updateDraft({ ...draft, api: next.customApi })
                    closePanel()
                  }} />
                )}
                {panel === 'history' && <HistoryPanel onSelect={({ query, mode }) => {
                  updateDraft({ ...draft, query, mode })
                  closePanel()
                  window.requestAnimationFrame(() => inputRef.current?.focus())
                }} />}
                {panel === 'comments' && <CommentsPanel />}
                {panel === 'keyboard' && <div className="max-h-[60dvh] space-y-4 px-5 py-4">{SHORTCUT_GROUPS.map(({ id, label, icon: GroupIcon, items }) => <section key={id}>
                  <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase"><GroupIcon size={12} />{label()}</h3>
                  <dl className="space-y-2">{items.map(({ key, label: action, icon: Icon, iconClass }) => <div key={key} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <dt className="flex items-center gap-2"><Icon size={14} className={iconClass} />{action()}</dt><dd><kbd className="inline-flex min-w-7 justify-center">{key}</kbd></dd>
                  </div>)}</dl>
                </section>)}</div>}
              </Suspense>
            </Dialog>
          )}
          {panel === 'purchase' && work?.id && purchases && (
            <Dialog key="purchase" panel="purchase" title={m.purchase_title()} animations={animations} onClose={closePanel}
              getFallbackFocus={() => document.querySelector<HTMLElement>('[data-panel-trigger="purchase"]')}>
              <Suspense fallback={<Loader size="sm" aria-label={m.loading()} />}>
                <PurchasePanel workId={work.id} title={work.mainName} catalog={purchases} />
              </Suspense>
            </Dialog>
          )}
          {panel === 'vndb' && work && <Suspense key="vndb" fallback={<Loader size="sm" aria-label={m.loading()} />}>
            <VndbPanel key={work.id ?? work.mainName} work={work} animations={animations} onClose={closePanel}
              onPurchase={purchases ? () => setWorkPanel('purchase') : undefined}
              getFallbackFocus={() => document.querySelector<HTMLElement>('[data-panel-trigger="vndb"]')} />
          </Suspense>}
        </AnimatePresence>
      </main>
    </div>
  )
}
