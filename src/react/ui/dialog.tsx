import { Button } from '@cloudflare/kumo/components/button'
import { Dialog as KumoDialog } from '@cloudflare/kumo/components/dialog'
import { m } from '@/paraglide/messages.js'
import { BookOpen, ChevronLeft, History, Keyboard, MessageCircle, Settings, ShoppingCart, X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import './dialog.css'

const panels = {
  settings: { icon: Settings, size: 'md:h-[700px] md:w-[800px]' },
  vndb: { icon: BookOpen, size: 'md:h-[800px] md:w-[900px]' },
  comments: { icon: MessageCircle, size: 'md:h-[760px] md:w-[900px]' },
  purchase: { icon: ShoppingCart, size: 'purchase-dialog' },
  history: { icon: History, size: 'history-dialog' },
  keyboard: { icon: Keyboard, size: 'keyboard-dialog' },
  image: { icon: null, size: 'image-dialog cursor-zoom-out items-center justify-center' },
}

export function Dialog({ panel, title, children, actions, animations, onClose, getFallbackFocus }: {
  panel: keyof typeof panels
  title: string
  children: ReactNode
  actions?: ReactNode
  animations: boolean
  onClose: () => void
  getFallbackFocus?: () => HTMLElement | null
}) {
  const [restoreFocus] = useState(() => {
    const previousFocus = document.activeElement
    return () => {
      const target = previousFocus instanceof HTMLElement && previousFocus.isConnected && previousFocus !== document.body
        ? previousFocus
        : getFallbackFocus?.()
      target?.focus({ preventScroll: true })
    }
  })
  const restoreFrame = useRef(0)
  const { icon: Icon, size } = panels[panel]
  const page = panel === 'settings' || panel === 'vndb' || panel === 'comments'
  const comments = panel === 'comments'
  const lightbox = panel === 'image'

  useLayoutEffect(() => {
    window.cancelAnimationFrame(restoreFrame.current)
    return () => { restoreFrame.current = window.requestAnimationFrame(restoreFocus) }
  }, [restoreFocus])

  // Artalk 将登录框挂在 body，需允许它在评论面板外获取焦点。
  useEffect(() => {
    if (!comments) { return }
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function outside(event: PointerEvent) {
      if (event.target instanceof Element && !event.target.closest('.sg-comments, .atk-layer-wrap')) { onClose() }
    }
    document.addEventListener('pointerdown', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.body.style.overflow = previous
    }
  }, [comments, onClose])

  return (
    <KumoDialog.Root open modal={!comments && panel !== 'history'} disablePointerDismissal={comments} onOpenChange={(open, details) => {
      if (open) { return }
      if (comments && details.event.target instanceof Element && details.event.target.closest('.atk-layer-wrap')) {
        details.cancel()
        return
      }
      onClose()
    }}>
      <KumoDialog className={`sg-dialog sg-${panel} ${size} ${page ? 'page-dialog' : ''} ${animations ? '' : 'no-motion'}`}>
        <header className={lightbox ? 'absolute top-4 right-4 z-10' : 'sg-dialog-heading flex shrink-0 items-center justify-between gap-2 px-4 py-3 sm:px-6 sm:py-4'}>
          {page && <Button variant="ghost" className="sg-mobile-back" onClick={onClose}><ChevronLeft className="size-5" />{m.back()}</Button>}
          <div className={lightbox ? 'sr-only' : `flex min-w-0 flex-1 items-center gap-2 ${panel === 'vndb' ? 'justify-center md:justify-start' : ''}`}>
            {Icon && <span className="section-icon size-8 shrink-0"><Icon size={16} /></span>}
            <div>
              <KumoDialog.Title className={panel === 'history' ? 'sg-dialog-title text-sm' : 'sg-dialog-title'}>{title}</KumoDialog.Title>
              {panel === 'keyboard' && <p className="text-xs text-muted-foreground">{m.keyboard_dismiss_hint()}</p>}
            </div>
          </div>
          {actions}
          {page && !actions && <span className="w-8 md:hidden" />}
          <Button variant="ghost" shape="square" size="sm" aria-label={m.close()} className={lightbox ? 'sg-lightbox-close' : page ? 'sg-desktop-close' : ''} onClick={onClose}><X /></Button>
        </header>
        {lightbox ? children : <div className="custom-scrollbar min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>}
      </KumoDialog>
    </KumoDialog.Root>
  )
}
