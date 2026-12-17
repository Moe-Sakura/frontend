import { expect, it, vi } from 'vitest'
import { type Track, nextIndex, parseLyrics, findMusic, formatTime, loadTracks, matchesDuration, parseTracks, playlistId, relatedTracks, shortTitle, workNames } from './music'

const api = new URL('https://meting.searchgal.top/api')
const song = (title: string, artist = '') => ({ id: '1', title, artist, pic: '', url: '' })
const game = { mainName: '夏日口袋', names: ['サマーポケッツ'], originalTitle: 'Summer Pockets' }

it('只请求新的共享歌单，空歌单不回退，接口故障仍可区分', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 404 }))
    .mockResolvedValueOnce(Response.json([]))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
  vi.stubGlobal('fetch', fetch)
  vi.stubGlobal('window', { location: { origin: 'https://www.searchgal.top' } })
  try {
    const load = () => loadTracks('playlist', playlistId, new AbortController().signal)
    expect(await load()).toEqual([])
    expect(await load()).toEqual([])
    await expect(load()).rejects.toThrow('Meting 503')
    expect(fetch).toHaveBeenCalledTimes(3)
    for (const [url] of fetch.mock.calls) {
      expect(Object.fromEntries(url.searchParams)).toEqual({
        server: 'netease', type: 'playlist', id: '18731190511', verify: 'duration',
      })
    }
  } finally {
    vi.unstubAllGlobals()
  }
})

it('只使用当前站点签发的网易云音乐地址，过滤重复或错误行', () => {
  const row = { title: 'song', author: 'artist', url: '/api?server=netease&type=url&id=1&auth=a' }
  expect(parseTracks([null, {}, row, row, { ...row, url: `https://invalid.example${row.url}` }], api))
    .toEqual([{ ...song('song', 'artist'), url: api.origin + row.url }])
})

it('归一化标点和全角，保留 OST 优先级，不用同名歌手与英文子串误配', () => {
  expect(relatedTracks([song('千恋＊万花 OST')], ['千恋万花'])).toHaveLength(1)
  expect(relatedTracks([song('Airship'), song('Air'), song('风', 'Air'), song('ＡＩＲ OST')], ['AIR'])
    .map(v => v.title)).toEqual(['ＡＩＲ OST'])
  expect(relatedTracks([song('折戸伸治 - 潮鸣り（Clannad）（Oturans remix）')], ['CLANNAD'])).toHaveLength(1)
})

it('不把宽泛检索的 VNDB 首项作为搜索作品', () => {
  expect(workNames('夏日', game)).toEqual(['夏日'])
  expect(workNames('夏日口袋', game)).toContain('Summer Pockets')
})

it('首次无匹配时用作品原名再查一次', async () => {
  const search = vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([song('サマーポケッツ OP')])
  expect(await findMusic('夏日口袋', Promise.resolve(game), new AbortController().signal, search)).toHaveLength(1)
  expect(search.mock.calls.map(v => v[1])).toEqual(['夏日口袋', 'サマーポケッツ'])
})

it('取消搜索后不继续发请求，即使旧请求忽略取消也丢弃命中', async () => {
  const controller = new AbortController()
  const search = vi.fn().mockResolvedValue([song('CLANNAD')])
  const result = findMusic('Clannad', Promise.resolve(null), controller.signal, search)
  controller.abort()
  await expect(result).rejects.toMatchObject({ name: 'AbortError' })
  expect(search).toHaveBeenCalledTimes(1)
})

it('不显示无效时长', () => {
  expect(formatTime(Number.NaN)).toBe('0:00')
  expect(formatTime(223.46)).toBe('3:43')
})

it('未命中时保留原队列，不采用无关的搜索首项', async () => {
  const search = vi.fn().mockResolvedValue([song('明日', 'CLANNAD')])
  expect(await findMusic('CLANNAD', Promise.resolve(null), new AbortController().signal, search)).toEqual([])
  expect(search.mock.calls.map(v => v[1])).toEqual(['CLANNAD', 'CLANNAD OST'])
})

it('小播放器省去重复署名，保留曲名本身的连字符', () => {
  expect(shortTitle(song('折戸伸治 - 潮鸣り', 'Oturans / 折戸伸治'))).toBe('潮鸣り')
  expect(shortTitle(song('ATRI - My Dear Moments', 'Original Soundtrack'))).toBe('ATRI - My Dear Moments')
})

