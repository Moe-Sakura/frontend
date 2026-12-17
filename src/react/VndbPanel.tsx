import { Badge } from '@cloudflare/kumo/components/badge'
import { Banner } from '@cloudflare/kumo/components/banner'
import { Button, LinkButton } from '@cloudflare/kumo/components/button'
import { LayerCard } from '@cloudflare/kumo/components/layer-card'
import { Link as KumoLink } from '@cloudflare/kumo/components/link'
import { Loader } from '@cloudflare/kumo/components/loader'
import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { fetchGameVideoUrl, fetchVndbCharacters, fetchVndbQuotes } from '@/api/vndb'
import { getAiTranslateApiUrl, getAiTranslateModel, getVideoParseApiUrl, getVndbApiBaseUrl, getVndbImageProxyUrl } from '@/api/config'
import { skipToken, useQuery } from '@tanstack/react-query'
import { hour } from './requestCache'
import { translateAllContent } from '@/api/translate'
import { japaneseTextLang } from '@/utils/textLang'
import { formatDate, formatDevStatus, formatPlatform, formatRelation, getDevStatusColor, getTagCategoryClass, renderDescription } from '@/utils/vndbFormat'
import type { TranslateAllResult, VndbInfo } from '@/types/vndb'
import {
  ArrowSquareOutIcon, ArrowUpRightIcon, ArrowsLeftRightIcon, BuildingsIcon, CalendarDotsIcon, CaretLeftIcon,
  ClockIcon, GameControllerIcon, GitBranchIcon, GlobeIcon, ImageIcon, LinkSimpleIcon, MonitorIcon, PlayIcon,
  QuotesIcon, RobotIcon, ShoppingCartIcon, StarIcon, TagIcon, TextAlignLeftIcon, TranslateIcon, UsersIcon,
} from '@phosphor-icons/react'
import type { Icon as PhosphorIcon } from '@phosphor-icons/react'
import { AnimatePresence } from 'motion/react'
import { useState } from 'react'
import type { ReactNode } from 'react'
import { workLanguage } from './workLanguage'
import { RichText } from './RichText'
import { VndbGallery } from './VndbGallery'
import { VndbImage } from './VndbImage'
import './vndb.css'

function hasText(value: TranslateAllResult) {
  return Boolean(value.description || value.tags?.some(Boolean) || value.quotes?.some(Boolean))
}

const pill = 'min-h-8 px-2'
const aliasChip = 'min-w-0 max-w-full whitespace-normal break-words'

const characterPlaceholder = <UsersIcon size={16} className="text-rose-400 dark:text-rose-600" />

function SectionHeading({ icon: Icon, color, children }: { icon: PhosphorIcon; color: string; children: ReactNode }) {
  return <div className="flex items-center gap-2"><Icon size={16} className={color} />{children}</div>
}

function Fact({ icon: Icon, label, children, wide }: {
  icon: PhosphorIcon
  label: string
  children: ReactNode
  wide?: boolean
}) {
  return <div className={`flex min-w-0 items-center gap-2 ${wide ? 'col-span-2 sm:col-span-1' : ''}`}>
    <span className="section-icon size-8"><Icon size={14} /></span>
    <div className="min-w-0">
      <dt className="text-[10px] text-muted-foreground">{label}</dt>
      <dd className="text-sm font-bold break-words">{children}</dd>
    </div>
  </div>
}

function TranslationBadge({ active, compact }: { active: boolean; compact?: boolean }) {
  if (!active) { return null }
  return <Badge variant="blue" icon={<RobotIcon size={10} />}>{compact ? 'AI' : m.work_translated()}</Badge>
}

