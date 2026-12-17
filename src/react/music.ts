import type { VndbInfo } from '@/types/vndb'

export const playlistId = '18731190511'
const endpoint = import.meta.env.VITE_METING_API || 'https://meting.searchgal.top/api'
export type Track = { id: string; title: string; artist: string; album?: string; url: string; pic: string; lrc?: string; expectedMs?: number }

export function parseTracks(data: unknown, api: URL): Track[] {
  if (!Array.isArray(data)) { throw new Error('Invalid Meting response') }
  const tracks: Track[] = []
  const seen = new Set<string>()
  function link(value: unknown, type: string) {
    if (typeof value !== 'string') { return }
    try {
      const u = new URL(value, api)
      if (u.origin === api.origin && u.pathname === api.pathname && !u.username && !u.password
        && u.searchParams.get('type') === type && u.searchParams.get('server') === 'netease') { return u }
    } catch { /* 忽略不完整的二级地址。 */ }
  }
  for (const row of data) {
    const url = link(row?.url, 'url')
    const id = url?.searchParams.get('id')
    if (!url || !id || !/^\d+$/.test(id) || seen.has(id)) { continue }
    const title = row.title ?? row.name
    const artist = row.author ?? row.artist
    const album = typeof row.album === 'string' ? row.album : undefined
    if (typeof title !== 'string' || !title.trim()) { continue }
    const check = url.searchParams.get('check')
    if (check !== null && (!url.searchParams.get('auth') || url.searchParams.getAll('check').length !== 1
      || !/^[1-9]\d{0,11}\.\d{1,13}\.\d{5,6}\.[08]$/.test(check))) { continue }
    const expectedMs = check ? Number(check.split('.')[0]) : undefined
    seen.add(id)
    tracks.push({ id, expectedMs, album, title: title.trim(), artist: typeof artist === 'string' ? artist : '', url: url.href, pic: link(row.pic, 'pic')?.href ?? '', lrc: link(row.lrc, 'lrc')?.href })
  }
  return tracks
}

// 使用当前媒体元素的实际时长，不另外下载或预播放整张歌单。
export function matchesDuration(seconds: number, expectedMs: number) {
  return Number.isFinite(seconds) && seconds > 0 && expectedMs > 0
    && Math.abs(seconds * 1000 - expectedMs) <= Math.min(1500, expectedMs * 0.02)
}

export async function loadTracks(type: 'playlist' | 'search', id: string, signal: AbortSignal) {
  const api = new URL(endpoint, window.location.origin)
  api.search = new URLSearchParams({ server: 'netease', type, id, verify: 'duration' }).toString()
  const response = await fetch(api, { signal, credentials: 'omit', referrerPolicy: 'strict-origin-when-cross-origin' })
  // Meting 对没有曲目的歌单返回 404，其余接口错误仍交给播放器提示。
  if (type === 'playlist' && response.status === 404) { return [] }
  if (!response.ok) { throw new Error(`Meting ${response.status}`) }
  return parseTracks(await response.json(), api)
}

function normalize(text: string) {
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
}

type Work = Pick<VndbInfo, 'mainName' | 'originalTitle' | 'names' | 'aliases' | 'alttitle'>

// VNDB 的模糊检索首项可能是另一部作品，只有标题或别名完全吻合才展开译名。
export function workNames(query: string, work?: Work | null) {
  const names = [query.trim()]
  if (!work) { return names }
  const titles = [work.mainName, work.originalTitle, work.alttitle, ...work.names]
  const key = normalize(query)
  if (![...titles, ...(work.aliases ?? [])].some(value => value && normalize(value) === key)) { return names }
  const seen = new Set([key])
  for (const value of titles) {
    if (!value || value.length > 100) { continue }
    const alt = normalize(value)
    if (alt.length < 2 || seen.has(alt)) { continue }
    names.push(value)
    seen.add(alt)
  }
  return names
}

