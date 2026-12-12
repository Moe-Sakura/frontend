import { Banner } from '@cloudflare/kumo/components/banner'
import { LayerCard } from '@cloudflare/kumo/components/layer-card'
import { Link as KumoLink } from '@cloudflare/kumo/components/link'
import { m } from '@/paraglide/messages.js'
import { GitPullRequestArrow, Info, Link2 } from 'lucide-react'
import { USAGE_CALLOUTS, USAGE_FOOTER_CALLOUTS, USAGE_TIPS } from '@/config/usageNotice'
import type { UsageCallout } from '@/config/usageNotice'
import * as motion from 'motion/react-m'
import { enter } from './pageMotion'
import { RichText } from './RichText'
import { FRIEND_LINKS, FRIEND_SUBMIT_URL, handleFriendLogoError } from '@/config/friendLinks'

function Callout({ callout }: { callout: UsageCallout }) {
  const { key, icon: Icon, html } = callout
  return (
    <Banner variant={key === 'api-backend' ? 'alert' : key === 'support' ? 'secondary' : 'default'}
      icon={<Icon size={16} />} size="sm"><RichText className="text-sm" html={html()} /></Banner>
  )
}

export function UsageNotice({ animations }: { animations: boolean }) {
  return (
    <motion.section className="home-information" {...enter(animations, 0, 0.18)}>
      <LayerCard className="usage-notice space-y-4 p-4 sm:p-6">
        <h2 className="mb-4 flex items-center gap-2 text-base font-semibold"><span className="section-icon grid size-8 place-items-center"><Info size={18} /></span>{m.usage()}</h2>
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
      {FRIEND_LINKS.length > 0 && <LayerCard className="friends p-4 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold"><Link2 size={18} />{m.friend_links()}</h2>
          <KumoLink variant="plain" href={FRIEND_SUBMIT_URL} target="_blank" rel="noopener noreferrer" className="exchange-link flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold"><GitPullRequestArrow size={14} />{m.friend_exchange()}</KumoLink>
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {FRIEND_LINKS.map((friend) => <KumoLink variant="plain" href={friend.url} key={friend.url} target="_blank" rel="noopener noreferrer" className="friend-card flex min-w-0 items-center gap-3 rounded-md border border-border bg-background p-3">
            <img loading="lazy" referrerPolicy="no-referrer" src={friend.logo} alt="" className="size-10 shrink-0 rounded-lg object-cover" onError={(event) => { handleFriendLogoError(event.nativeEvent) }} />
            <div className="min-w-0"><h3 className="truncate text-sm font-bold">{friend.name}</h3><p className="truncate text-xs text-muted-foreground">{friend.desc}</p></div>
          </KumoLink>)}
        </div>
      </LayerCard>}
    </motion.section>
  )
}
