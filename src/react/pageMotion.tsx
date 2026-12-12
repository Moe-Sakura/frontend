import { animate } from 'motion/mini'
import * as motion from 'motion/react-m'
import { useState } from 'react'
import type { PointerEvent } from 'react'

export function enter(animations: boolean, y = 20, delay = 0, duration = 0.6) {
  return {
    initial: animations ? { opacity: 0, y } : false as const,
    animate: { opacity: 1, y: 0 },
    transition: { duration: animations ? duration : 0, delay: animations ? delay : 0, ease: 'easeOut' as const },
  }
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

export function Wallpaper({ url, animations }: { url: string; animations: boolean }) {
  const [[from, to]] = useState(() => paths[Math.floor(Math.random() * paths.length)] ?? paths[0])
  return <motion.div className="ken-burns absolute inset-0 bg-cover bg-center bg-no-repeat"
    style={{ backgroundImage: `url("${url}")` }}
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
  const target = event.target.closest<HTMLElement>('.toolbar-button, .fab-button, .nav-item, .search-submit, .sg-history li button')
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