it('处理歌词时间偏移、多标签、译文和乱序行', () => {
  expect(parseLyrics('[ar:test]\n[offset:+250]\n[00:10.55][00:02.000]A\n[00:02]B\n[00:02]B\n[00:71]invalid')).toEqual([
    { time: 1.75, text: 'A\nB' }, { time: 10.3, text: 'A' },
  ])
  expect(parseLyrics('[00:05.00]纯音乐，请欣赏')).toBe('instrumental')
  expect(parseLyrics('[ti:name]')).toEqual([])
})

it('不使用第三方或错类型的歌词链接', () => {
  const row = { title: 'ABC', url: '/api?server=netease&type=url&id=7', lrc: '/api?server=netease&type=lrc&id=7' }
  expect(parseTracks([row], api)[0]?.lrc).toBe(api.origin + row.lrc)
  expect(parseTracks([{ ...row, lrc: row.url }], api)[0]?.lrc).toBeUndefined()
  expect(parseTracks([{ ...row, lrc: `https://invalid.example${row.lrc}` }], api)[0]?.lrc).toBeUndefined()
})

it('单曲循环保留位置，顺序播放回绕，随机播放避免连续重复', () => {
  expect(nextIndex(2, 3, 'order')).toBe(0)
  expect(nextIndex(1, 3, 'repeat')).toBe(1)
  expect(nextIndex(0, 1, 'shuffle')).toBe(0)
  expect(nextIndex(1, 2, 'shuffle')).toBe(0)
})

it('仅解析 Meting 签发的有效时长校验参数', () => {
  const row = { title: 'New', url: '/api?server=netease&type=url&id=999&auth=token&check=189000.3024000.128000.8' }
  expect(parseTracks([row], api)[0]?.expectedMs).toBe(189000)
  for (const url of [row.url.replace('auth=token&', ''), row.url.replace('189000.', '0.'), `${row.url}&check=1`]) {
    expect(parseTracks([{ ...row, url }], api)).toEqual([])
  }
})

it('实际时长必须匹配，拒绝试听和错曲，允许真实的短曲', () => {
  expect(matchesDuration(190.054, 190066)).toBe(true)
  expect(matchesDuration(19.98, 20000)).toBe(true)
  for (const value of [Number.NaN, Number.POSITIVE_INFINITY, 0, 30, 60, 120, 250]) {
    expect(matchesDuration(value, 190066)).toBe(false)
  }
})

it('能匹配只在原声专辑中出现的作品名，短标题仍要求词边界', () => {
  const ost = { ...song('Track'), album: 'Sample Novel Original Soundtrack' }
  expect(relatedTracks([ost], ['Sample Novel'])).toEqual([ost])
  expect(relatedTracks([{ ...ost, album: 'Airship OST' }], ['Air'])).toEqual([])
})

const recording = (id: string, title: string, album: string) => ({ ...song(title), id, album })

it('中文同名单曲不抢原声，已返回的外文专辑不用再查一遍', async () => {
  const theme = recording('2', 'アルカテイル', 'Summer Pockets Original SoundTrack')
  const search = vi.fn().mockResolvedValue([recording('1', '夏日口袋', '夏日口袋'), theme])
  expect(await findMusic('夏日口袋', Promise.resolve(game), new AbortController().signal, search)).toEqual([theme])
  expect(search).toHaveBeenCalledTimes(1)
})

it('不把同名流行歌、包含短词的其他作品和歌手同名当成原声', async () => {
  const search = vi.fn().mockResolvedValue([recording('1', 'Air', 'Air'), song('Air Supply'), song('AIR', 'DJ'), song('风', 'AIR'), recording('4', 'Intro', 'On Air OST')])
  const other = { mainName: '月姫', originalTitle: 'Tsukihime', names: ['月姫'], aliases: ['Under The Crimson Air'] }
  expect(await findMusic('AIR', Promise.resolve(other), new AbortController().signal, search)).toEqual([])
  expect(search.mock.calls.map(v => v[1])).toEqual(['AIR', 'AIR OST'])
})

it('分清前作和续作，原作完整版优先于动画、翻唱和短版', () => {
  const original = recording('1', 'After All', 'WHITE ALBUM2 Original Soundtrack')
  const anime = recording('2', 'Piano', 'TVアニメ「WHITE ALBUM2」Original Soundtrack')
  const cover = recording('3', 'WHITE ALBUM 2 OP（翻唱）', 'Covers')
  const short = recording('4', 'Song (Game Size Ver.)', original.album)
  const first = recording('5', 'Winter', 'WHITE ALBUM Original Soundtrack')
  const list = [first, anime, cover, short, original]
  expect(relatedTracks(list, ['WHITE ALBUM 2'])[0]).toBe(original)
  expect(relatedTracks(list, ['WHITE ALBUM 2'])).not.toContain(first)
  expect(relatedTracks(list, ['WHITE ALBUM'])).toEqual([first])
  expect(relatedTracks([recording('6', '曲', '白色相簿 ２ 原声带')], ['白色相簿'])).toEqual([])
})

