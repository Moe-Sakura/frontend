import { Banner } from '@cloudflare/kumo/components/banner'
import { Button } from '@cloudflare/kumo/components/button'
import { Input } from '@cloudflare/kumo/components/input'
import { LayerCard } from '@cloudflare/kumo/components/layer-card'
import { Radio } from '@cloudflare/kumo/components/radio'
import { Select } from '@cloudflare/kumo/components/select'
import { Slider } from '@cloudflare/kumo/components/slider'
import { Switch } from '@cloudflare/kumo/components/switch'
import { Tabs } from '@cloudflare/kumo/components/tabs'
import { m } from '@/paraglide/messages.js'
import { isLocale, locales } from '@/paraglide/runtime.js'
import type { Locale } from '@/paraglide/runtime.js'
import {
  ArrowCounterClockwiseIcon, ClockCounterClockwiseIcon, CodeIcon, HardDrivesIcon, MonitorIcon, MoonIcon,
  PaletteIcon, SlidersHorizontalIcon, SpeakerHighIcon, SunIcon,
} from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import { Link } from '@cloudflare/kumo/components/link'
import { isApiReachable } from '@/utils/apiHealth'
import { playTap, playToggleOn, playToggleOff, syncSoundWithSettings } from '@/composables/useSound'
import apiData from '@/data/api.json'
import { API_CONFIG } from '@/config/env'
import { DEFAULT_THEME_PRESET, getThemePreset, THEME_PRESETS } from '@/config/themePresets'
import { DEFAULT_RADIUS_PERCENT, percentToRem } from '@/utils/radius'
import { clearSearchHistory, loadSearchHistory, saveAllSearchHistory } from '@/utils/persistence'
import type { SearchHistory } from '@/utils/persistence'
import { DanmakuPreview, useDanmakuPreferences } from './Danmaku'
import { preview } from './danmakuStream'
import { CodeEditor } from './CodeEditor'
import { CustomColorPicker } from './ui/colorPicker'
import { ConfirmHistoryClear } from './ui/confirmHistory'
import { DEFAULT_API_CONFIG, DEFAULT_SETTINGS } from './preferencesDefaults'
import type { UserSettings } from './preferencesDefaults'
import type { Appearance } from './appearance'

const languages: Record<Locale, string> = { zh: '简体中文', ja: '日本語', en: 'English' }

const themeModes = [
  { value: 'system', label: m.follow_system, Icon: MonitorIcon },
  { value: 'light', label: m.light_theme, Icon: SunIcon },
  { value: 'dark', label: m.dark_theme, Icon: MoonIcon },
] as const

const apiFields = [
  ['vndbApiBaseUrl', m.settings_vndb_api],
  ['vndbImageProxyUrl', m.settings_image_proxy],
  ['aiTranslateApiUrl', m.settings_translate_api],
  ['aiTranslateApiKey', m.settings_translate_key],
  ['aiTranslateModel', m.settings_translate_model],
  ['backgroundImageApiUrl', m.settings_background_api],
  ['videoParseApiUrl', m.settings_video_api],
] as const

const codeFields = [
  ['customCSS', 'CSS', 'css'],
  ['customJS', 'JavaScript', 'javascript'],
  ['customHTML', 'HTML', 'markup'],
] as const

const toggles = [
  ['enableSound', m.sound],
  ['enableAnimations', m.animations],
  ['enableNotifications', m.notifications],
  ['showPlatformIcons', m.platform_icons],
  ['compactMode', m.compact],
  ['autoLoadMore', m.auto_load_more],
] as const

const defaultBackend = API_CONFIG.defaultApiUrl
const backends = apiData.servers.some(({ url }) => url === defaultBackend)
  ? apiData.servers
  : [{ url: defaultBackend, label: defaultBackend }, ...apiData.servers]

