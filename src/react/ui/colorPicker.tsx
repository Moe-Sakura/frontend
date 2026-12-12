import { Button } from '@cloudflare/kumo/components/button'
import { Input } from '@cloudflare/kumo/components/input'
import { Popover } from '@cloudflare/kumo/components/popover'
import { Slider } from '@cloudflare/kumo/components/slider'
import { m } from '@/paraglide/messages.js'
import { isCustomColor } from '@/config/themePresets'
import { useState } from 'react'
import type { CSSProperties } from 'react'

function toHsv(hex: string) {
  const channel = (start: number) => Number.parseInt(hex.slice(start, start + 2), 16) / 255
  const r = channel(1)
  const g = channel(3)
  const b = channel(5)
  const v = Math.max(r, g, b)
  const chroma = v - Math.min(r, g, b)
  const sector = chroma === 0 ? 0 : v === r ? (g - b) / chroma : v === g ? (b - r) / chroma + 2 : (r - g) / chroma + 4
  return { h: (sector * 60 + 360) % 360, s: v ? chroma / v : 0, v }
}

function toHex({ h, s, v }: { h: number; s: number; v: number }) {
  const channels = [5, 3, 1].map((offset) => {
    const sector = (offset + h / 60) % 6
    const channel = v - v * s * Math.max(0, Math.min(sector, 4 - sector, 1))
    return Math.round(channel * 255).toString(16).padStart(2, '0')
  })
  return `#${channels.join('')}`
}

export function CustomColorPicker({ value, selected, onChange }: { value: string; selected: boolean; onChange: (value: string) => void }) {
  const [draft, setDraft] = useState(value)
  const [color, setColor] = useState(() => toHsv(value))

  function update(next: typeof color) {
    setColor(next)
    const hex = toHex(next)
    setDraft(hex)
    onChange(hex)
  }

  return <Popover onOpenChange={(open) => {
    if (open) {
      setDraft(value)
      setColor(toHsv(value))
    }
  }}>
    <Popover.Trigger asChild>
      <Button type="button" shape="circle" className="sg-swatch sg-custom-color" aria-label={m.custom_theme_color()}
        aria-pressed={selected} style={selected ? { '--sg-selected-color': value } as CSSProperties : undefined} />
    </Popover.Trigger>
    <Popover.Content align="end" className="w-64 max-w-[calc(100vw-2rem)] space-y-4 p-4">
      <div className="flex items-end gap-3">
        <span className="size-9 shrink-0 rounded-md ring ring-kumo-line" style={{ background: toHex(color) }} />
        <Input label="HEX" value={draft} maxLength={7} onChange={(event) => {
          const text = event.currentTarget.value
          setDraft(text)
          if (isCustomColor(text)) {
            setColor(toHsv(text.trim()))
            onChange(text.trim().toLowerCase())
          }
        }} />
      </div>
      <Slider label={m.color_hue()} min={0} max={360} value={Math.round(color.h)} onValueChange={(h) => update({ ...color, h })} />
      <Slider label={m.color_saturation()} min={0} max={100} value={Math.round(color.s * 100)} onValueChange={(s) => update({ ...color, s: s / 100 })} />
      <Slider label={m.color_brightness()} min={0} max={100} value={Math.round(color.v * 100)} onValueChange={(v) => update({ ...color, v: v / 100 })} />
    </Popover.Content>
  </Popover>
}
