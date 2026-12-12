// 沿用旧脚本 URL，供已安装的 SearchGal Service Worker 自动更新。
const namedCaches = new Set([
  'api-cache', 'background-images', 'cdn-cache', 'fonts-cache', 'google-fonts',
  'html-shell', 'images-cache', 'local-fonts', 'npm-dependencies-cache',
  'random-images-cache', 'static-resources-cache', 'vite-modules-cache',
  'vndb-api', 'vndb-images-cache',
  'searchgal-cache-v1', 'searchgal-cache-v2', 'searchgal-cache-v2.1.0',
  'searchgal-v1-api', 'searchgal-v1-dynamic', 'searchgal-v1-images', 'searchgal-v1-static',
  `workbox-precache-v2-${self.registration.scope}`,
  `workbox-runtime-${self.registration.scope}`,
])

function isLegacyCache(name) {
  if (namedCaches.has(name)) { return true }

  // 手写 SW 的版本号由 base36 时间戳及可选 Git 短哈希组成。
  const version = /^searchgal-(?:cache-v?)?([a-z0-9]{8})(?:-[a-f0-9]{7,12})?$/u.exec(name)?.[1]
  if (!version) { return false }
  const builtAt = Number.parseInt(version, 36)
  return builtAt >= Date.UTC(2025, 10, 17) && builtAt < Date.UTC(2026, 1, 1)
}

let retirement

function retire() {
  retirement ??= (async () => {
    const names = await caches.keys()
    await Promise.all(names.filter(isLegacyCache).map((name) => caches.delete(name)))
    await self.registration.unregister()
  })().catch((error) => {
    retirement = undefined
    console.warn('[SearchGal] 旧 SW 清理失败，下次打开时重试。', error)
  })
  return retirement
}

self.addEventListener('install', (event) => event.waitUntil(self.skipWaiting()))
self.addEventListener('activate', (event) => event.waitUntil(retire()))
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SEARCHGAL_RETIRE_SW') { event.waitUntil(retire()) }
})