export function VndbPanel({ work, animations, onClose, onPurchase }: {
  work: VndbInfo
  onPurchase?: () => void
  animations: boolean
  onClose: () => void
}) {
  const id = work.id
  const base = getVndbApiBaseUrl()
  const cast = useQuery({
    queryKey: ['characters', base, getVndbImageProxyUrl(), id],
    enabled: !work.characters,
    queryFn: id ? () => fetchVndbCharacters(id, true) : skipToken,
    staleTime: hour,
  })
  const lines = useQuery({
    queryKey: ['quotes', base, id],
    enabled: !work.quotes,
    queryFn: id ? () => fetchVndbQuotes(id, true) : skipToken,
    staleTime: hour,
  })
  const trailer = useQuery({
    queryKey: ['video', getVideoParseApiUrl(), id],
    queryFn: id ? () => fetchGameVideoUrl(id, true) : skipToken,
  })
  const characters = work.characters ?? cast.data ?? (cast.isError ? [] : undefined)
  const quotes = work.quotes ?? lines.data ?? (lines.isError ? [] : undefined)
  const video = trailer.isError ? null : trailer.data

  // 翻译只响应显式点击，不随切页、重连或窗口聚焦自动请求。
  const tags = work.tags.map(tag => tag.name)
  const texts = quotes?.map(item => item.quote)
  const { data: translation, isFetching: translating, isError: translationError, refetch } = useQuery({
    queryKey: ['translation', getAiTranslateApiUrl(), getAiTranslateModel(), base, id ?? work.mainName, work.description, tags, texts],
    enabled: false,
    staleTime: 24 * hour,
    gcTime: 24 * hour,
    queryFn: async () => {
      const result = await translateAllContent(work.description, tags, texts ?? [])
      if (!hasText(result)) { throw new Error('Empty translation') }
      return result
    },
  })
  const [showOriginal, setShowOriginal] = useState(false)
  const [expanded, setExpanded] = useState({ names: false, relations: false, characters: false, quotes: false })
  const [image, setImage] = useState<number | null>(null)

  function toggle(section: keyof typeof expanded) {
    setExpanded((state) => ({ ...state, [section]: !state[section] }))
  }

  const translatedDescription = translation?.description || work.translatedDescription
  const translatedTags = translation?.tags?.some(Boolean) ?? false
  const translatedQuotes = translation?.quotes?.some(Boolean) ?? false
  const hasTranslation = Boolean(translatedDescription || translatedTags || translatedQuotes)
  const description = (!showOriginal && translatedDescription) || work.description
  const gallery = [
    ...(work.mainImageUrl ? [{ url: work.mainImageUrl, caption: m.work_gallery_caption({ title: work.mainName, label: m.work_cover() }) }] : []),
    ...work.screenshots.map((url, index) => ({ url, caption: m.work_gallery_caption({ title: work.mainName, label: m.work_screenshot_index({ count: index + 1 }) }) })),
  ]
  const actions = <div className="flex shrink-0 items-center gap-2">
    {hasTranslation ? <Button type="button" variant="secondary" size="sm" aria-label={showOriginal ? m.show_translation() : m.show_original()} className={pill} onClick={() => { setShowOriginal(!showOriginal) }}>
      <ArrowsLeftRightIcon className="size-3.5" /><span className="hidden sm:inline">{showOriginal ? m.work_translation() : m.work_original()}</span>
    </Button> : <Button type="button" variant="primary" size="sm" aria-label={translating ? m.translating() : m.ai_translate()} className={pill} onClick={() => { void refetch() }} disabled={translating || Boolean(work.id && quotes === undefined)}>
      {translating ? <Loader size="sm" /> : <RobotIcon className="size-3.5" />}
      <span className="hidden sm:inline">{translating ? m.translating() : m.ai_translate()}</span>
    </Button>}
    {work.id && <LinkButton size="sm" className={pill} aria-label="VNDB" href={`https://vndb.org/${work.id}`} target="_blank" rel="noopener noreferrer"><ArrowSquareOutIcon className="size-3.5" /><span className="hidden sm:inline">VNDB</span></LinkButton>}
  </div>

  return (
    <section className="app-sheet sg-vndb">
      <header className="page-heading">
        <Button variant="ghost" size="sm" onClick={onClose}><CaretLeftIcon size={16} />{m.back()}</Button>
        <h1>{m.work_details()}</h1>
        {actions}
      </header>
      <div className="vndb-content mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-6 sm:py-8">
        <LayerCard className="panel-card flex flex-col gap-4 p-4 sm:flex-row" data-vndb-section="overview">
          {work.mainImageUrl && <Button variant="ghost" aria-label={m.work_open_cover()} className="sg-image-button block w-full shrink-0 self-start rounded-xl sm:w-40 md:w-48" onClick={() => { setImage(0) }}>
            <VndbImage className="w-full rounded-xl shadow-lg transition-opacity hover:opacity-90" src={work.mainImageUrl} alt={work.mainName} />
          </Button>}
          <div className="min-w-0 flex-1">
            <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
              <h3 className="min-w-0 text-xl leading-tight font-bold break-words" lang={japaneseTextLang(work.mainName)}>{work.mainName}</h3>
              {onPurchase && <Button type="button" size="sm" variant="primary" onClick={onPurchase}>
                <ShoppingCartIcon className="size-4" />{m.purchase_title()}
              </Button>}
            </div>
            {work.originalTitle && work.originalTitle !== work.mainName && <p className="mb-0.5 text-sm break-words text-muted-foreground" lang={japaneseTextLang(work.originalTitle)}>{work.originalTitle}</p>}
            {work.alttitle && work.alttitle !== work.originalTitle && <p className="mb-3 text-xs break-words text-muted-foreground italic" lang={japaneseTextLang(work.alttitle)}>{work.alttitle}</p>}
            {work.names.length > 1 && <div className="mb-4 flex flex-wrap gap-1.5" data-vndb-grid="names">
              {(expanded.names ? work.names : work.names.slice(0, 4)).map((name) => <Badge variant="blue" className={aliasChip} key={name}><span lang={japaneseTextLang(name)}>{name}</span></Badge>)}
              {work.names.length > 4 && <Button variant="secondary" size="xs" aria-expanded={expanded.names} className="rounded-full bg-gray-100 px-2 py-0.5 text-xs text-gray-600 hover:bg-gray-200 dark:bg-slate-700 dark:text-slate-300 dark:hover:bg-slate-600" onClick={() => { toggle('names') }}>{expanded.names ? m.work_collapse() : `+${work.names.length - 4}`}</Button>}
            </div>}
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3" data-vndb-grid="facts">
              {!!work.rating && <Fact icon={StarIcon} label={m.work_rating()}>
                {(work.rating / 10).toFixed(1)}{work.votecount !== undefined && <span className="ml-1 text-[10px] font-normal text-gray-400">({work.votecount})</span>}
              </Fact>}
              {!!work.play_hours && <Fact icon={ClockIcon} label={m.work_duration()}>{work.play_hours}h</Fact>}
              {work.released && <Fact icon={CalendarDotsIcon} label={m.work_release()}>{getLocale() === 'zh' ? formatDate(work.released) : work.released}</Fact>}
              {!!work.developers?.length && <Fact icon={BuildingsIcon} label={m.work_developer()} wide>{work.developers.map(({ name }) => name).join(', ')}</Fact>}
              {typeof work.devstatus === 'number' && <Fact icon={GameControllerIcon} label={m.work_status()}><span className={getDevStatusColor(work.devstatus)}>{formatDevStatus(work.devstatus)}</span></Fact>}
              {work.olang && <Fact icon={GlobeIcon} label={m.language()}>{workLanguage(work.olang)}</Fact>}
            </dl>
            {work.tags.length > 0 && <div className="mt-4 border-t border-gray-200/50 pt-3 dark:border-slate-700/50">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-1">
                <div className="flex items-center gap-2">
                  <TagIcon size={14} className="text-violet-500" /><h4 className="text-xs font-bold">{m.work_tags()}</h4>
                  {translating && <Loader size={10} className="text-violet-500" />}
                  <TranslationBadge active={translatedTags && !showOriginal} compact />
                </div>
                <ul className="flex gap-1.5 text-[9px] text-gray-500 dark:text-slate-400">
                  <li className="flex items-center gap-0.5"><span className="size-1.5 rounded-full bg-violet-500" />{m.work_tag_content()}</li>
                  <li className="flex items-center gap-0.5"><span className="size-1.5 rounded-full bg-blue-500" />{m.work_tag_technical()}</li>
                  <li className="flex items-center gap-0.5"><span className="size-1.5 rounded-full bg-amber-500" />{m.work_tag_adult()}</li>
                </ul>
              </div>
              <ul className="flex flex-wrap gap-1">
                {work.tags.map((tag, index) => <li className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${getTagCategoryClass(tag.category ?? '')}`} title={tag.name} key={tag.id}>{(!showOriginal && translation?.tags?.[index]) || tag.name}</li>)}
              </ul>
            </div>}
            {translationError && <Banner role="alert" variant="error">{m.translation_failed()}</Banner>}
          </div>
        </LayerCard>
        {description && <LayerCard className="panel-card p-4" data-vndb-section="description">
          <div className="mb-3 flex items-center justify-between gap-2">
            <SectionHeading icon={TextAlignLeftIcon} color="text-theme-primary"><h4 className="text-sm font-bold">{m.work_description()}</h4>{translating && <Loader size={12} className="text-theme-primary" />}</SectionHeading>
            <TranslationBadge active={Boolean(translatedDescription) && !showOriginal} />
          </div>
          <RichText className="vndb-description text-sm leading-relaxed break-words text-gray-700 dark:text-slate-300" html={renderDescription(description)} />
        </LayerCard>}
        {(!!work.languages?.length || !!work.platforms?.length) && <LayerCard className="panel-card grid gap-4 p-4 sm:grid-cols-2" data-vndb-section="support">
          {!!work.languages?.length && <div className="space-y-2">
            <SectionHeading icon={TranslateIcon} color="text-rose-500"><h4 className="text-sm font-bold">{m.work_languages()}</h4></SectionHeading>
            <ul className="flex flex-wrap gap-1.5">{work.languages.map((lang) => <li key={lang}><Badge variant="purple">{workLanguage(lang)}</Badge></li>)}</ul>
          </div>}
          {!!work.platforms?.length && <div className="space-y-2">
            <SectionHeading icon={MonitorIcon} color="text-green-500"><h4 className="text-sm font-bold">{m.work_platforms()}</h4></SectionHeading>
            <ul className="flex flex-wrap gap-1.5">{work.platforms.map((platform) => <li key={platform}><Badge variant="teal">{formatPlatform(platform)}</Badge></li>)}</ul>
          </div>}
        </LayerCard>}
        {(work.relations.length > 0 || work.extlinks.length > 0) && <LayerCard className="panel-card grid gap-4 p-4 lg:grid-cols-2" data-vndb-section="links">
          {work.relations.length > 0 && <div className="min-w-0 space-y-2">
            <SectionHeading icon={GitBranchIcon} color="text-amber-500"><h4 className="text-sm font-bold">{m.work_related()}</h4><span className="text-xs text-gray-400">({work.relations.length})</span></SectionHeading>
            <ul className="custom-scrollbar max-h-48 space-y-1.5 overflow-y-auto pr-1">
              {(expanded.relations ? work.relations : work.relations.slice(0, 5)).map((relation) => <li key={`${relation.id}-${relation.relation}`}>
                <KumoLink variant="plain" href={`https://vndb.org/${relation.id}`} target="_blank" rel="noopener noreferrer" className="group flex items-center gap-2 rounded-lg bg-amber-50 p-1.5 hover:bg-amber-100 dark:bg-amber-900/20 dark:hover:bg-amber-900/30">
                  <span className="shrink-0 rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-800 dark:text-amber-200">{formatRelation(relation.relation)}</span>
                  <span className="min-w-0 flex-1 truncate text-xs text-gray-700 group-hover:underline dark:text-slate-300" lang={japaneseTextLang(relation.title)}>{relation.title}</span>
                </KumoLink>
              </li>)}
            </ul>
            {work.relations.length > 5 && <Button type="button" variant="ghost" size="sm" aria-expanded={expanded.relations} className="h-auto w-full py-1 text-[10px] text-amber-600 dark:text-amber-400" onClick={() => { toggle('relations') }}>{expanded.relations ? m.work_collapse() : m.work_more({ count: work.relations.length - 5 })}</Button>}
          </div>}
          {work.extlinks.length > 0 && <div className="min-w-0 space-y-2">
            <SectionHeading icon={LinkSimpleIcon} color="text-sky-500"><h4 className="text-sm font-bold">{m.work_links()}</h4></SectionHeading>
            <ul className="flex flex-wrap gap-1.5">{work.extlinks.map((link) => <li key={link.url}><KumoLink variant="plain" href={link.url} target="_blank" rel="noopener noreferrer" className="inline-flex max-w-full items-center gap-1 rounded-lg bg-sky-100 px-2 py-1 text-xs font-medium text-sky-700 hover:bg-sky-200 dark:bg-sky-900/30 dark:text-sky-400 dark:hover:bg-sky-900/50"><span className="break-all">{link.label || link.name}</span><ArrowSquareOutIcon size={10} className="shrink-0" /></KumoLink></li>)}</ul>
          </div>}
        </LayerCard>}
        {!!characters?.length && <LayerCard className="panel-card p-4" data-vndb-section="characters">
          <div className="mb-3 flex items-center justify-between gap-2">
            <SectionHeading icon={UsersIcon} color="text-rose-500"><h4 className="text-sm font-bold">{m.characters()}</h4><span className="text-xs text-gray-400">({characters.length})</span></SectionHeading>
            {characters.length > 8 && <Button type="button" variant="ghost" size="sm" aria-expanded={expanded.characters} className="h-auto p-0 text-[10px] text-rose-600 dark:text-rose-400" onClick={() => { toggle('characters') }}>{expanded.characters ? m.work_collapse() : m.all()}</Button>}
          </div>
          <ul className="grid grid-cols-4 gap-2 sm:grid-cols-5 md:grid-cols-6 lg:grid-cols-8" data-vndb-grid="characters">
            {(expanded.characters ? characters : characters.slice(0, 8)).map(({ id, name, original, image }) => <li className="grid min-w-0" key={id}>
              <KumoLink variant="plain" href={`https://vndb.org/${id}`} target="_blank" rel="noopener noreferrer" title={original || name} className="group relative aspect-[3/4] w-full justify-center overflow-hidden rounded-lg bg-rose-50 shadow-sm transition-all hover:scale-105 hover:shadow-md dark:bg-rose-900/30">
                {image ? <VndbImage src={image} alt="" className="absolute inset-0 size-full object-cover" fallback={characterPlaceholder} /> : characterPlaceholder}
                <span className="absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/80 via-black/40 to-transparent p-1.5 pt-4 text-center text-[10px] font-medium text-white group-hover:underline" lang={japaneseTextLang(original || name)}>{original || name}</span>
              </KumoLink>
            </li>)}
          </ul>
        </LayerCard>}
        {work.id && characters === undefined && <span className="flex items-center gap-2 text-sm"><Loader size="sm" />{m.work_loading_characters()}</span>}
        {!!quotes?.length && <LayerCard className="panel-card p-4" data-vndb-section="quotes">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <SectionHeading icon={QuotesIcon} color="text-indigo-500"><h4 className="text-sm font-bold">{m.quotes()}</h4><span className="text-xs text-gray-400">({quotes.length})</span>{translating && <Loader size={12} className="text-indigo-500" />}</SectionHeading>
            <div className="flex items-center gap-2">
              <TranslationBadge active={translatedQuotes && !showOriginal} />
              {quotes.length > 3 && <Button type="button" variant="ghost" size="sm" aria-expanded={expanded.quotes} className="h-auto p-0 text-[10px] text-indigo-600 dark:text-indigo-400" onClick={() => { toggle('quotes') }}>{expanded.quotes ? m.work_collapse() : m.all()}</Button>}
            </div>
          </div>
          <div className="space-y-2">{(expanded.quotes ? quotes : quotes.slice(0, 3)).map(({ id, quote, character }, index) => <blockquote key={id} className="border-l-2 border-indigo-300 py-1 pl-3 dark:border-indigo-600">
            <p className="text-xs leading-relaxed break-words text-gray-700 italic dark:text-gray-300">“{(!showOriginal && translation?.quotes?.[index]) || quote}”</p>
            {character && <p className="mt-0.5 text-[10px] font-medium text-indigo-500 dark:text-indigo-400" lang={japaneseTextLang(character.original || character.name)}>— {character.original || character.name}</p>}
          </blockquote>)}</div>
        </LayerCard>}
        {work.id && quotes === undefined && <span className="flex items-center gap-2 text-sm"><Loader size="sm" />{m.work_loading_quotes()}</span>}
        {(video || Boolean(work.id && video === undefined) || work.screenshots.length > 0) && <LayerCard className="panel-card space-y-4 p-4" data-vndb-section="media">
          {video && <div className="space-y-2">
            <SectionHeading icon={PlayIcon} color="text-rose-500"><h4 className="text-sm font-bold">PV</h4><KumoLink variant="plain" href="https://www.touchgal.ink/" target="_blank" rel="noopener noreferrer" className="text-[10px] text-gray-500 hover:text-rose-500">TouchGal <ArrowUpRightIcon className="inline" size={11} aria-hidden /></KumoLink></SectionHeading>
            <div className="overflow-hidden rounded-lg bg-black"><video controls playsInline preload="metadata" className="block h-auto w-full" src={video}><track kind="captions" /></video></div>
          </div>}
          {work.id && video === undefined && <span className="flex items-center gap-2 text-sm"><Loader size="sm" />{m.work_loading_video()}</span>}
          {work.screenshots.length > 0 && <div className="space-y-2">
            <SectionHeading icon={ImageIcon} color="text-theme-accent"><h4 className="text-sm font-bold">{m.work_screenshots()}</h4><span className="text-xs text-gray-400">({work.screenshots.length})</span></SectionHeading>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" data-vndb-grid="screenshots">
              {work.screenshots.map((url, index) => <Button variant="ghost" className="sg-image-button group block overflow-hidden rounded-lg bg-gray-100 transition-transform hover:scale-[1.02] dark:bg-slate-700" key={url} aria-label={m.work_open_screenshot({ count: index + 1 })} onClick={() => { setImage(index + (work.mainImageUrl ? 1 : 0)) }}>
                <VndbImage src={url} alt={m.work_screenshot_index({ count: index + 1 })} className="h-auto w-full transition-transform duration-300 group-hover:scale-105" />
              </Button>)}
            </div>
          </div>}
        </LayerCard>}
      </div>
      <AnimatePresence custom={animations}>
        {image !== null && <VndbGallery images={gallery} index={image} onIndexChange={setImage} animations={animations} onClose={() => { setImage(null) }} />}
      </AnimatePresence>
    </section>
  )
}
