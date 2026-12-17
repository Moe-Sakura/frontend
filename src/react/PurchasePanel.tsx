import { Badge } from '@cloudflare/kumo/components/badge'
import { Button, LinkButton } from '@cloudflare/kumo/components/button'
import { Collapsible } from '@cloudflare/kumo/components/collapsible'
import { LayerCard } from '@cloudflare/kumo/components/layer-card'
import { Link } from '@cloudflare/kumo/components/link'
import { ArrowUpRightIcon, CaretDownIcon, MonitorIcon, TicketIcon } from '@phosphor-icons/react'
import { useState } from 'react'
import type { Edition, PurchaseCatalog, PurchaseLink } from '@/api/vndbPurchases'
import voucher from '@/assets/dlsite-voucher.svg'
import { dlsiteAffiliateUrl, dlsiteCoupon } from '@/config/dlsite'
import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { japaneseTextLang } from '@/utils/textLang'
import { formatPlatform } from '@/utils/vndbFormat'
import { workLanguage } from './workLanguage'
import './purchase.css'

const regions = { jp: m.purchase_jp, hk: m.purchase_hk, eu: m.purchase_eu, na: m.purchase_na }

function CouponArtwork({ multiple }: { multiple: boolean }) {
  return <>
    <span className="flex min-w-0 flex-col items-start gap-1">
      <span className="text-xs font-medium text-white/90">{m.purchase_sponsored()}</span>
      <strong className="text-lg leading-tight font-bold sm:text-2xl">{m.purchase_promo()}</strong>
      <span className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-amber-100 px-3 py-1.5 text-xs font-bold text-rose-900 sm:text-sm">
        <TicketIcon size={16} />{multiple ? m.purchase_choose() : m.purchase_claim()}{multiple ? <CaretDownIcon size={15} /> : <ArrowUpRightIcon size={15} />}
      </span>
      <span className="mt-1 text-xs font-normal text-white/95">{m.purchase_return_hint()}</span>
    </span>
    <svg viewBox="0 0 272 176" aria-hidden="true" className="shrink-0">
      <image href={voucher} width="272" height="176" />
      <g transform="translate(46 62) rotate(-15)">
        <rect x="28" y="13" width="68" height="68" rx="14" fill="#fff" />
        <image href="/store-icons/dlsite.png" x="31" y="16" width="62" height="62" />
      </g>
    </svg>
  </>
}

function productCode(link: PurchaseLink) {
  return /\/product_id\/([a-z]+\d+)/i.exec(link.url)?.[1]
}

// 商品行和领券后的继续购买共用目标，缓存和版本匹配仍用原始商店地址。
function productLink(link: PurchaseLink, isDlsite: boolean) {
  const affiliate = isDlsite ? dlsiteAffiliateUrl(link.url, getLocale()) : null
  return {
    sponsored: Boolean(affiliate),
    anchor: {
      href: affiliate ?? link.url,
      target: '_blank',
      rel: affiliate ? 'sponsored noopener noreferrer' : 'noopener noreferrer',
    },
  }
}

type Store = PurchaseCatalog['groups'][number]

function Coupon({ href, workId, group }: { href: string; workId: string; group: Store }) {
  const { links } = group
  const storageKey = `searchgal_dlsite_${workId}`
  const [choosing, setChoosing] = useState(false)
  const [selected, setSelected] = useState(() => {
    try { return sessionStorage.getItem(storageKey) } catch { return null }
  })
  // 只记录用户选中的商品。推广页没有领券成功回调，返回本站不代表已领券。
  function selectProduct(url: string | null) {
    setSelected(url)
    setChoosing(false)
    try {
      if (url) { sessionStorage.setItem(storageKey, url) }
      else { sessionStorage.removeItem(storageKey) }
    } catch {
      // 禁用存储时，仍可在当前弹窗继续购买。
    }
  }

  // 跳转地址始终取自当前作品已校验的 DLsite 列表，不能直接使用缓存的 URL。
  const product = links.find(link => link.url === selected)
  if (product?.editions[0]) {
    const destination = productLink(product, true)
    return <LayerCard className="purchase-resume" data-store={group.id}>
      <div className="flex items-center gap-2 text-sm font-semibold">
        <img src="/store-icons/dlsite.png" width={24} height={24} alt="" className="rounded-md bg-white" />
        DLsite <span className="text-xs font-normal text-muted-foreground">{productCode(product)}</span>
        {destination.sponsored && <span className="ml-auto text-xs font-normal text-muted-foreground">{m.purchase_sponsored()}</span>}
      </div>
      <EditionDetails edition={product.editions[0]} />
      <p className="text-xs text-muted-foreground">{m.purchase_checkout_hint()}</p>
      <div className="flex flex-wrap items-center gap-2">
        <LinkButton variant="primary" {...destination.anchor}
          className="purchase-continue" onClick={() => selectProduct(null)}>
          {m.purchase_continue()} <ArrowUpRightIcon size={16} />
        </LinkButton>
        <Button variant="ghost" size="sm" onClick={() => selectProduct(null)}>{m.purchase_back()}</Button>
      </div>
    </LayerCard>
  }

  const first = links[0]
  if (!first) { return null }
  const campaign = { href, target: '_blank', rel: 'sponsored noopener noreferrer' }
  if (!choosing) {
    return <>
      {links.length === 1
        ? <Link variant="plain" {...campaign} className="purchase-coupon" onClick={() => selectProduct(first.url)}>
          <CouponArtwork multiple={false} />
        </Link>
        : <Button variant="ghost" className="purchase-coupon" onClick={() => setChoosing(true)}>
          <CouponArtwork multiple />
        </Button>}
      <StoreGroup group={group} />
    </>
  }
  return <LayerCard className="purchase-store overflow-hidden" data-store={group.id}>
    <div className="flex items-center justify-between gap-3 px-3 py-2 text-sm font-semibold">
      {m.purchase_select()}
      <Button variant="ghost" size="sm" onClick={() => setChoosing(false)}>{m.back()}</Button>
    </div>
    {links.map(link => link.editions[0] && <Link key={link.url} variant="plain" {...campaign}
      className="purchase-item border-t border-kumo-line" onClick={() => selectProduct(link.url)}>
      <EditionDetails edition={link.editions[0]} />
      <span className="text-xs">{productCode(link)}</span>
      <ArrowUpRightIcon size={16} className="shrink-0" />
    </Link>)}
  </LayerCard>
}

