import { SHORTCUT_GROUPS } from '@/config/shortcuts'

export function ShortcutList({ compact = false }: { compact?: boolean }) {
  return (
    <div className={compact ? 'max-h-[60dvh] space-y-4 px-5 py-4' : 'grid gap-x-8 gap-y-5 md:grid-cols-2'}>
      {SHORTCUT_GROUPS.map(({ id, label, icon: GroupIcon, items }) => (
        <section key={id} className={!compact && id === 'navigation' ? 'md:row-span-2' : undefined}>
          <h3 className="mb-2 flex items-center gap-1.5 text-xs font-semibold tracking-wider text-muted-foreground uppercase">
            <GroupIcon size={12} />{label()}
          </h3>
          <dl className={compact ? 'space-y-2' : 'divide-y divide-border'}>
            {items.map(({ key, label: action, icon: Icon, iconClass }) => (
              <div key={key} className="flex items-center justify-between gap-3 py-2 text-sm">
                <dt className="flex items-center gap-2"><Icon size={14} className={iconClass} />{action()}</dt>
                <dd><kbd className="inline-flex min-w-7 justify-center">{key}</kbd></dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  )
}
