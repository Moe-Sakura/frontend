// 仅更新友链图标时运行。构建及浏览器均无需下载图片或安装 libvips。
import { execFileSync } from 'node:child_process'
import { readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

const { friends } = JSON.parse(readFileSync(new URL('../src/data/friends.json', import.meta.url), 'utf8'))
const cwd = fileURLToPath(new URL('../public/friend-icons/', import.meta.url))
const quality = 70
const avifIcons = []

// ICO 可包含多张图。目录中的宽高 0 代表 256 像素。
function largestIconPage(file) {
  const data = readFileSync(new URL(`../public/friend-icons/${file}`, import.meta.url))
  let best = 0
  let area = 0
  for (let i = 0; i < data.readUInt16LE(4); i++) {
    const offset = 6 + 16 * i
    const size = (data.readUInt8(offset) || 256) * (data.readUInt8(offset + 1) || 256)
    if (size > area) { best = i; area = size }
  }
  return best
}

for (const logo of new Set(friends.map(friend => friend.logo))) {
  const match = /^\/friend-icons\/original\/([a-z0-9-]+)\.(png|jpe?g|webp|avif|svg|ico)$/.exec(logo)
  if (!match) { throw new Error(`请先保存友链原图并使用本地路径：${logo}`) }
  const [, name, ext] = match
  if (ext === 'svg') { continue }
  const file = `original/${name}.${ext}`
  const input = ext === 'ico' ? `${file}[page=${largestIconPage(file)}]` : file
  function thumbnail(format) {
    execFileSync('vips', ['thumbnail', input, `${name}.${format}`, '160', '--size', 'down'], { cwd, stdio: 'inherit' })
  }
  thumbnail(`avif[compression=av1,Q=${quality},effort=5,keep=none]`)
  thumbnail(`webp[Q=${quality},effort=5,keep=none]`)
  // WebP 始终保留用于兼容。只比较刚生成的文件，不处理 original 下的原图。
  const avif = join(cwd, `${name}.avif`)
  if (statSync(avif).size > statSync(join(cwd, `${name}.webp`)).size) {
    unlinkSync(avif)
  } else {
    avifIcons.push(`/friend-icons/${name}.avif`)
  }

  // 原图也是现代格式时，给无法解码这些格式的浏览器留一份 PNG。
  if (ext === 'webp' || ext === 'avif') { thumbnail('png[keep=none]') }
}

writeFileSync(new URL('../src/data/friend-avif.json', import.meta.url), `${JSON.stringify(avifIcons.sort(), null, 2)}\n`)