function BackendOptions({ selected, onSelect }: { selected: string; onSelect: (url: string) => void }) {
  const [latency, setLatency] = useState<Record<string, number | null>>({})
  useEffect(() => {
    let active = true
    for (const { url } of backends) {
      queueMicrotask(async () => {
        if (!active) { return }
        const start = performance.now()
        const ok = await isApiReachable(url, 5000)
        const elapsed = Math.round(performance.now() - start)
        if (active) { setLatency((prev) => ({ ...prev, [url]: ok ? elapsed : null })) }
      })
    }
    return () => { active = false }
  }, [])
  return <div className="space-y-3">
    <Radio.Group legend={m.pick_backend()} value={selected || defaultBackend}
      onValueChange={(url) => { if (url) { playTap(); onSelect(url === defaultBackend ? '' : url) } }}>
      {backends.map(({ url, label }) => {
        const ms = latency[url]
        return <Radio.Item key={url} value={url} label={<span className="inline-flex flex-wrap items-center gap-2">
          {label}<span className="text-xs text-muted-foreground tabular-nums">{ms === undefined ? m.testing_backend() : ms === null ? m.unreachable() : `${ms} ms`}</span>
        </span>} />
      })}
    </Radio.Group>
    <div className="flex flex-wrap gap-4 text-sm">
      <Link variant="plain" target="_blank" rel="noopener noreferrer" href={apiData.deployUrl}>{m.deploy_backend()}</Link>
      <Link variant="plain" target="_blank" rel="noopener noreferrer" href={apiData.contributeUrl}>{m.contribute_backend()}</Link>
    </div>
  </div>
}