function EditionDetails({ edition }: { edition: Edition }) {
  return <span className="flex min-w-0 flex-1 flex-col gap-1.5" data-release={edition.id}>
    <span className="font-semibold text-kumo-default" lang={japaneseTextLang(edition.title)}>{edition.title}</span>
    <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
      {edition.platforms.length > 0 && <span className="inline-flex items-center gap-1"><MonitorIcon size={13} />{edition.platforms.map(formatPlatform).join(' / ')}</span>}
      {edition.released && <span>{edition.released}</span>}
      {edition.publisher && <span>{edition.publisher}</span>}
    </span>
    {edition.languages.length > 0 && <span className="flex flex-wrap gap-1">
      {edition.languages.map(lang => <Badge key={lang} variant="purple">{workLanguage(lang)}</Badge>)}
    </span>}
  </span>
}

function StoreItem({ link, isDlsite }: { link: PurchaseLink; isDlsite: boolean }) {
  const [latest, ...older] = link.editions
  if (!latest) { return null }
  const destination = productLink(link, isDlsite)
  return <li className="border-t border-kumo-line">
    <Link variant="plain" {...destination.anchor} className="purchase-item">
      <EditionDetails edition={latest} />
      {link.region && <Badge variant="blue">{regions[link.region]()}</Badge>}
      {isDlsite ? <span className="flex shrink-0 flex-col items-end gap-1">
        <span className="purchase-buy inline-flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold">
          {m.purchase_title()} <ArrowUpRightIcon aria-hidden="true" size={15} />
        </span>
        <span className="text-xs text-muted-foreground">
          {productCode(link)}{destination.sponsored && ` · ${m.purchase_sponsored()}`}
        </span>
      </span> : <ArrowUpRightIcon aria-hidden="true" size={17} className="shrink-0" />}
    </Link>
    {older.length > 0 && <Collapsible.Root className="px-4 pb-3">
      <Collapsible.DefaultTrigger className="text-xs text-kumo-link">{m.purchase_older({ count: older.length })}</Collapsible.DefaultTrigger>
      <Collapsible.Panel className="mt-3 space-y-3 border-l-2 border-kumo-line pl-3 text-sm">
        {older.map(edition => <EditionDetails key={edition.id} edition={edition} />)}
      </Collapsible.Panel>
    </Collapsible.Root>}
  </li>
}

function StoreGroup({ group }: { group: Store }) {
  return <LayerCard className="purchase-store overflow-hidden" data-store={group.id}>
    <Collapsible.Root defaultOpen>
      <Collapsible.Trigger className="purchase-store-heading">
        <img src={`/store-icons/${group.id}.png`} width={28} height={28} className="rounded-md bg-white object-contain" alt="" />
        <span className="flex-1 text-left text-sm font-semibold">{group.name}</span>
        <span className="text-xs text-muted-foreground">{m.purchase_links({ count: group.links.length })}</span>
        <CaretDownIcon className="size-4 shrink-0" />
      </Collapsible.Trigger>
      <Collapsible.Panel>
        <ul>{group.links.map(link => <StoreItem key={link.url} link={link} isDlsite={group.id === 'dlsite'} />)}</ul>
      </Collapsible.Panel>
    </Collapsible.Root>
  </LayerCard>
}

export function PurchasePanel({ workId, title, catalog }: { workId: string; title: string; catalog: PurchaseCatalog }) {
  const { groups, releaseCount } = catalog
  return <div className="purchase-body space-y-3 p-3 sm:space-y-4 sm:p-5">
    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
      <h3 className="text-base font-bold" lang={japaneseTextLang(title)}>{title}</h3>
      <p className="purchase-count text-xs text-muted-foreground">{m.purchase_counts({ stores: groups.length, releases: releaseCount })}</p>
    </div>
    {groups.map(group => group.id === 'dlsite' && dlsiteCoupon
      ? <Coupon key={workId} href={dlsiteCoupon} workId={workId} group={group} />
      : <StoreGroup key={group.id} group={group} />)}
    <p className="text-xs text-muted-foreground">{m.purchase_hint()}</p>
  </div>
}
