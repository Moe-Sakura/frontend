import { Badge } from '@cloudflare/kumo/components/badge'
import { SitePicker, useSiteFilter } from './SitePicker'
import { SearchFailure } from './SearchFailure'
import { Danmaku, type DanmakuHandle } from './Danmaku'
import { SearchStats, useRecordSearch } from './StatsCorner'
import { ScrollTop } from './ScrollTop'
import { Button } from '@cloudflare/kumo/components/button'
import { InputGroup } from '@cloudflare/kumo/components/input-group'
import { Link as KumoLink } from '@cloudflare/kumo/components/link'
import { Loader } from '@cloudflare/kumo/components/loader'
import { Meter } from '@cloudflare/kumo/components/meter'
import { Popover } from '@cloudflare/kumo/components/popover'
import { Tabs } from '@cloudflare/kumo/components/tabs'
import { Toolbar } from '@cloudflare/kumo/components/toolbar'
import { m } from '@/paraglide/messages.js'
import {
  ArrowElbowDownLeftIcon, BookOpenIcon, CaretRightIcon, InfoIcon, MagnifyingGlassIcon,
  ShoppingCartIcon, SquaresFourIcon, XIcon,
} from '@phosphor-icons/react'
import * as motion from 'motion/react-m'
import { type CSSProperties, useRef } from 'react'
import { Link } from 'react-router'
import { enter, MotionPanel } from './pageMotion'
import { playType, playSelect, playSwipe, playTransitionUp, playTransitionDown } from '@/composables/useSound'
import { getPlatformIconComponent, Results } from './Results'
import { searchModes, useApp } from './AppLayout'