it('日文原声专辑可单独命中，排除英文长词内部的误命中', () => {
  const theme = recording('1', 'テーマ', 'ＡＴＲＩ -My Dear Moments- オリジナルサウンドトラック')
  expect(relatedTracks([recording('2', 'ATRI', 'ATRI'), recording('3', '声', 'ATRIUM OST'), theme], ['atri'])).toEqual([theme])
  expect(relatedTracks([song('Rewriter OP')], ['Rewrite'])).toEqual([])
})

it('仅有二创时再找原声，两轮按歌曲 ID 去重并重排', async () => {
  const remix = recording('1', 'CLANNAD OP (Remix)', 'Fan')
  const original = recording('2', '小さなてのひら', 'CLANNAD ORIGINAL SOUNDTRACK')
  const search = vi.fn().mockResolvedValueOnce([remix]).mockResolvedValueOnce([remix, original])
  expect(await findMusic('CLANNAD', Promise.resolve(null), new AbortController().signal, search)).toEqual([original, remix])
  expect(search).toHaveBeenCalledTimes(2)
})

it('补查失败时保留已有的相关版本，取消时不返回过期结果', async () => {
  const remix = recording('1', 'CLANNAD OP (Remix)', 'Fan')
  const search = vi.fn().mockResolvedValueOnce([remix]).mockRejectedValueOnce(new Error('offline'))
  expect(await findMusic('CLANNAD', Promise.resolve(null), new AbortController().signal, search)).toEqual([remix])
  const stop = new AbortController()
  const stale = vi.fn().mockResolvedValueOnce([remix]).mockImplementationOnce(() => { stop.abort(); return [] })
  await expect(findMusic('CLANNAD', Promise.resolve(null), stop.signal, stale)).rejects.toThrow()
})

it('没有作品资料时只接受搜索前列高度一致的跨语言原声专辑', async () => {
  const tracks = ['A', 'B', 'C', 'D'].map(id => recording(id, id, 'Summer Pockets Original Soundtrack'))
  const run = (query: string, list: Track[]) => findMusic(query, Promise.resolve(null), new AbortController().signal, vi.fn().mockResolvedValue(list))
  expect(await run('夏日口袋', [...tracks, recording('5', '夏日口袋', '夏日口袋')])).toEqual(tracks)
  expect(await run('夏日口袋', tracks.slice(0, 2))).toEqual([])
  expect(await run('夏日口袋', Array(4).fill(tracks[0]))).toEqual([])
  expect(await run('夏日口袋2', tracks)).toEqual([])
  expect(await run('夏日', tracks)).toEqual([])
})

it('区分不同原声分碟和续作编号，VNDB 未响应也可利用同一作品的多张原声', async () => {
  const tracks = ['intro', 'closing', 'encore', 'live'].map(cd => recording(cd, cd, `WHITE ALBUM2 Original Soundtrack ～${cd}～`))
  const first = recording('5', 'Winter', 'WHITE ALBUM Original Soundtrack')
  const search = vi.fn().mockResolvedValue([...tracks, first])
  expect(await findMusic('白色相簿2', Promise.resolve(null), new AbortController().signal, search)).toEqual(tracks)
  expect(search).toHaveBeenCalledTimes(1)
})

it('音乐类型后缀不参与作品名比较，避免把其他游戏的同名模组选进来', async () => {
  const track = recording('1', 'Song', 'Rewrite Original Soundtrack')
  const search = vi.fn().mockResolvedValue([recording('2', '别的作品', 'Music Game Vs. Rewrite OST'), track])
  expect(await findMusic('Rewrite OST', Promise.resolve(null), new AbortController().signal, search)).toEqual([track])
  expect(await findMusic('OST', Promise.resolve(null), new AbortController().signal, search)).toEqual([])
  expect(search).toHaveBeenCalledTimes(1)
})

it('不同语言的精确别名能展开原名，短缩写不能在其他作品里乱匹配', () => {
  expect(workNames('サマポケ', { ...game, aliases: ['サマポケ', 'SP'] })).toEqual(['サマポケ', '夏日口袋', 'Summer Pockets', 'サマーポケッツ'])
  expect(workNames('夏日', { ...game, aliases: ['夏日时光'] })).toEqual(['夏日'])
})
