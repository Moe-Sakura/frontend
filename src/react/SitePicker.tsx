import { Button } from '@cloudflare/kumo/components/button'
import { InputGroup } from '@cloudflare/kumo/components/input-group'
import { Popover } from '@cloudflare/kumo/components/popover'
import { FunnelIcon } from '@phosphor-icons/react'
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { m } from '@/paraglide/messages.js'
import type { SearchMode } from './searchSession'
import { fetchSites, readSites, resolveSiteFilter, saveSites } from './siteSelection'

export function useSiteFilter(mode: SearchMode, api: string) {
  const [saved, setSaved] = useState(() => ({ game: readSites('game'), patch: readSites('patch') }))
  const [openMode, setOpenMode] = useState<SearchMode | null>(null)
  const [pending, setPending] = useState<string[]>()
  const open = openMode === mode
  const catalog = useQuery({
    queryKey: ['search-sites', mode, api],
    queryFn: ({ signal }) => fetchSites(mode, api, signal),
  })

  function setOpen(value: boolean) {
    setPending(undefined)
    setOpenMode(value ? mode : null)
  }

  function apply(sites?: string[]) {
    setSaved(previous => ({ ...previous, [mode]: sites }))
    saveSites(mode, sites)
    setOpen(false)
  }

  // 旧节点可能忽略筛选字段，已保存的范围必须先通过当前节点的清单校验。
  const scope = resolveSiteFilter(saved[mode], catalog.data)
  return { open, setOpen, catalog, ...scope, pending, setPending, apply }
}

export function SitePicker({ filter, animations }: { filter: ReturnType<typeof useSiteFilter>; animations: boolean }) {
  const { open, setOpen, catalog, selected, ready, pending, setPending, apply } = filter
  const sites = catalog.data
  // 清单不可用且存在历史筛选时，提交搜索仍可打开重试面板。
  if (!filter.showPicker && !(open && !sites)) { return null }
  const selection = pending ?? selected
  const checked = sites?.filter(site => !selection || selection.includes(site)) ?? []
  const title = selected ? `${m.site_filter()} · ${selected.length}` : m.site_filter()

  return <Popover open={open} onOpenChange={setOpen}>
    <Popover.Trigger asChild>
      <InputGroup.Button type="button" shape="square" variant="ghost" title={title} aria-label={title}
        className="site-trigger" data-filtered={!!selected}>
        <FunnelIcon size={18} weight={selected ? 'fill' : 'regular'} aria-hidden="true" />
        {selected && <span className="site-badge" aria-hidden="true">{selected.length}</span>}
      </InputGroup.Button>
    </Popover.Trigger>
    <Popover.Content side="bottom" align="end" sideOffset={14} aria-label={m.site_filter()}
      className={`site-picker z-floating flex flex-col rounded-2xl ${animations ? '' : 'no-motion'}`}>
      <div className="nav-header flex shrink-0 items-center gap-2 px-4 py-3">
        <FunnelIcon size={16} aria-hidden="true" />
        <h2 className="mr-auto text-sm font-bold">{m.site_filter()}</h2>
        {sites && <span className="text-xs tabular-nums">{checked.length} / {sites.length}</span>}
      </div>
      {sites ? <>
        <div className="flex shrink-0 items-center gap-1 px-2 pt-2">
          <Button type="button" size="sm" variant="ghost" onClick={() => setPending(sites)}>{m.site_select_all()}</Button>
          <Button type="button" size="sm" variant="ghost" onClick={() => setPending([])}>{m.clear()}</Button>
          {!checked.length && <span className="ml-auto pr-2 text-xs" role="status">{m.site_required()}</span>}
        </div>
        {!ready && !pending && <p role="status" className="px-4 pt-1 text-xs">{m.site_unavailable()}</p>}
        <div className="site-grid custom-scrollbar">
          {sites.map(site => <label key={site}>
            <input type="checkbox" checked={checked.includes(site)} onChange={event => {
              setPending(event.currentTarget.checked ? [...checked, site] : checked.filter(name => name !== site))
            }} />
            <span>{site}</span>
          </label>)}
        </div>
        <div className="flex shrink-0 justify-end gap-2 border-t border-kumo-line p-3">
          <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>{m.cancel()}</Button>
          <Button type="button" size="sm" variant="primary" disabled={!checked.length}
            onClick={() => apply(checked.length === sites.length ? undefined : checked)}>{m.site_apply()}</Button>
        </div>
      </> : catalog.isFetching ? <p role="status" className="p-4 text-sm">{m.loading()}</p> :
        <div className="space-y-3 p-4 text-sm">
          <p role="alert">{m.site_load_failed()}</p>
          <div className="flex flex-wrap justify-end gap-2">
            {selected && <Button type="button" size="sm" variant="ghost" onClick={() => apply()}>{m.site_reset()}</Button>}
            <Button type="button" size="sm" variant="secondary" onClick={() => void catalog.refetch()}>{m.site_retry()}</Button>
          </div>
        </div>}
    </Popover.Content>
  </Popover>
}
