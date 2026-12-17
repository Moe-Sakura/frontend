import { Badge } from '@cloudflare/kumo/components/badge'
import { Loader } from '@cloudflare/kumo/components/loader'
import { Button } from '@cloudflare/kumo/components/button'
import { m } from '@/paraglide/messages.js'
import { japaneseTextLang } from '@/utils/textLang'
import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react'
import { useEffect, useRef, useState } from 'react'
import type { TouchEvent } from 'react'
import { Dialog } from './ui/dialog'
import { VndbImage } from './VndbImage'

const arrowClass = 'absolute top-1/2 z-10 -translate-y-1/2 hidden rounded-full bg-white/10 text-white hover:bg-white/25 hover:text-white md:flex'

export function VndbGallery({ images, index, onIndexChange, animations, onClose }: {
  images: { url: string; caption: string }[]
  index: number
  onIndexChange: (index: number) => void
  animations: boolean
  onClose: () => void
}) {
  const [loaded, setLoaded] = useState('')
  const touchStart = useRef<number | null>(null)
  const suppressClick = useRef(false)
  useEffect(() => {
    if (images.length < 2) { return }
    function handleKey(event: KeyboardEvent) {
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') { return }
      event.preventDefault()
      const step = event.key === 'ArrowLeft' ? -1 : 1
      onIndexChange((index + step + images.length) % images.length)
    }
    // 弹窗会拦截方向键冒泡，在捕获阶段处理画廊翻页。
    window.addEventListener('keydown', handleKey, true)
    return () => { window.removeEventListener('keydown', handleKey, true) }
  }, [images.length, index, onIndexChange])

  const item = images[index]
  if (!item) { return null }
  return <Dialog panel="image" title={m.image_preview()} animations={animations} onClose={onClose}>
    <div className="relative grid size-full place-items-center text-white">
      {images.length > 1 && <div role="status" className="absolute top-4 left-4 z-10"><Badge variant="secondary">{index + 1} / {images.length}</Badge></div>}
      <Button variant="ghost" aria-label={m.work_dismiss_image()} className="sg-gallery-target touch-pan-y" onTouchStart={(event: TouchEvent<HTMLButtonElement>) => {
        suppressClick.current = false
        touchStart.current = event.touches[0]?.clientX ?? null
      }} onTouchEnd={(event: TouchEvent<HTMLButtonElement>) => {
        const start = touchStart.current
        touchStart.current = null
        const end = event.changedTouches[0]?.clientX
        if (start === null || end === undefined || Math.abs(start - end) < 45 || images.length < 2) { return }
        suppressClick.current = true
        onIndexChange((index + (end < start ? 1 : -1) + images.length) % images.length)
      }} onClick={() => {
        if (suppressClick.current) { suppressClick.current = false; return }
        onClose()
      }}>
        {loaded !== item.url && <Loader className="absolute" aria-label={m.loading()} />}
        <VndbImage key={item.url} loading="eager" src={item.url} alt={item.caption} onSettled={() => setLoaded(item.url)} className="max-h-[90dvh] max-w-[95vw] rounded-lg object-contain shadow-2xl" />
      </Button>
      <p lang={japaneseTextLang(item.caption)} className="pointer-events-none absolute bottom-4 max-w-[80%] rounded-lg bg-black/60 px-4 py-2 text-center text-sm">{item.caption}</p>
      {images.length > 1 && <>
        <Button type="button" variant="ghost" shape="square" size="lg" aria-label={m.work_previous_image()} className={`${arrowClass} left-2`} onClick={() => { onIndexChange((index + images.length - 1) % images.length) }}><CaretLeftIcon className="size-7" /></Button>
        <Button type="button" variant="ghost" shape="square" size="lg" aria-label={m.work_next_image()} className={`${arrowClass} right-2`} onClick={() => { onIndexChange((index + 1) % images.length) }}><CaretRightIcon className="size-7" /></Button>
      </>}
    </div>
  </Dialog>
}
