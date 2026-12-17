import '@/styles/tailwind.css'
import '@/styles/base.css'
import '@/styles/theme.css'
import './kumo.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClient } from './requestCache'
import { AppLayout } from './AppLayout'
import { CommunityPage, HistoryPage, SettingsPage, AboutPage, GamePage, MusicPage } from './AppPages'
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
          <QueryClientProvider client={queryClient}>
            <Routes>
              <Route element={<AppLayout />}>
                <Route index element={<SearchPage />} />
                <Route path="patch" element={<SearchPage />} />
                <Route path="community/:tab?" element={<CommunityPage />} />
                <Route path="game/:id" element={<GamePage />} />
                <Route path="game/:id/purchase" element={<GamePage purchase />} />
                <Route path="music" element={<MusicPage />} />
                <Route path="history" element={<HistoryPage />} />
                <Route path="settings" element={<SettingsPage />} />
                <Route path="about" element={<AboutPage />} />
                <Route path="*" element={<Navigate replace to="/" />} />
              </Route>
            </Routes>
          </QueryClientProvider>
        </LazyMotion>
      </MotionConfig>
    </BrowserRouter>
  </StrictMode>,
)
