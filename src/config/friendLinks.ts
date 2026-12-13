/**
 * 友情链接
 *
 * 数据本体仍留在 src/data/friends.json —— 页面上「交换友链」按钮直接指向那个
 * 文件在 GitHub 上的编辑页，投稿者改的就是它，所以不能搬走。这里只做一层
 * 带类型的适配，顺便把散在组件里的常量收拢过来。
 */

import avifIcons from '@/data/friend-avif.json'
import friendsData from '@/data/friends.json'

const availableAvif = new Set<string>(avifIcons)

export interface FriendLink {
  name: string
  desc: string
  url: string
  logo: string
}

export const FRIEND_LINKS: readonly FriendLink[] = friendsData.friends || []

/** 「交换友链」按钮的目标：friends.json 的 GitHub 在线编辑页 */
export const FRIEND_SUBMIT_URL =
  'https://github.com/Moe-Sakura/frontend/edit/dev/src/data/friends.json'

/**
 * logo 加载失败时的占位图：一个粉色实心圆。
 *
 * 这里的颜色是唯一一处写死的品牌色 —— data: URI 里的 SVG 是独立文档，
 * 取不到页面上的 --brand-primary，没法跟随用户自定义主题色。
 */
export const FALLBACK_FRIEND_LOGO =
  'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="%23ff1493"><circle cx="12" cy="12" r="10"/></svg>'

/** 位图优先加载压缩版，矢量图直接使用原文件。 */
export function friendLogoSources(logo: string) {
  const match = /^\/friend-icons\/original\/([a-z0-9-]+)\.(png|jpe?g|webp|avif|svg|ico)$/.exec(logo)
  if (!match) { return { sources: [], fallback: FALLBACK_FRIEND_LOGO } }

  const ext = match[2]
  if (ext === 'svg') { return { sources: [], fallback: logo } }

  const base = `/friend-icons/${match[1]}`
  const sources = [{ src: `${base}.webp`, type: 'image/webp' }]
  const avif = `${base}.avif`
  if (availableAvif.has(avif)) {
    sources.unshift({ src: avif, type: 'image/avif' })
  }
  if (ext === 'webp' || ext === 'avif') {
    sources.push({ src: logo, type: `image/${ext}` })
    return { sources, fallback: `${base}.png` }
  }
  return { sources, fallback: logo }
}