const soundtrack = /sound[\s-]*track|\bost\b|原[声聲]|サウンドトラック/i
const songRole = /\b(?:op|ed|bgm|opening|ending|theme)(?:\s*\d+)?\b|主題歌|主[题題]曲|片[头頭尾]曲|挿入歌|插曲|テーマ曲|オープニング|エンディング/i
const collection = /\b(?:vocal|cover|arrange(?:ment)?)\s+(?:collection|album)|original compilation|キャラクターソング|ボーカルアルバム/i
const alternative = /翻[唱自]|伴奏|改编|改編|カバー|アレンジ|\b(?:cover|remix(?:ed)?|arrange(?:ment)?|karaoke|off vocal|instrumental|live|concert)\b/i
const shortVersion = /\b(?:short|(?:tv|game)\s*size|demo)\b|ショート|短版/i
const adaptation = /アニメ|动画|動畫|\b(?:anime|animation|tv)\b/i

// 只把字母、数字放入表达式。允许标题里的空格和标点变化，保留英文词界和续作序号。
function namePattern(name: string) {
  const key = normalize(name)
  // 单个英文词也可能出现在其他作品的长标题中，例如 On Air 和 Air。
  const single = /^[a-z0-9]+$/i.test(name.normalize('NFKC').trim())
  const left = single
    ? '(?:^|[^a-z0-9\\s]|\\b(?:game|anime|animation|tv)\\s+)'
    : /^[a-z0-9]/.test(key) ? '(?:^|[^a-z0-9])' : ''
  const right = /[a-z0-9]$/.test(key) ? '(?![a-z0-9])' : ''
  const letters = [...key].join('[^\\p{L}\\p{N}]*')
  return new RegExp(`${left}${letters}${right}(?![\\s._-]*\\d)`, 'iu')
}

function rankTracks(tracks: Track[], names: string[]) {
  const patterns = names.filter(name => normalize(name).length >= 2).map(namePattern)
  const ranked = tracks.map(track => {
    const title = track.title.normalize('NFKC')
    const album = (track.album || '').normalize('NFKC')
    const albumMatch = patterns.some(pattern => pattern.test(album))
    const titleMatch = patterns.some(pattern => pattern.test(title))
    // 曲名和专辑必须各自能证明关联，不能借另一个不相干专辑的 OST 标记加分。
    let score = 0
    if (albumMatch && soundtrack.test(album)) { score = 6 }
    else if (albumMatch && (collection.test(album) || songRole.test(album))) { score = 5 }
    if (titleMatch && (songRole.test(title) || soundtrack.test(title))) { score = Math.max(score, 5) }
    // 例如「潮鳴り（CLANNAD）」。不把纯粹的同名歌曲当作游戏原声。
    if (!score && titleMatch) {
      const credits = title.matchAll(/[(【「《[]([^）)】」》\]]+)[）)】」》\]]/g)
      for (const [, credit] of credits) {
        if (credit && patterns.some(pattern => pattern.test(credit))) { score = 2; break }
      }
    }
    if (!score) { return null }
    const version = `${title} ${album}`
    if (adaptation.test(version)) { score -= 2 }
    if (alternative.test(version)) { score -= 3 }
    if (shortVersion.test(version)) { score -= 4 }
    return { track, score }
  }).filter(item => item !== null)
  // 同分沿用网易云的相关度。只有二创或短版时允许再查一次。
  ranked.sort((a, b) => b.score - a.score)
  return { tracks: ranked.map(item => item.track), confident: (ranked[0]?.score ?? 0) >= 4 }
}

export function relatedTracks(tracks: Track[], names: string[]) {
  return rankTracks(tracks, names).tracks
}

// 分碟名称通常写在 Original Soundtrack 之后。只按这之前的作品名归组。
function albumTitle(album = '') {
  return album.normalize('NFKC').match(/^(.+?)(?:\boriginal\s+soundtrack\b|オリジナル[・\s]*サウンドトラック)/i)?.[1]?.trim()
}

// 作品资料缺失时，中文译名可能只搜到外文原声。只认前五项中至少四首不同的同系列原声。
function translatedAlbum(query: string, tracks: Track[]) {
  const key = normalize(query)
  if (key.length < 3 || !/\p{Script=Han}/u.test(key)) { return }
  const title = albumTitle(tracks[0]?.album)
  if (!title || !/[a-zぁ-ヿ]/i.test(title)) { return }
  if (title.match(/\d+/g)?.join() !== key.match(/\d+/g)?.join()) { return }
  const same = tracks.slice(0, 5).filter(row => normalize(albumTitle(row.album) || '') === normalize(title))
  if (new Set(same.map(row => row.id)).size >= 4) { return title }
}

