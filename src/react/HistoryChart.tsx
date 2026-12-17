import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { getLocale } from '@/paraglide/runtime.js'

export default function HistoryChart({ points, label, week }: {
  points: { time: number; value: number | null }[]
  label: string
  week: boolean
}) {
  const date = new Intl.DateTimeFormat(getLocale(), { month: 'numeric', day: 'numeric' })
  const time = new Intl.DateTimeFormat(getLocale(), { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
  const tick = (at: number) => week ? date.format(at) : time.format(at)
  return <ResponsiveContainer width="100%" height="100%" minWidth={0}>
    <BarChart data={points} accessibilityLayer title={label} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
      <CartesianGrid vertical={false} stroke="var(--sg-line)" strokeDasharray="3 4" />
      <XAxis dataKey="time" tickFormatter={tick} tickLine={false} axisLine={false} fontSize={11}
        stroke="var(--sg-subtle)" minTickGap={14} interval="preserveStartEnd" />
      <YAxis allowDecimals={false} width={36} tickCount={4} axisLine={false} tickLine={false} fontSize={11}
        tickFormatter={n => new Intl.NumberFormat(getLocale(), { notation: 'compact' }).format(n)}
        stroke="var(--sg-subtle)" domain={[0, (max: number) => Math.max(1, max)]} />
      <Tooltip cursor={{ fill: 'var(--sg-line)' }} isAnimationActive={false}
        contentStyle={{ borderRadius: 10, background: 'var(--sg-button-bg)', border: '1px solid var(--sg-line)', fontSize: 12 }}
        labelFormatter={n => week ? date.format(Number(n)) : `${date.format(Number(n))} · ${time.format(Number(n))}`} />
      <Bar dataKey="value" name={label} fill="var(--plot-color)" radius={[5, 5, 0, 0]}
        maxBarSize={36} isAnimationActive={false} />
    </BarChart>
  </ResponsiveContainer>
}
