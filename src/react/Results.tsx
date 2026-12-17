import { createStore, useStore } from 'zustand'
import { Badge } from '@cloudflare/kumo/components/badge'
import { Banner } from '@cloudflare/kumo/components/banner'
import { Button, LinkButton } from '@cloudflare/kumo/components/button'
import { LayerCard } from '@cloudflare/kumo/components/layer-card'
import { Link as KumoLink } from '@cloudflare/kumo/components/link'
import { japaneseTextLang } from '@/utils/textLang'
import { m } from '@/paraglide/messages.js'
import * as motion from 'motion/react-m'
import { enter } from './pageMotion'
import {
  type Icon as PhosphorIcon,
  ArrowDownIcon, ArrowSquareOutIcon, ArrowUpRightIcon, CheckIcon, CircleIcon, ClipboardTextIcon, CopyIcon,
  CrownIcon, CurrencyDollarIcon, FileTextIcon, LinkIcon, ListIcon, StarIcon, WarningIcon, XCircleIcon, XIcon,
} from '@phosphor-icons/react'
import { surveyUrl } from './survey'
import { useEffect, useState } from 'react'
import { playTap, playNotification, playSelect, playCaution } from '@/composables/useSound'
import { copyText } from './clipboard'
import { CHANNEL_TAGS, getResultTagChipClass, getResultTagIcon, getResultTagLabel, METHOD_TAGS } from '@/config/resultTags'
import type { PlatformResult, SearchResult } from '@/types/vndb'
import './results.css'

// 获取平台图标组件
export function getPlatformIconComponent(color: string): PhosphorIcon {
  const icons: Record<string, PhosphorIcon> = {
    lime: StarIcon,
    white: CircleIcon,
    gold: CurrencyDollarIcon,
    red: XCircleIcon,
  }
  return icons[color] || CircleIcon
}

function getRecommendText(color: string) {
  const texts: Record<string, string> = {
    lime: m.recommended(),
    gold: m.paid(),
    red: m.not_recommended(),
  }
  return texts[color] || ''
}

function ResultRow({ item, position }: { item: SearchResult; position: number }) {
  const [copied, setCopied] = useState(0)
  useEffect(() => {
    if (!copied) { return }
    const timer = window.setTimeout(() => setCopied(0), 2000)
    return () => window.clearTimeout(timer)
  }, [copied])
  let displayUrl = item.url
  try { displayUrl = decodeURIComponent(displayUrl) } catch {}

  return (
    <li className="result-item group">
      <div className="flex items-start gap-2 sm:gap-3">
        <span className="mt-0.5 flex shrink-0 items-center gap-1.5 font-bold text-theme-primary"><FileTextIcon size={14} />{position + 1}</span>
        <KumoLink variant="plain" href={item.url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-start gap-1.5 break-words text-sm font-medium">
          <span className="min-w-0 flex-1" lang={japaneseTextLang(item.title)}>{item.title}</span><ArrowSquareOutIcon size={14} className="mt-1 shrink-0 opacity-0 group-hover:opacity-70" />
        </KumoLink>
        <Button type="button" variant="ghost" shape="square" size="sm" aria-label={m.copy_link()} className="shrink-0 rounded-lg opacity-70 pointer-fine:opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => {
          playTap()
          void copyText(item.url).then((ok) => {
            if (ok) { playNotification(); setCopied(Date.now()) } else { playCaution() }
          })
        }}>{copied ? <CheckIcon /> : <CopyIcon />}</Button>
      </div>
      <output className="sr-only">{copied ? m.copied_clipboard() : ''}</output>
      {displayUrl && <div className="ml-8 flex items-center gap-2"><LinkIcon size={12} className="shrink-0 text-theme-primary/50" /><span className="font-mono text-xs break-all text-muted-foreground">{displayUrl}</span></div>}
    </li>
  )
}

function Filter({ label, value, options, onChange }: {
  label: string
  value: string
  options: typeof CHANNEL_TAGS
  onChange: (value: string) => void
}) {
  if (options.length < 2 && !value) { return null }
  return (
    <fieldset aria-label={label} className="flex flex-wrap gap-2">
      <Button size="sm" variant={value ? 'secondary' : 'primary'} aria-pressed={!value} onClick={() => { playSelect(); onChange('') }}>{label}</Button>
      {options.map(({ key, label: tagLabel, icon: Icon }) =>
        <Button size="sm" variant={value === key ? 'primary' : 'secondary'} aria-pressed={value === key}
          key={key} icon={<Icon size={12} />} onClick={() => { playSelect(); onChange(value === key ? '' : key) }}>{tagLabel()}</Button>)}
    </fieldset>
  )
}

export function createResultFilters() {
  return createStore(() => ({ visible: {} as Record<string, number>, channel: '', method: '' }))
}

