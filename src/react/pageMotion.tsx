import { animate } from 'motion/mini'
import * as motion from 'motion/react-m'
import { type PointerEvent, type ReactNode, useCallback, useLayoutEffect, useRef, useState } from 'react'

export function enter(animations: boolean, y = 20, delay = 0, duration = 0.6) {
  return {
    initial: animations ? { opacity: 0, y } : false as const,
    animate: { opacity: 1, y: 0 },
    transition: { duration: animations ? duration : 0, delay: animations ? delay : 0, ease: 'easeOut' as const },
  }
}

// 只在切页时移动新内容。复用同一容器，聊天和留言切换时不重建连接或编辑器。
export function MotionPanel({ step, enabled, horizontal, className, children }: {
  step: number
  enabled: boolean
  horizontal: boolean
  className: string
  children: ReactNode
}) {
  const panel = useRef<HTMLDivElement>(null)
  const previous = useRef(step)
  useLayoutEffect(() => {
    const direction = Math.sign(step - previous.current)
    previous.current = step
    const node = panel.current
    if (!node || !enabled || !direction) { return }
    const offset = direction * (horizontal ? 30 : 22)
    const animation = animate(node, {
      opacity: [0, 1],
      transform: [`translate${horizontal ? 'X' : 'Y'}(${offset}px)`, 'none'],
    }, { duration: 0.32, ease: [0.22, 0.75, 0.24, 1] })
    return () => {
      animation.stop()
      node.style.removeProperty('transform')
      node.style.removeProperty('opacity')
    }
  }, [step, enabled, horizontal])

  return <div className={className} ref={panel}>{children}</div>
}

// 高亮层跟随选中项，链接本身的点击范围和键盘焦点保持固定。
export function useNavigationMotion(index: number, enabled: boolean) {
  const nav = useRef<HTMLElement>(null)
  const previous = useRef(index)
  useLayoutEffect(() => {
    const links = nav.current?.querySelectorAll<HTMLElement>('.app-link')
    const from = links?.[previous.current]
    const to = links?.[index]
    previous.current = index
    const pill = to?.querySelector<HTMLElement>('.nav-selection')
    if (!from || !to || from === to || !pill || !enabled) { return }
    const x = from.offsetLeft - to.offsetLeft
    const y = from.offsetTop - to.offsetTop
    const animation = animate(pill, {
      transform: [`translate(${x}px, ${y}px)`, 'none'],
    }, { duration: 0.3, ease: [0.22, 0.75, 0.24, 1] })
    return () => { animation.stop(); pill.style.removeProperty('transform') }
  }, [index, enabled])
  return nav
}

// 每张壁纸只选一次方向，搜索、输入和切换面板时不重播。
const paths = [
  ['scale(1)', 'scale(1.15)'],
  ['scale(1.15)', 'scale(1)'],
  ['scale(1.1) translateX(3%)', 'scale(1.1) translateX(-3%)'],
  ['scale(1.1) translateX(-3%)', 'scale(1.1) translateX(3%)'],
  ['scale(1.1) translateY(3%)', 'scale(1.1) translateY(-3%)'],
  ['scale(1.1) translateY(-3%)', 'scale(1.1) translateY(3%)'],
] as const

export function Wallpaper({ image, animations }: { image: HTMLImageElement; animations: boolean }) {
  const [[from, to]] = useState(() => paths[Math.floor(Math.random() * paths.length)] ?? paths[0])
  const mount = useCallback((node: HTMLDivElement | null) => {
    if (node) { node.replaceChildren(image) }
  }, [image])
  return <motion.div ref={mount} className="ken-burns absolute inset-0"
    initial={animations ? { opacity: 0, transform: from } : false}
    animate={{ opacity: 1, transform: animations ? to : 'none' }}
    exit={{ opacity: 0, transition: { duration: animations ? 1.5 : 0 } }}
    transition={animations ? {
      opacity: { duration: 1.5, ease: 'easeInOut' },
      transform: { duration: 12, ease: 'easeOut' },
    } : { duration: 0 }} />
}

// 在按钮内部单独裁剪波纹，保留 Kumo 的焦点环和点击区域。
export function ripple(event: PointerEvent<HTMLElement>) {
  if (!event.isPrimary || event.button !== 0 || !(event.target instanceof Element)) { return }
  const target = event.target.closest<HTMLElement>('.fab-button, .nav-item, .search-submit, .history-page li button, .app-link')
  if (!target || target.matches(':disabled, [aria-disabled=true]')) { return }
  const rect = target.getBoundingClientRect()
  const layer = document.createElement('span')
  layer.className = 'sg-ripple'
  layer.setAttribute('aria-hidden', 'true')
  const disc = document.createElement('span')
  const radius = Math.hypot(rect.width, rect.height)
  disc.style.cssText = `width:${radius * 2}px;height:${radius * 2}px;left:${event.clientX - rect.left - radius}px;top:${event.clientY - rect.top - radius}px`
  layer.append(disc)
  target.append(layer)
  const wave = animate(disc, { transform: ['scale(0)', 'scale(1)'], opacity: [0.24, 0] }, { duration: 0.48, ease: 'easeOut' })
  void wave.then(() => layer.remove())
}
