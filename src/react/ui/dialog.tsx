import { Button } from '@cloudflare/kumo/components/button'
import { Dialog as KumoDialog } from '@cloudflare/kumo/components/dialog'
import { m } from '@/paraglide/messages.js'
import { ChartBarIcon, KeyboardIcon, XIcon } from '@phosphor-icons/react'
import { animate } from 'motion/mini'
import { usePresence, usePresenceData } from 'motion/react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import './dialog.css'

const panels = {
  stats: { icon: ChartBarIcon, size: 'stats-dialog' },
  keyboard: { icon: KeyboardIcon, size: 'keyboard-dialog' },
  image: { icon: null, size: 'image-dialog cursor-zoom-out items-center justify-center' },
}

// Kumo 的弹窗会挂到 portal，且不透传 ref。由标题定位本层弹窗，避免选中嵌套的图片查看器。
function useDialogMotion(animations: boolean) {
  const [present, remove] = usePresence()
  const enabled: boolean = usePresenceData() ?? animations
  const [popup, setPopup] = useState<HTMLElement | null>(null)
  const heading = useCallback((node: HTMLElement | null) => {
    setPopup(node?.closest<HTMLElement>('.sg-dialog') ?? null)
  }, [])

  // 无动效时也要等父级 AnimatePresence 完成本轮布局，才能通知它卸载。
  useEffect(() => {
    if (!present && (!enabled || !popup)) { remove() }
  }, [enabled, popup, present, remove])

  useLayoutEffect(() => {
    if (!enabled || !popup) { return }
    const options = { duration: 0.2, ease: present ? 'easeOut' as const : 'easeIn' as const }
    const playback = animate(popup, {
      opacity: present ? [0, 1] : 0,
      transform: present ? ['scale(0.95)', 'scale(1)'] : 'scale(0.95)',
    }, options)
    const overlay = popup.parentElement?.querySelector<HTMLElement>(':scope > [role="presentation"]')
    const backdrop = overlay && animate(overlay, { opacity: present ? [0, 0.8] : 0 }, options)
    let active = true
    if (!present) { void playback.then(() => { if (active) { remove() } }) }
    return () => {
      active = false
      playback.stop()
      backdrop?.stop()
      if (present) {
        popup.style.removeProperty('transform')
        popup.style.opacity = '1'
        overlay?.style.removeProperty('opacity')
      }
    }
  }, [enabled, popup, present, remove])
  return { heading, present }
}

export function Dialog({ panel, title, children, animations, onClose, getFallbackFocus }: {
  panel: keyof typeof panels
  title: string
  children: ReactNode
  animations: boolean
  onClose: () => void
  getFallbackFocus?: () => HTMLElement | null
}) {
  const { heading, present } = useDialogMotion(animations)
  const [restoreFocus] = useState(() => {
    const previousFocus = document.activeElement
    return () => {
      // 面板切换或选择一条历史后，不夺走新面板或搜索框已经获得的焦点。
      const focused = document.activeElement
      if (focused && focused !== document.body && focused !== previousFocus && focused.matches('input[type=search], .sg-dialog, .sg-dialog *')) { return }
      const target = previousFocus instanceof HTMLElement && previousFocus.isConnected && previousFocus !== document.body
        ? previousFocus
        : getFallbackFocus?.()
      target?.focus({ preventScroll: true })
    }
  })
  const restoreFrame = useRef(0)
  const { icon: Icon, size } = panels[panel]
  const lightbox = panel === 'image'

  useLayoutEffect(() => {
    window.cancelAnimationFrame(restoreFrame.current)
    return () => { restoreFrame.current = window.requestAnimationFrame(restoreFocus) }
  }, [restoreFocus])

  return (
    <KumoDialog.Root open onOpenChange={(open) => { if (!open && present) { onClose() } }}>
      <KumoDialog style={{ transition: 'none', scale: 1, opacity: 1 }} className={`sg-dialog ${present ? '' : 'sg-exiting'} sg-${panel} ${size} ${animations ? '' : 'no-motion'}`}>
        <header ref={heading} className={lightbox ? 'absolute top-4 right-4 z-10' : 'sg-dialog-heading flex shrink-0 items-center justify-between gap-2 px-4 py-3 sm:px-6 sm:py-4'}>
          <div className={lightbox ? 'sr-only' : 'flex min-w-0 flex-1 items-center gap-2'}>
            {Icon && <span className="section-icon size-8 shrink-0"><Icon size={16} /></span>}
            <div>
              <KumoDialog.Title className="sg-dialog-title">{title}</KumoDialog.Title>
              {panel === 'keyboard' && <p className="text-xs text-muted-foreground">{m.keyboard_dismiss_hint()}</p>}
            </div>
          </div>
          <Button variant="ghost" shape="square" size="sm" aria-label={m.close()} className={lightbox ? 'sg-lightbox-close' : ''} onClick={onClose}><XIcon /></Button>
        </header>
        {lightbox ? children : <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>}
      </KumoDialog>
    </KumoDialog.Root>
  )
}
