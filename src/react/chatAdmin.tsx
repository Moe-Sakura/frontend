import '@/styles/tailwind.css'
import '@/styles/base.css'
import '@/styles/theme.css'
import './kumo.css'
import { createRoot } from 'react-dom/client'
import { getLocale } from '@/paraglide/runtime.js'
import { ChatPanel } from './ChatPanel'

const root = document.getElementById('chat-admin')
if (!root || window.top !== window.self || !['/admin', '/admin-dev'].includes(location.pathname)) {
  throw new Error('Invalid moderation page')
}
const html = document.documentElement
const dark = matchMedia('(prefers-color-scheme: dark)').matches
html.lang = getLocale()
html.dataset.mode = dark ? 'dark' : 'light'
html.classList.toggle('dark', dark)
createRoot(root).render(<ChatPanel control />)