export function Results({ filters, platforms, complete, resultsPerPage, autoLoadMore, showPlatformIcons, compactMode, animations, dismissSurvey }: {
  filters: ReturnType<typeof createResultFilters>
  dismissSurvey?: () => void
  platforms: ReadonlyMap<string, PlatformResult>
  complete: boolean
  resultsPerPage: number
  autoLoadMore: boolean
  showPlatformIcons: boolean
  compactMode: boolean
  animations: boolean
}) {
  const { visible, channel, method } = useStore(filters)
  const countPerPage = Number.isFinite(resultsPerPage) && resultsPerPage > 0 ? resultsPerPage : 10
  const cards = Array.from(platforms.values(), (platform) => ({
    platform,
    items: platform.items.filter((item) => (!channel || item.tags?.includes(channel)) && (!method || item.tags?.includes(method))),
  })).filter(({ items }) => items.length > 0 || (!channel && !method))
  const available = new Set(Array.from(platforms.values()).flatMap(({ items }) => items.flatMap(({ tags }) => tags ?? [])))

  const channels = CHANNEL_TAGS.filter(({ key }) => available.has(key))
  const methods = METHOD_TAGS.filter(({ key }) => available.has(key))
  if (!platforms.size && !complete) { return null }

  return (
    <section id="results" className="results-region space-y-4" aria-label={m.search_results()}>
      {complete && dismissSurvey && <motion.aside aria-labelledby="survey-title" {...enter(animations, 6, 0, .22)}>
        <LayerCard className="survey-invite">
          <span className="survey-icon" aria-hidden="true"><ClipboardTextIcon size={21} /></span>
          <div>
            <h2 id="survey-title" className="text-base font-semibold">{m.survey_title()}</h2>
            <p>{m.survey_description()}</p>
          </div>
          <LinkButton variant="primary" className="survey-action" href={surveyUrl} target="_blank" rel="noopener noreferrer" onClick={dismissSurvey}>
            {m.survey_action()} <ArrowUpRightIcon size={16} aria-hidden="true" />
          </LinkButton>
          <Button type="button" className="survey-dismiss" variant="ghost" shape="square" aria-label={m.survey_dismiss()} onClick={dismissSurvey}>
            <XIcon size={18} />
          </Button>
        </LayerCard>
      </motion.aside>}
      {(channels.length > 1 || methods.length > 1 || channel || method) && <LayerCard className="result-filter-panel space-y-2.5 px-3 py-3 sm:rounded-xl sm:px-4">
        <Filter label={m.all_channels()} value={channel} options={channels} onChange={channel => filters.setState({ channel })} />
        <Filter label={m.all_methods()} value={method} options={methods} onChange={method => filters.setState({ method })} />
      </LayerCard>}
      {cards.map(({ platform, items }) => {
        const Icon = getPlatformIconComponent(platform.color)
        const tags = Array.from(new Set(items.flatMap(({ tags }) => tags ?? [])))
        const limit = autoLoadMore ? items.length : visible[platform.name] ?? countPerPage
        const more = Math.min(20, items.length - limit)
        const title = <>{showPlatformIcons && <Icon size={24} />}{platform.name}</>
        const recommendation = getRecommendText(platform.color)

        return (
          <motion.article key={platform.name} {...enter(animations)}>
            <LayerCard id={`platform-${platform.name}`} className={`result-card ${compactMode ? 'compact p-3' : 'p-4 sm:p-5 md:p-6'}`}>
            <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-border pb-3">
              <h2 className="min-w-0 break-words text-lg font-semibold sm:text-xl">
                {platform.url ? <KumoLink variant="plain" href={platform.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 hover:opacity-80">{title}<ArrowSquareOutIcon size={16} /></KumoLink> : <span className="inline-flex items-center gap-2">{title}</span>}
              </h2>
              {recommendation && <Badge variant={platform.color === 'red' ? 'error' : platform.color === 'gold' ? 'warning' : 'success'}
                icon={platform.color === 'red' ? <WarningIcon size={14} /> : <CrownIcon size={14} />}>{recommendation}</Badge>}
              {tags.map((tag) => {
                const TagIcon = getResultTagIcon(tag)
                return <Badge variant="secondary" icon={<TagIcon size={12} />} className={getResultTagChipClass(tag)} key={tag}>{getResultTagLabel(tag)}</Badge>
              })}
              <Badge variant="blue" icon={<ListIcon size={14} />} className="ml-auto">{items.length}</Badge>
            </div>
            {platform.error && <Banner role="alert" variant="error">{platform.error}</Banner>}
            <ul className="results-list contain-layout space-y-2">
              {items.slice(0, limit).map((item, position) => <ResultRow key={JSON.stringify([item.url, item.title, item.tags])} item={item} position={position} />)}
            </ul>
            {more > 0 ? <div className="mt-6 flex justify-center">
              <Button type="button" size="lg" variant="secondary" onClick={() => {
                playTap()
                filters.setState({ visible: { ...visible, [platform.name]: limit + more } })
              }}><ArrowDownIcon size={16} />{m.load_more()} ({more})</Button>
            </div> : items.length > countPerPage && <p className="mt-5 text-center text-sm text-muted-foreground">{m.loaded_all({ count: items.length })}</p>}
            </LayerCard>
          </motion.article>
        )
      })}
      {complete && cards.length === 0 && (channel || method
        ? <LayerCard className="space-y-3 p-4 text-center">
          <p role="status">{m.no_filter_match()}</p>
          <Button type="button" variant="secondary" onClick={() => { filters.setState({ channel: '', method: '' }) }}>{m.clear_filters()}</Button>
        </LayerCard>
        : <p role="status" className="text-center">{m.no_results()}</p>)}
    </section>
  )
}
