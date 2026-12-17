import { Button } from '@cloudflare/kumo/components/button'
import { Loader } from '@cloudflare/kumo/components/loader'
import { useQuery } from '@tanstack/react-query'
import { CaretLeftIcon } from '@phosphor-icons/react'
import { lazy } from 'react'
import { Navigate, useLocation, useNavigate, useParams } from 'react-router'
import { m } from '@/paraglide/messages.js'
import { setLocale } from '@/paraglide/runtime.js'
import { saveCustomCSS } from '@/utils/theme'
import { playSelect } from '@/composables/useSound'
import { useApp } from './AppLayout'
import { saveAppearance } from './appearance'
import { DiscussionDialog } from './DiscussionDialog'
import { DEFAULT_API_CONFIG } from './preferencesDefaults'
import { workQuery } from './workSession'
import { useCatalog } from './usePurchases'
import { MusicStage } from './MusicPlayer'

const PurchasePanel = lazy(() => import('./PurchasePanel').then(({ PurchasePanel }) => ({ default: PurchasePanel })))
const SettingsPanel = lazy(() => import('./SettingsPanel').then(({ SettingsPanel }) => ({ default: SettingsPanel })))
const HistoryPanel = lazy(() => import('./HistoryPanel').then(({ HistoryPanel }) => ({ default: HistoryPanel })))
const VndbPanel = lazy(() => import('./VndbPanel').then(({ VndbPanel }) => ({ default: VndbPanel })))
const UsageNotice = lazy(() => import('./UsageNotice').then(({ UsageNotice }) => ({ default: UsageNotice })))

export function CommunityPage() {
  const { tab } = useParams()
  const { target, animations } = useApp()
  const { hash } = useLocation()
  const navigate = useNavigate()
  if (tab && tab !== 'comments' && tab !== 'chat') { return <Navigate replace to={target('/community')} /> }
  return <DiscussionDialog animations={animations} tab={tab === 'comments' ? 'comments' : 'chat'} hash={hash}
    onTabChange={next => {
      playSelect()
      void navigate(target(next === 'chat' ? '/community' : '/community/comments'), { replace: true })
    }} />
}

export function HistoryPage() {
  const { selectHistory, historyVersion } = useApp()
  return <section className="app-sheet history-page">
    <header className="page-heading"><h1>{m.history()}</h1></header>
    <HistoryPanel version={historyVersion} onSelect={({ query, mode }) => selectHistory(query, mode)} />
  </section>
}

export function SettingsPage() {
  const { preferences, locale, setAppLocale, appearance, setAppearance, settings, draft, changeApi, goSearch } = useApp()
  return <section className="app-sheet settings-page">
    <header className="page-heading">
      <h1>{m.panel_settings()}</h1>
      <Button type="submit" form="site-settings" size="sm" variant="primary">{m.save_settings()}</Button>
    </header>
    <SettingsPanel locale={locale} onLocaleChange={next => {
      void Promise.resolve(setLocale(next, { reload: false })).then(() => { setAppLocale(next) })
    }} settings={{ ...settings, customApi: draft.api }} appearance={appearance}
      onAppearanceChange={look => { saveAppearance(look); setAppearance(look) }}
      onSoundChange={enableSound => preferences.update({ enableSound })}
      onSave={next => {
        preferences.update(next)
        saveCustomCSS(next.customCSS)
        changeApi(next.customApi)
        goSearch()
      }} />
  </section>
}

export function AboutPage() {
  return <UsageNotice />
}

export function MusicPage() {
  const { back } = useApp()
  return <MusicStage onBack={back} />
}

export function GamePage({ purchase = false }: { purchase?: boolean }) {
  const { id = '' } = useParams()
  const { work, animations, settings, openPurchase, back } = useApp()
  const valid = /^v[1-9]\d*$/.test(id)
  const current = work?.id === id ? work : null
  const details = useQuery({ ...workQuery(id, 'id'), enabled: valid && !current })
  const game = current ?? details.data
  const catalog = useCatalog(valid ? id : undefined, settings.vndbApiBaseUrl || DEFAULT_API_CONFIG.vndbApiBaseUrl)
  if (!game) {
    return <section className="app-sheet grid justify-items-center gap-4 p-8">
      {valid && details.isPending ? <Loader aria-label={m.loading()} /> : <p role="alert">{m.game_unavailable()}</p>}
      <Button variant="secondary" onClick={back}>{m.back()}</Button>
    </section>
  }
  if (purchase) {
    return <section className="app-sheet purchase-page">
      <header className="page-heading">
        <Button variant="ghost" size="sm" onClick={back}><CaretLeftIcon size={16} />{m.back()}</Button>
        <h1 className="mr-auto">{m.purchase_title()}</h1>
      </header>
      {catalog.data ? <PurchasePanel key={id} workId={id} title={game.mainName} catalog={catalog.data} />
        : <div className="grid justify-items-center gap-3 p-8">
          {catalog.isPending || catalog.isFetching ? <Loader aria-label={m.loading()} /> : <>
            <p role="alert">{m.request_failed()}</p>
            <Button variant="secondary" onClick={() => { void catalog.refetch() }}>{m.music_reload()}</Button>
          </>}
        </div>}
    </section>
  }
  return <VndbPanel key={game.id} work={game} animations={animations} onClose={back}
    onPurchase={catalog.data?.groups.length ? () => openPurchase(id) : undefined} />
}
