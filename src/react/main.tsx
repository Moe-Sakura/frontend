import '@/styles/tailwind.css'
import '@fontsource-variable/noto-sans'
import '@/styles/base.css'
import '@/styles/theme.css'
import './kumo.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Route, Routes } from 'react-router'
import { domAnimation, LazyMotion, MotionConfig } from 'motion/react'
import { createProgressFetch } from '@/composables/useProgress'
import { SearchPage } from './SearchPage'
import { retireLegacyServiceWorker } from './retireLegacyServiceWorker'
import { getLocale, getTextDirection } from '@/paraglide/runtime.js'

const RELOAD_AT_KEY = 'sg:chunk-reload-at'
const RELOAD_COOLDOWN = 10_000

window.addEventListener('vite:preloadError', (event) => {
  const last = Number(sessionStorage.getItem(RELOAD_AT_KEY) ?? 0)
  if (Date.now() - last < RELOAD_COOLDOWN) {
    // 刚重载过仍失败，说明不是版本错配，放行让错误正常抛出便于排查
    console.error('[chunk] 重载后仍无法加载资源，放弃自愈：', event)
    return
  }
  sessionStorage.setItem(RELOAD_AT_KEY, String(Date.now()))
  event.preventDefault()
  window.location.reload()
})

createProgressFetch()

void retireLegacyServiceWorker()

const root = document.getElementById('app')
if (!root) { throw new Error('找不到应用挂载节点') }

const locale = getLocale()
document.documentElement.lang = locale === 'zh' ? 'zh-CN' : locale
document.documentElement.dir = getTextDirection(locale)

createRoot(root).render(
  <StrictMode>
    <BrowserRouter>
      <MotionConfig reducedMotion="user">
        <LazyMotion features={domAnimation} strict>
          <Routes>
            <Route path="*" element={<SearchPage />} />
          </Routes>
        </LazyMotion>
      </MotionConfig>
    </BrowserRouter>
  </StrictMode>,
)