export function SettingsPanel({ settings, appearance: look, locale, onLocaleChange, onAppearanceChange: setLook, onSoundChange, onSave }: {
  settings: UserSettings
  appearance: Appearance
  locale: Locale
  onLocaleChange: (locale: Locale) => void
  onAppearanceChange: (look: Appearance) => void
  onSoundChange: (enabled: boolean) => void
  onSave: (settings: UserSettings) => void
}) {
  const [draft, setDraft] = useState(settings)
  const { hidden, privateSearch, shareModel, setVisible, setPrivateSearch, setShareModel } = useDanmakuPreferences()
  const previousApi = useRef(settings.customApi)
  useEffect(() => {
    const previous = previousApi.current
    previousApi.current = settings.customApi
    if (previous !== settings.customApi) {
      setDraft((value) => value.customApi === previous ? { ...value, customApi: settings.customApi } : value)
    }
  }, [settings.customApi])
  const [activeCode, setActiveCode] = useState('customCSS')
  const historyInput = useRef<HTMLInputElement>(null)
  const [status, setStatus] = useState('')

  function exportHistory() {
    const history = loadSearchHistory()
    if (!history.length) { setStatus(m.nothing_to_export()); return }
    const exportedAt = new Date().toISOString()
    const data = { version: '1.0', exportedAt, source: 'SearchGal', count: history.length, history }
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `searchgal-history-${exportedAt.slice(0, 10)}.json`
    link.click()
    setTimeout(() => URL.revokeObjectURL(url), 0)
    setStatus(m.history_exported({ count: history.length }))
  }

  async function importHistory(file: File) {
    try {
      const data: { history?: unknown } = JSON.parse(await file.text())
      if (!Array.isArray(data.history)) { throw new Error(m.invalid_history_file()) }
      const valid = data.history.filter((item): item is SearchHistory => item
        && typeof item.query === 'string' && item.query.trim() !== ''
        && (item.mode === 'game' || item.mode === 'patch')
        && Number.isFinite(item.timestamp) && Number.isFinite(item.resultCount))
      const merged = new Map<string, SearchHistory>()
      for (const item of [...loadSearchHistory(), ...valid]) {
        const key = JSON.stringify([item.query, item.mode])
        const previous = merged.get(key)
        if (!previous || item.timestamp > previous.timestamp) { merged.set(key, item) }
      }
      saveAllSearchHistory(Array.from(merged.values()).sort((a, b) => b.timestamp - a.timestamp).slice(0, 50))
      setStatus(m.history_imported({ count: valid.length }))
    } catch {
      setStatus(m.history_import_failed())
    }
  }

  return (
    <form id="site-settings" className="settings-body mx-auto max-w-3xl space-y-4 px-4 py-6 sm:px-6 sm:py-8" onSubmit={(event) => { event.preventDefault(); onSave({ ...draft, customApi: draft.customApi.trim().replace(/\/+$/, '') }) }}>
      <LayerCard className="panel-card space-y-5 p-5">
        <div className="flex items-center gap-3">
          <span className="grid size-8 shrink-0 place-items-center section-icon"><PaletteIcon size={17} /></span>
          <div className="mr-auto">
            <h3 className="text-base font-semibold">{m.appearance()}</h3>
            <p className="text-xs text-muted-foreground sm:text-sm">{m.appearance_summary()}</p>
          </div>
          <Button type="button" variant="ghost" size="xs" className="text-muted-foreground"
            disabled={look.themeMode === 'system' && look.themeColor === DEFAULT_THEME_PRESET && look.radius === DEFAULT_RADIUS_PERCENT}
            aria-label={m.reset_appearance()} onClick={() => { setLook({ themeMode: 'system', themeColor: DEFAULT_THEME_PRESET, radius: DEFAULT_RADIUS_PERCENT }) }}>
            <ArrowCounterClockwiseIcon />
          </Button>
        </div>
        <div className="space-y-2">
          <h4 className="text-sm font-semibold">{m.theme_color()}</h4>
          <div className="flex flex-wrap items-center gap-3">
            {THEME_PRESETS.map(({ key, label, primary }) => (
              <Button type="button" shape="circle" aria-label={label()} aria-pressed={look.themeColor === key} className="sg-swatch" key={key} style={{ background: primary }} onClick={() => { setLook({ ...look, themeColor: key }) }} />
            ))}
            <CustomColorPicker value={getThemePreset(look.themeColor).primary}
              selected={!THEME_PRESETS.some(({ key }) => look.themeColor === key)}
              onChange={(themeColor) => { setLook({ ...look, themeColor }) }} />
          </div>
        </div>
        <div className="space-y-2">
          <Radio.Group legend={m.theme_mode()} orientation="horizontal" appearance="segmented"
            className="mode-options" value={look.themeMode} onValueChange={(value) => {
              if (value === 'system' || value === 'light' || value === 'dark') { setLook({ ...look, themeMode: value }) }
            }}>
            {themeModes.map(({ value, label, Icon }) => <Radio.Item key={value} value={value}
              label={<span className="inline-flex items-center gap-1"><Icon size={14} />{label()}</span>} />)}
          </Radio.Group>
        </div>
        <div className="flex items-center gap-3">
          <Slider min={0} max={100} className="min-w-0 grow" label={m.radius_percent({ percent: look.radius })}
            value={look.radius} onValueChange={(value) => { setLook({ ...look, radius: value }) }} />
          <span aria-hidden="true" className="size-7 shrink-0 border-2 border-theme-primary/55" style={{ borderRadius: `${percentToRem(look.radius) / 2}rem` }} />
        </div>
      </LayerCard>
      <LayerCard className="panel-card space-y-4 p-5">
        <h3 className="flex items-center gap-3 text-base font-semibold"><span className="grid size-8 shrink-0 place-items-center section-icon"><SpeakerHighIcon size={17} /></span>{m.search_and_sound()}</h3>
        <div className="grid gap-4 sm:grid-cols-2">
          {toggles.map(([key, label]) => (
            <Switch key={key} label={label()} checked={draft[key]}
              onCheckedChange={(checked) => {
                if (key === 'enableSound') {
                  syncSoundWithSettings(checked)
                  onSoundChange(checked)
                }
                if (checked) { playToggleOn() } else { playToggleOff() }
                setDraft({ ...draft, [key]: checked })
              }} />
          ))}
        </div>
        <div className="space-y-3 border-y border-kumo-line py-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Switch label={m.sea_title()} checked={!hidden} onCheckedChange={checked => {
              setVisible(checked)
              if (checked) { playToggleOn() } else { playToggleOff() }
            }} />
            <Switch label={m.sea_private()} checked={privateSearch} onCheckedChange={checked => {
              setPrivateSearch(checked)
              if (checked) { playToggleOn() } else { playToggleOff() }
            }} />
            <Switch label={m.sea_model()} checked={!privateSearch && shareModel} disabled={privateSearch}
              onCheckedChange={checked => {
                setShareModel(checked)
                if (checked) { playToggleOn() } else { playToggleOff() }
              }} />
          </div>
          <p className="text-xs text-muted-foreground sm:text-sm">
            {m.sea_display_hint()} {privateSearch ? m.sea_private_hint() : m.sea_hint()} {!privateSearch && m.sea_model_hint()}
          </p>
          {preview && !hidden && <DanmakuPreview animations={draft.enableAnimations && !window.matchMedia('(prefers-reduced-motion: reduce)').matches} />}
        </div>
        <Input type="number" label={m.results_per_source()} min={1} max={100} required
          value={draft.resultsPerPage || ''} onChange={(event) => {
            setDraft({ ...draft, resultsPerPage: Number(event.currentTarget.value) })
          }} onBlur={() => {
            if (!draft.resultsPerPage) { setDraft({ ...draft, resultsPerPage: DEFAULT_SETTINGS.resultsPerPage }) }
          }} />
      </LayerCard>
      <LayerCard className="panel-card space-y-4 p-5">
        <h3 className="flex items-center gap-3 text-base font-semibold"><span className="grid size-8 shrink-0 place-items-center section-icon"><ClockCounterClockwiseIcon size={17} /></span>{m.history()}</h3>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" onClick={exportHistory}>{m.export_history()}</Button>
          <Button type="button" variant="outline" onClick={() => { historyInput.current?.click() }}>{m.import_history()}</Button>
          <ConfirmHistoryClear trigger={<Button type="button" variant="secondary-destructive">{m.clear_history()}</Button>}
            onConfirm={() => { clearSearchHistory(); setStatus(m.history_cleared()) }} />
        </div>
        <input type="file" accept=".json,application/json" ref={historyInput} hidden aria-label={m.history_file()} onChange={(event) => {
          const file = event.currentTarget.files?.[0]
          event.currentTarget.value = ''
          if (file) { void importHistory(file) }
        }} />
        {status && <Banner role="status">{status}</Banner>}
      </LayerCard>
      <LayerCard className="panel-card space-y-4 p-5">
        <h3 className="flex items-center gap-3 text-base font-semibold"><span className="grid size-8 shrink-0 place-items-center section-icon"><HardDrivesIcon size={17} /></span>{m.search_backend()}</h3>
        <BackendOptions selected={draft.customApi} onSelect={(customApi) => setDraft({ ...draft, customApi })} />
        <Input label={m.custom_api()} type="url" value={draft.customApi}
          onChange={(event) => { setDraft({ ...draft, customApi: event.currentTarget.value }) }} />
      </LayerCard>
      <LayerCard className="panel-card p-5">
        <Select label={m.language()} className="w-full" value={locale}
          items={locales.map((value) => ({ value, label: <span lang={value}>{languages[value]}</span> }))}
          onValueChange={(value) => { if (value && isLocale(value)) { onLocaleChange(value) } }} />
      </LayerCard>
      <LayerCard className="panel-card overflow-hidden">
        <h3 className="flex items-center gap-3 px-4 pt-4 pb-2 text-base font-semibold">
          <span className="grid size-8 place-items-center section-icon"><CodeIcon size={16} /></span>{m.custom_code()}
        </h3>
        <Tabs className="px-4" variant="underline" value={activeCode} onValueChange={setActiveCode}
          tabs={codeFields.map(([value, label]) => ({ value, label }))} />
        {codeFields.map(([key, label, language]) => (
          <div role="tabpanel" aria-label={label} hidden={activeCode !== key} key={key}>
            <CodeEditor label={label} language={language} value={draft[key]} onChange={(value) => { setDraft({ ...draft, [key]: value }) }} />
          </div>
        ))}
      </LayerCard>
      <LayerCard className="panel-card space-y-4 p-5">
        <h3 className="flex items-center gap-3 text-base font-semibold"><span className="grid size-8 shrink-0 place-items-center section-icon"><SlidersHorizontalIcon size={17} /></span>{m.advanced_api()}</h3>
        {apiFields.map(([key, label]) => (
          <Input key={key} label={label()} type={key === 'aiTranslateApiKey' ? 'password' : 'text'} autoComplete="off"
            value={draft[key]} onChange={(event) => { setDraft({ ...draft, [key]: event.currentTarget.value }) }} />
        ))}
        <Button type="button" variant="outline" onClick={() => { setDraft({ ...draft, ...DEFAULT_API_CONFIG }) }}>{m.reset_defaults()}</Button>
      </LayerCard>
    </form>
  )
}