export function SearchPage() {
  const { animations, draft, settings, session, state, startSearch, cancelSearch, updateDraft, progress, loading, work,
    target, goSearch, mobile, pageTitle, inputRef, purchases, openWork, openPurchase, surveyOpen, setSurveyOpen, navigationOpen, setNavigationOpen, pageActions, filters } = useApp()
  const recordSearch = useRecordSearch()
  const sites = useSiteFilter(draft.mode, draft.api)
  function submitSearch(query: string) {
    if (!sites.ready) { sites.setOpen(true); return }
    return startSearch({ ...draft, query, sites: sites.selected })
  }
  const lastTypingSound = useRef(0)
  const danmaku = useRef<DanmakuHandle>(null)
  const titleParts = pageTitle.match(/^(ビジュアルノベルの?)(.+)$/u)
  const searchFailure = state.error && <SearchFailure error={state.error} dismiss={session.cancel} retry={() => {
    submitSearch(state.request?.query ?? draft.query)
  }} />

  return (
    <section className="search-page" data-results={Boolean(state.platforms.size || state.error || state.status === 'complete')}>
      <Danmaku ref={danmaku} animations={animations} />
      <MotionPanel className="search-body" step={draft.mode === 'patch' ? 1 : 0} enabled={animations} horizontal>
        <div className="search-region">
          <div className="search-content">
            <motion.h1 className="search-title" {...enter(animations, -20)}>
              {titleParts ? <>{titleParts[1]}<wbr />{titleParts[2]}</> : pageTitle}
            </motion.h1>
            <motion.form className="search-form" {...enter(animations)} onSubmit={(event) => {
              event.preventDefault()
              const request = submitSearch(draft.query)
              if (request) {
                recordSearch(request.mode)
                danmaku.current?.publish(request.query, request.mode)
              }
            }}>
              <div className="search-controls">
                <InputGroup size="lg" className="search-box" disabled={loading} data-loading={loading || undefined}
                  style={loading ? { '--sg-search-progress': `${progress}%` } as CSSProperties : undefined}>
                  <InputGroup.Addon className="search-icon">{loading ? <Loader size="sm" aria-label={m.loading()} /> : <MagnifyingGlassIcon size={21} />}</InputGroup.Addon>
                  <InputGroup.Input type="search" ref={inputRef} className="search-input" required
                    aria-describedby="sea-notice" aria-label={m.search_label()} value={draft.query}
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
                      }}><XIcon size={16} /></InputGroup.Button>}
                    <SitePicker key={draft.mode} filter={sites} animations={animations} />
                    <InputGroup.Button type="submit" variant="primary" className="search-submit" aria-label={m.search()} title={m.search()}>
                      <ArrowElbowDownLeftIcon aria-hidden="true" size={15} /><span className="enter-label">Enter</span>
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
            {mobile && <motion.div className="search-options" {...enter(animations)}>
              <fieldset aria-label={m.search_mode()} className="min-w-0">
                <Tabs value={draft.mode} className="search-tabs" listClassName="mode-list" indicatorClassName="mode-indicator" onValueChange={(value) => {
                  if (value === 'game' || value === 'patch') { playSelect(); goSearch(false, value) }
                }} tabs={searchModes.map(({ value, label, icon: Icon }) => ({
                  value, className: 'search-tab', label: <span className="inline-flex items-center gap-1.5"><Icon size={16} />{label()}</span>,
                }))} />
              </fieldset>
              <SearchStats mode={draft.mode} />
            </motion.div>}
            <motion.div className="mt-4 max-w-full" {...enter(animations, 10, 0.08, 0.35)}>
              <Link className="usage-link" to={{ ...target('/about'), hash: '#usage' }}>
                <BookOpenIcon size={17} aria-hidden="true" />
                <strong>{m.usage()}</strong>
                <span>{m.usage_hint()}</span>
                <CaretRightIcon size={16} aria-hidden="true" />
              </Link>
            </motion.div>
          </div>
          {state.error && work && !state.platforms.size ? <section className="work-fallback">
            <button type="button" onClick={openWork} aria-label={m.open_work_details()}>
              <span className="section-icon"><InfoIcon size={17} /></span>
              <span className="min-w-0 flex-1">
                <strong className="block truncate">{work.mainName || work.originalTitle}</strong>
                <small className="block truncate">{['VNDB', work.developers?.[0]?.name, work.released].filter(Boolean).join(' · ')}</small>
              </span>
              <span className="text-xs">{m.open_work_details()}</span>
            </button>
            <details>
              <summary>{m.search_unavailable()}</summary>
              {searchFailure}
            </details>
          </section> : searchFailure}
        </div>
        <Results filters={filters} key={`${draft.mode}:${state.generation}`} platforms={state.platforms} complete={state.status === 'complete'} animations={animations} {...settings}
          dismissSurvey={surveyOpen && settings.enableNotifications ? () => setSurveyOpen(false) : undefined} />
      </MotionPanel>
      <Toolbar orientation="vertical" className="search-command-bar z-floating" aria-label={m.source_navigation()}>
        <ScrollTop animations={animations} />
        {state.platforms.size > 0 && <Popover open={navigationOpen} onOpenChange={(open) => { setNavigationOpen(open); if (open) { playTransitionUp() } else { playTransitionDown() } }}>
          <Popover.Trigger asChild><Toolbar.Button type="button" shape="square" className="fab-button nav-btn" aria-label={m.open_navigation()} id="platform-navigation"><SquaresFourIcon size={20} /></Toolbar.Button></Popover.Trigger>
          <Popover.Content side="top" align="end" sideOffset={12} className={`${animations ? '' : 'no-motion'} nav-panel z-floating flex max-h-[60dvh] w-72 max-w-[calc(100vw-2rem)] flex-col rounded-2xl`}>
              <div className="nav-header shrink-0 px-4 py-3">
                <span className="section-icon grid size-8 place-items-center"><SquaresFourIcon size={16} /></span>
                <div className="min-w-0">
                  <h2 className="text-sm font-bold">{m.source_navigation()}</h2>
                  <p className="text-xs text-muted-foreground">{m.history_count({ count: Array.from(state.platforms.values()).reduce((sum, { items }) => sum + items.length, 0) })}</p>
                </div>
                <Button variant="ghost" shape="square" size="sm" aria-label={m.close()} onClick={() => { setNavigationOpen(false); document.getElementById('platform-navigation')?.focus() }}><XIcon /></Button>
              </div>
              <ul className="custom-scrollbar min-h-0 space-y-1 overflow-y-auto p-2">{Array.from(state.platforms.values(), ({ name, items, color }, index) => {
                const Icon = getPlatformIconComponent(color)
                return <motion.li key={name} {...enter(animations, 8, Math.min(index, 8) * 0.03, 0.3)}>
                  <KumoLink variant="plain" className="nav-item rounded-xl px-2 py-2.5" href={`#platform-${encodeURIComponent(name)}`} onClick={() => { playSwipe(); setNavigationOpen(false) }}>
                    <span className="section-icon grid size-8 shrink-0 place-items-center"><Icon size={14} /></span>
                    <span className="truncate text-sm font-medium">{name}</span>
                    <Badge variant="blue" className="nav-count">{items.length}</Badge>
                  </KumoLink>
                </motion.li>
              })}</ul>
          </Popover.Content>
        </Popover>}
        {purchases && work?.id && <Toolbar.Button type="button" shape="square" className="fab-button purchase-btn"
          aria-label={m.purchase_title()} title={m.purchase_title()}
          onClick={() => { if (work.id) { openPurchase(work.id) } }}><ShoppingCartIcon size={20} /></Toolbar.Button>}
        {work?.id && <Toolbar.Button type="button" shape="square" className="fab-button vndb-btn" aria-label={m.open_work_details()} data-panel-trigger="vndb" onClick={openWork}><InfoIcon size={20} /></Toolbar.Button>}
        {pageActions}
      </Toolbar>
    </section>
  )
}
