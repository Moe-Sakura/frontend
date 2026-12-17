import { Loader } from '@cloudflare/kumo/components/loader'
import { Tabs } from '@cloudflare/kumo/components/tabs'
import { m } from '@/paraglide/messages.js'
import { ChatsIcon, NotePencilIcon } from '@phosphor-icons/react'
import { lazy, type ReactNode, Suspense, useEffect, useState } from 'react'
import { MotionPanel } from './pageMotion'
import type { DiscussionTab } from './searchLocation'

const ChatPanel = lazy(() => import('./ChatPanel').then(({ ChatPanel }) => ({ default: ChatPanel })))
const CommentsPanel = lazy(() => import('./CommentsPanel').then(({ CommentsPanel }) => ({ default: CommentsPanel })))

const tabs = [
  { value: 'chat', label: m.chat_tab, Icon: ChatsIcon },
  { value: 'comments', label: m.comments_tab, Icon: NotePencilIcon },
] as const

// 首次选择才加载。切换时保留聊天连接、两边的草稿和滚动位置，离开社区时一起释放。
function Pane({ tab, active, children }: { tab: DiscussionTab; active: boolean; children: ReactNode }) {
  const [visited, setVisited] = useState(false)
  useEffect(() => { if (active) { setVisited(true) } }, [active])
  return (
    <div id={`discussion-${tab}`} role="tabpanel" aria-labelledby={`discussion-tab-${tab}`} hidden={!active}
      className={tab === 'comments' ? 'h-full overflow-y-auto overscroll-contain custom-scrollbar' : 'h-full'}>
      <Suspense fallback={<div className="grid h-full place-items-center"><Loader aria-label={m.loading()} /></div>}>
        {(active || visited) && children}
      </Suspense>
    </div>
  )
}

export function DiscussionDialog({ tab, hash, animations, onTabChange }: {
  animations: boolean
  tab: DiscussionTab
  hash: string
  onTabChange: (next: DiscussionTab) => void
}) {
  const chat = tab === 'chat'
  return (
    <section className="app-sheet sg-comments" aria-label={m.comments()}>
      <header className="sg-dialog-heading">
        <h1 className="sr-only">{m.comments()}</h1>
        <Tabs value={tab} className="discussion-tabs" indicatorClassName="discussion-indicator"
          onValueChange={next => {
            if ((next === 'chat' || next === 'comments') && next !== tab) { onTabChange(next) }
          }}
          tabs={tabs.map(({ value, label, Icon }) => ({
            value,
            render: <button type="button" id={`discussion-tab-${value}`} aria-controls={`discussion-${value}`} />,
            label: <span className="inline-flex items-center gap-1.5"><Icon size={16} aria-hidden />{label()}</span>,
          }))} />
      </header>
      <MotionPanel className="custom-scrollbar min-h-0 flex-1" step={chat ? 0 : 1} enabled={animations} horizontal>
        <Pane tab="chat" active={chat}><ChatPanel active={chat} /></Pane>
        <Pane tab="comments" active={!chat}><CommentsPanel hash={hash} /></Pane>
      </MotionPanel>
    </section>
  )
}
