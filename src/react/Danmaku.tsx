import { m } from '@/paraglide/messages.js'
import { getLocale } from '@/paraglide/runtime.js'
import { Button } from '@cloudflare/kumo/components/button'
import { MagnifyingGlassIcon, PlayIcon } from '@phosphor-icons/react'
import { type CSSProperties, type Ref, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { SearchBubble } from '../../workers/presence/danmaku'
import { connectDanmaku, muteKey, preview, privateKey, readFlag, saveFlag } from './danmakuStream'
import './danmaku.css'

const cityNames = new Map(Object.entries({
  Beijing: '北京', Shanghai: '上海', Guangzhou: '广州', Shenzhen: '深圳', Chongqing: '重庆', Tianjin: '天津',
  Chengdu: '成都', Hangzhou: '杭州', Wuhan: '武汉', Nanjing: '南京', Suzhou: '苏州', Dongguan: '东莞',
  Foshan: '佛山', Qingdao: '青岛', Jinan: '济南', Changsha: '长沙', Zhengzhou: '郑州', Kunming: '昆明',
  Harbin: '哈尔滨', Shenyang: '沈阳', Dalian: '大连', Changchun: '长春', Fuzhou: '福州', Xiamen: '厦门',
  Ningbo: '宁波', Hefei: '合肥', Nanchang: '南昌', Wuxi: '无锡', Wenzhou: '温州', "Xi'an": '西安',
  Shijiazhuang: '石家庄', Nanning: '南宁', Taiyuan: '太原', Guiyang: '贵阳', Zhuhai: '珠海', Taipei: '台北',
}))

function describe(item: SearchBubble) {
  let city = item.city || (preview ? m.sea_local() : m.sea_unknown_city())
  if (item.city && getLocale() === 'zh') {
    city = cityNames.get(city) ?? city
    if (!city.endsWith('市') && !['Hong Kong', 'Macau', 'Macao', '香港', '澳门'].includes(city)) { city += '市' }
  }
  return m.sea_search({ city, device: item.device || m.sea_unknown(), browser: item.browser || m.sea_unknown() })
}

type Bubble = SearchBubble & { id: number; demo: boolean }
export type DanmakuHandle = { publish: (query: string) => void }

export function useDanmakuPreferences() {
  const [hidden, setHidden] = useState(() => readFlag(muteKey))
  const [privateSearch, setPrivate] = useState(() => readFlag(privateKey))
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === muteKey || event.key === null) { setHidden(readFlag(muteKey)) }
      if (event.key === privateKey || event.key === null) { setPrivate(readFlag(privateKey)) }
    }
    window.addEventListener('storage', sync)
    return () => window.removeEventListener('storage', sync)
  }, [])

  return {
    hidden, privateSearch,
    setVisible(visible: boolean) { saveFlag(muteKey, !visible); setHidden(!visible) },
    setPrivateSearch(enabled: boolean) { saveFlag(privateKey, enabled); setPrivate(enabled) },
  }
}

export function Danmaku({ ref, animations }: { ref: Ref<DanmakuHandle>; animations: boolean }) {
  const { hidden, privateSearch } = useDanmakuPreferences()
  const [skipped, setSkipped] = useState(false)
  const [items, setItems] = useState<Bubble[]>([])
  const sequence = useRef(0)
  const connection = useRef<ReturnType<typeof connectDanmaku> | null>(null)
  const sky = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (hidden) { setItems([]) }
  }, [hidden])

  const enabled = !hidden || !privateSearch
  useEffect(() => {
    if (!enabled) { return }
    const stream = connectDanmaku(item => {
      if (readFlag(muteKey)) { return }
      const next = { ...item, demo: false, id: ++sequence.current }
      setItems(current => [...current, next].slice(-12))
    }, () => setSkipped(true))
    connection.current = stream
    return () => { stream.leave(); connection.current = null }
  }, [enabled])

  useEffect(() => {
    if (!skipped) { return }
    const timer = window.setTimeout(() => setSkipped(false), 3600)
    return () => window.clearTimeout(timer)
  }, [skipped])

  useImperativeHandle(ref, () => ({
    publish(query) {
      if (privateSearch || readFlag(privateKey)) { return }
      setSkipped(!connection.current?.publish(query))
    },
  }), [privateSearch])

  return <>
    {!hidden && <div className="sea-sky" ref={sky} aria-hidden="true">
      <BubbleLanes items={items} sky={sky} animations={animations} remove={id => setItems(old => old.filter(item => item.id !== id))} />
    </div>}
    <span id="sea-notice" role="status" className="sr-only">
      {privateSearch ? m.sea_private_hint() : skipped ? m.sea_skipped() : m.sea_hint()}
    </span>
  </>
}

// 设置中的试播仅播放本地示例，不订阅实时弹幕。
export function DanmakuPreview({ animations }: { animations: boolean }) {
  const [items, setItems] = useState<Bubble[]>([])
  const sequence = useRef(0)
  const sky = useRef<HTMLDivElement>(null)
  function demo() {
    const examples = [
      { city: 'Shanghai', device: 'Windows', browser: 'Chrome', query: '千恋＊万花' },
      { city: 'Guangzhou', device: 'Android', browser: 'Firefox', query: '夏日口袋' },
      { city: 'Chengdu', device: 'iPhone', browser: 'Safari', query: '白色相簿 2' },
      { city: 'Hangzhou', device: 'Mac', browser: 'Safari', query: 'CLANNAD' },
    ]
    setItems(examples.map(item => ({ ...item, id: ++sequence.current, demo: true })))
  }

  return <>
    <Button type="button" variant="outline" size="sm" onClick={demo}>
      <PlayIcon size={13} weight="fill" />{m.sea_demo()}
    </Button>
    {items.length > 0 && <div className="sea-sky sea-preview" ref={sky} aria-hidden="true">
      <BubbleLanes items={items} sky={sky} animations={animations} remove={id => setItems(old => old.filter(item => item.id !== id))} />
    </div>}
  </>
}

function BubbleLanes({ items, sky, animations, remove }: {
  items: Bubble[]; sky: { current: HTMLDivElement | null }; animations: boolean; remove: (id: number) => void
}) {
  const [lanes, setLanes] = useState(1)
  useEffect(() => {
    const el = sky.current
    if (!el) { return }
    const resize = new ResizeObserver(() => setLanes(Math.max(1, Math.floor(el.clientHeight / 42))))
    resize.observe(el)
    return () => resize.disconnect()
  }, [sky])
  return Array.from({ length: lanes }, (_, lane) => {
    const item = items.find(entry => (entry.id - 1) % lanes === lane)
    if (!item) { return null }
    return <BubbleLine key={item.id} item={item} lane={lane} animations={animations} remove={remove} />
  })
}

function BubbleLine({ item, lane, animations, remove }: {
  item: Bubble; lane: number; animations: boolean; remove: (id: number) => void
}) {
  const done = useRef(remove)
  useEffect(() => { done.current = remove }, [remove])
  useEffect(() => {
    const timer = window.setTimeout(() => done.current(item.id), animations ? 22000 : 6000)
    return () => window.clearTimeout(timer)
  }, [item.id, animations])
  return <div className="sea-line" data-moving={animations} style={{ top: lane * 42, '--lane': lane } as CSSProperties}
    onAnimationEnd={() => remove(item.id)}>
    <MagnifyingGlassIcon size={16} weight="bold" />
    {item.demo && <em>{m.sea_sample()}</em>}
    <span>{describe(item)}</span><strong><bdi>{item.query}</bdi></strong>
  </div>
}
