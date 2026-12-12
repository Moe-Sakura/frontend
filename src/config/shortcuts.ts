import { m } from '@/paraglide/messages.js'
/**
 * 全局键盘快捷键
 *
 * 这里是快捷键的唯一事实来源：KeyboardHelpPanel 的帮助面板从这里渲染。
 * 实际的按键分发在 composables/useKeyboardShortcuts.ts 的 switch 里，
 * 新增快捷键时两处都要改 —— 这里决定「用户看到什么」，那里决定「按下去做什么」。
 */

import type { LucideIcon } from 'lucide-react'
import {
  X,
  Home,
  Settings,
  MessageSquare,
  BookOpen,
  History,
  Grid3x3,
  Search,
  HelpCircle,
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Navigation,
  Command,
  Zap,
} from 'lucide-react'

export interface Shortcut {
  /** 按键，直接展示在 kbd 里 */
  key: string
  /** 这个快捷键做什么 */
  label: () => string
  icon: LucideIcon
  /** 行内图标配色，用 Tailwind 类 */
  iconClass: string
}

export interface ShortcutGroup {
  id: string
  label: () => string
  icon: LucideIcon
  items: Shortcut[]
}

export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    id: 'navigation',
    label: m.nav_group,
    icon: Navigation,
    items: [
      { key: 'Esc', label: m.shortcut_close, icon: X, iconClass: 'text-gray-400' },
      { key: 'H', label: m.shortcut_home, icon: Home, iconClass: 'text-blue-400' },
      { key: ',', label: m.shortcut_settings, icon: Settings, iconClass: 'text-gray-400' },
      { key: 'C', label: m.shortcut_comments, icon: MessageSquare, iconClass: 'text-theme-primary-light' },
      { key: 'V', label: m.shortcut_details, icon: BookOpen, iconClass: 'text-purple-400' },
      { key: 'Y', label: m.shortcut_history, icon: History, iconClass: 'text-amber-400' },
      { key: 'N', label: m.source_navigation, icon: Grid3x3, iconClass: 'text-cyan-400' },
    ],
  },
  {
    id: 'actions',
    label: m.shortcuts_action,
    icon: Zap,
    items: [
      { key: '/', label: m.focus_search, icon: Search, iconClass: 'text-green-400' },
      { key: '?', label: m.shortcut_help, icon: HelpCircle, iconClass: 'text-indigo-400' },
    ],
  },
  {
    id: 'scroll',
    label: m.shortcut_scroll,
    icon: Command,
    items: [
      { key: 'T', label: m.back_top, icon: ArrowUp, iconClass: 'text-rose-400' },
      { key: '[', label: m.previous_source, icon: ChevronLeft, iconClass: 'text-orange-400' },
      { key: ']', label: m.next_source, icon: ChevronRight, iconClass: 'text-orange-400' },
    ],
  },
]
