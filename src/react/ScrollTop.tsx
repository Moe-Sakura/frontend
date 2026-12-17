import { Toolbar } from '@cloudflare/kumo/components/toolbar'
import { m } from '@/paraglide/messages.js'
import { playSwipe } from '@/composables/useSound'
import { ArrowUpIcon } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'

export function ScrollTop({ animations }: { animations: boolean }) {
  const [percent, setPercent] = useState<number | null>(null)
  useEffect(() => {
    function update() {
      const max = document.documentElement.scrollHeight - window.innerHeight
      setPercent(window.scrollY > 200 && max > 0 ? Math.min(100, Math.round(100 * window.scrollY / max)) : null)
    }
    const observer = new ResizeObserver(update)
    observer.observe(document.body)
    window.addEventListener('scroll', update, { passive: true })
    window.addEventListener('resize', update)
    update()
    return () => {
      observer.disconnect()
      window.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
    }
  }, [])
  if (percent === null) { return null }
  return <Toolbar.Button type="button" shape="square" className="fab-button back-top" aria-label={m.back_top()} onClick={() => {
    playSwipe()
    window.scrollTo({ top: 0, behavior: animations ? 'smooth' : 'auto' })
  }}>
    <ArrowUpIcon size={16} /><span className="text-[10px] leading-none tabular-nums">{percent}%</span>
  </Toolbar.Button>
}
