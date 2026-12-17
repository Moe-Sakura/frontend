import { Badge } from '@cloudflare/kumo/components/badge'
import { Button } from '@cloudflare/kumo/components/button'
import { Input } from '@cloudflare/kumo/components/input'
import { japaneseTextLang } from '@/utils/textLang'
import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { ClockIcon, GameControllerIcon, HashIcon, TrashIcon, WrenchIcon, XIcon } from '@phosphor-icons/react'
import { useEffect, useState } from 'react'
import { clearSearchHistory, loadSearchHistory, saveAllSearchHistory } from '@/utils/persistence'
import type { SearchHistory } from '@/utils/persistence'
import { ConfirmHistoryClear } from './ui/confirmHistory'

export function HistoryPanel({ onSelect, version }: { version: number; onSelect: (item: SearchHistory) => void }) {
  const [history, setHistory] = useState(loadSearchHistory)
  useEffect(() => { if (version) { setHistory(loadSearchHistory()) } }, [version])
  const [filter, setFilter] = useState('')
  const displayed = history.filter((item) => item.query.toLowerCase().includes(filter.trim().toLowerCase()))

  function remove(item: SearchHistory) {
    const next = history.filter((record) => record.query !== item.query || record.mode !== item.mode)
    saveAllSearchHistory(next)
    setHistory(next)
  }

  return (
    <div className="space-y-2 p-2">
      {history.length > 0 && <div className="flex items-center gap-2 px-1">
        <Input type="search" aria-label={m.filter_history()} placeholder={m.history_placeholder()} className="min-w-0 flex-1"
          value={filter} onChange={(event) => { setFilter(event.currentTarget.value) }} />
        <ConfirmHistoryClear trigger={<Button variant="ghost" size="sm"><TrashIcon />{m.clear()}</Button>}
          onConfirm={() => { clearSearchHistory(); setHistory([]) }} />
      </div>}
      {displayed.length === 0 && <div className="grid justify-items-center py-8 text-center">
        <span className="mb-3 grid size-12 place-items-center rounded-lg bg-kumo-tint text-kumo-subtle"><ClockIcon size={24} /></span>
        <p className="text-sm text-muted-foreground">{m.empty_history()}</p>
        {history.length === 0 && <p className="mt-1 text-xs text-muted-foreground">{m.history_auto_saved()}</p>}
      </div>}
      <ul className="space-y-1">
        {displayed.map((item) => (
          <li className="flex items-center gap-1 rounded-xl p-1 hover:bg-kumo-tint" key={JSON.stringify([item.query, item.mode])}>
            <Button type="button" variant="ghost" className="min-w-0 flex-1 justify-start" onClick={() => { onSelect(item) }}>
              <span title={item.mode === 'game' ? m.game_mode() : m.patch_mode()} aria-hidden="true">
                <Badge variant={item.mode === 'game' ? 'blue' : 'orange'}>
                {item.mode === 'game' ? <GameControllerIcon className="size-3" /> : <WrenchIcon className="size-3" />}
              </Badge></span>
              <span className="min-w-0 flex-1 truncate text-left" lang={japaneseTextLang(item.query)}>{item.query}</span>
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <HashIcon className="size-3" /><span aria-hidden="true">{item.resultCount}</span><span className="sr-only">{m.history_count({ count: item.resultCount })}</span>
              </span>
            </Button>
            <time className="flex items-center gap-1 text-[11px] text-muted-foreground" dateTime={new Date(item.timestamp).toISOString()}>
              <ClockIcon size={13} />{new Date(item.timestamp).toLocaleDateString(getLocale())}
            </time>
            <Button type="button" variant="ghost" shape="square" size="sm" aria-label={m.history_remove({ query: item.query })} onClick={() => { remove(item) }}>
              <XIcon />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  )
}