export async function findMusic(query: string, work: Promise<Work | null>, signal: AbortSignal, search = loadTracks) {
  query = query.trim()
  if (query.length > 120) { return [] }
  // 保留用户输入作为搜索词，匹配时去掉音乐类型后缀，避免拼出 OST OST。
  const title = query.normalize('NFKC').replace(/(?:(?:^|\s+)(?:(?:original\s+)?soundtrack|ost|op|ed|bgm)|原[声聲](?:带|帶)?|主题曲|主題歌)$/i, '').trim()
  if (normalize(title).length < 2) { return [] }
  signal.throwIfAborted()
  const tracks = await search('search', query, signal)
  signal.throwIfAborted()
  const direct = rankTracks(tracks, [title])
  if (direct.confident) { return direct.tracks }

  // 复用作品面板已经发出的请求。先按原名重排同一批曲目，不额外查询 VNDB。
  const details = await Promise.race([work, new Promise<null>(resolve => setTimeout(resolve, 1200, null))])
  signal.throwIfAborted()
  const names = workNames(title, details)
  const inferred = !details && translatedAlbum(title, tracks)
  if (inferred) { names.push(inferred) }
  const local = names.length > 1 ? rankTracks(tracks, names) : direct
  if (local.confident || (names.length === 1 && title !== query.normalize('NFKC'))) { return local.tracks }

  const other = names.slice(1).find(name => /[ぁ-ヿ]/.test(name)) ?? names[1] ?? `${query} OST`
  let more: Track[]
  try {
    more = await search('search', other, signal)
  } catch (error) {
    signal.throwIfAborted()
    if (local.tracks.length) { return local.tracks }
    throw error
  }
  signal.throwIfAborted()
  const merged = new Map([...tracks, ...more].map(track => [track.id, track]))
  return relatedTracks([...merged.values()], names)
}

// 有些混音把作曲者也写在曲名前面，窄屏只省略歌手栏里已有的前缀。
export function shortTitle(track: Track) {
  const split = track.title.indexOf(' - ')
  if (split < 1 || !track.artist.split(' / ').includes(track.title.slice(0, split))) { return track.title }
  return track.title.slice(split + 3).trim() || track.title
}

export function formatTime(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) { return '0:00' }
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
}

export type Mode = 'order' | 'shuffle' | 'repeat'
export function nextIndex(index: number, count: number, mode: Mode) {
  if (count < 2) { return 0 }
  if (mode === 'repeat') { return index }
  const distance = mode === 'shuffle' ? 1 + Math.floor(Math.random() * (count - 1)) : 1
  return (index + distance) % count
}

export type LyricLine = { time: number; text: string }

export function parseLyrics(raw: string) {
  if (/纯音乐[，,。 ]*(?:请欣赏|敬请欣赏)|純音樂[，,。 ]*請欣賞/.test(raw)) { return 'instrumental' as const }
  const offset = Number(raw.match(/\[offset:\s*([+-]?\d+)\]/i)?.[1] ?? 0) / 1000
  // 合并同一时刻的原文和译文，并展开一行中反复出现的时间标记。
  const groups = new Map<number, Set<string>>()
  for (const row of raw.split(/\r?\n/)) {
    const stamps = /\[(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?\]/g
    const line = row.replace(stamps, '').trim()
    if (!line || /^(?:暂无歌词|尚未收录|歌曲暂无歌词)/.test(line)) { continue }
    for (const match of row.matchAll(stamps)) {
      const start = Number(match[1]) * 60 + Number(match[2]) + Number(`0.${match[3] ?? 0}`)
      const time = Math.max(0, Math.round((start - offset) * 1000) / 1000)
      const group = groups.get(time) ?? new Set<string>()
      group.add(line)
      groups.set(time, group)
    }
  }
  return Array.from(groups, ([time, lines]) => ({ time, text: [...lines].join('\n') }))
    .sort((a, b) => a.time - b.time)
}
