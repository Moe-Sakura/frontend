import { Banner } from '@cloudflare/kumo/components/banner'
import { LayerCard } from '@cloudflare/kumo/components/layer-card'
import { Link as KumoLink } from '@cloudflare/kumo/components/link'
import { m } from '@/paraglide/messages.js'
import {
  ArrowUpRightIcon, GitPullRequestIcon, GithubLogoIcon, InfoIcon, KeyboardIcon, LinkSimpleIcon,
} from '@phosphor-icons/react'
import { playTap } from '@/composables/useSound'
import repositoryData from '@/data/repository-opengraph.json'
import { USAGE_CALLOUTS, USAGE_FOOTER_CALLOUTS, USAGE_TIPS } from '@/config/usageNotice'
import type { UsageCallout } from '@/config/usageNotice'
import { ShortcutList } from './ShortcutList'
import { RichText } from './RichText'
import { FALLBACK_FRIEND_LOGO, FRIEND_LINKS, FRIEND_SUBMIT_URL, friendLogoSources } from '@/config/friendLinks'
import { useState } from 'react'

function FriendLogo({ logo }: { logo: string }) {
  const { sources, fallback } = friendLogoSources(logo)
  const [start, setStart] = useState(0)
  const exhausted = start > sources.length

  return (
    <picture className="block size-10 shrink-0">
      {sources.slice(start).map(({ src, type }) => <source key={src} type={type} srcSet={src} />)}
      <img loading="lazy" decoding="async" width={40} height={40} alt="" className="size-full rounded-lg object-cover"
        src={exhausted ? FALLBACK_FRIEND_LOGO : fallback}
        onError={exhausted ? undefined : ({ currentTarget }) => {
          // picture 只跳过不支持的格式。网络或解码失败时，从实际选中的下一项继续。
          const failed = sources.findIndex(({ src }) => currentTarget.currentSrc.endsWith(src))
          setStart(failed < 0 ? sources.length + 1 : failed + 1)
        }} />
    </picture>
  )
}

function Callout({ callout }: { callout: UsageCallout }) {
  const { key, icon: Icon, html } = callout
  return (
    <Banner variant={key === 'api-backend' ? 'alert' : key === 'support' ? 'secondary' : 'default'}
      icon={<Icon size={16} />} size="sm"><RichText className="text-sm" html={html()} /></Banner>
  )
}

export function UsageNotice() {
  return (
    <section className="home-information">
      <LayerCard id="usage" className="usage-notice space-y-4 p-4 sm:p-6">
        <h2 className="flex items-center gap-2 text-base font-semibold"><span className="section-icon grid size-8 place-items-center"><InfoIcon size={18} /></span>{m.usage()}</h2>
        {USAGE_CALLOUTS.map((callout) => <Callout key={callout.key} callout={callout} />)}
        <ul className="tips-list">
          {USAGE_TIPS.map(({ html, icon: Icon, key, iconClass }) => (
            <li className="flex gap-2 text-sm" key={key}>
              <Icon size={17} className={`mt-0.5 shrink-0 ${iconClass}`} />
              <RichText html={html()} />
            </li>
          ))}
        </ul>
        {USAGE_FOOTER_CALLOUTS.map((callout) => <Callout key={callout.key} callout={callout} />)}
      </LayerCard>
      <LayerCard id="shortcuts" className="space-y-4 p-4 sm:p-6">
        <h2 className="flex items-center gap-2 font-semibold"><KeyboardIcon size={19} />{m.keyboard()}</h2>
        <ShortcutList />
      </LayerCard>
      <LayerCard className="project-repositories space-y-4 p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold"><GithubLogoIcon size={19} />{m.about_project()}</h2>
          <KumoLink variant="plain" className="exchange-link flex items-center gap-1.5 px-3 py-2 text-xs font-semibold"
            href="https://github.com/Moe-Sakura" target="_blank" rel="noopener noreferrer" aria-label={m.open_github()}>
            GitHub<ArrowUpRightIcon size={15} aria-hidden="true" />
          </KumoLink>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
          <KumoLink href={import.meta.env.SG_SOURCE_URL}>{m.source_version()} <ArrowUpRightIcon size={14} /></KumoLink>
          <KumoLink href="/assets/licenses.txt">{m.source_license()} · AGPL-3.0-only</KumoLink>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {repositoryData.repositories.map((href) => (
            <KumoLink key={href} variant="plain" href={href} target="_blank" rel="noopener noreferrer" onClick={playTap}
              className="flex min-w-0 items-center justify-between gap-2 rounded-xl border border-border p-3 text-sm font-medium hover:bg-kumo-tint">
              {new URL(href).pathname.slice(1)}<ArrowUpRightIcon size={16} aria-hidden="true" />
            </KumoLink>
          ))}
        </div>
      </LayerCard>
      {FRIEND_LINKS.length > 0 && <LayerCard className="friends p-4 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold"><LinkSimpleIcon size={18} />{m.friend_links()}</h2>
          <KumoLink variant="plain" href={FRIEND_SUBMIT_URL} target="_blank" rel="noopener noreferrer" className="exchange-link flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"><GitPullRequestIcon size={14} />{m.friend_exchange()}</KumoLink>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FRIEND_LINKS.map((friend) => <KumoLink variant="plain" href={friend.url} key={friend.url} target="_blank" rel="noopener noreferrer" className="friend-card flex min-w-0 items-center rounded-md border border-border bg-background p-3">
            <FriendLogo logo={friend.logo} />
            <div className="min-w-0"><h3 className="truncate text-sm font-bold">{friend.name}</h3><p className="truncate text-xs text-muted-foreground">{friend.desc}</p></div>
          </KumoLink>)}
        </div>
      </LayerCard>}
    </section>
  )
}
