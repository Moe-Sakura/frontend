import { m } from '@/paraglide/messages.js'
/**
 * 全局键盘快捷键
 *
 * 这里是快捷键的唯一事实来源：KeyboardHelpPanel 的帮助面板从这里渲染。
 * 实际的按键分发在 composables/useKeyboardShortcuts.ts 的 switch 里，
 * 新增快捷键时两处都要改 —— 这里决定「用户看到什么」，那里决定「按下去做什么」。
 */

import type { Icon as PhosphorIcon } from '@phosphor-icons/react'
import {
  ArrowUpIcon, BookOpenIcon, CaretLeftIcon, CaretRightIcon, ChatTextIcon, ClockCounterClockwiseIcon,
  CommandIcon, GearIcon, HouseIcon, LightningIcon, MagnifyingGlassIcon, NavigationArrowIcon, QuestionIcon,
  SquaresFourIcon, XIcon,
} from '@phosphor-icons/react'

export interface Shortcut {
  /** 按键，直接展示在 kbd 里 */
  key: string
  /** 这个快捷键做什么 */
  label: () => string
  icon: PhosphorIcon
  /** 行内图标配色，用 Tailwind 类 */
  iconClass: string
}

export interface ShortcutGroup {
  id: string
  label: () => string
  icon: PhosphorIcon
  items: Shortcut[]
}

export const SHORTCUT_GROUPS: ShortcutGroup[] = [
  {
    id: 'navigation',
    label: m.nav_group,
    icon: NavigationArrowIcon,
    items: [
      { key: 'Esc', label: m.shortcut_close, icon: XIcon, iconClass: 'text-gray-400' },
      { key: 'H', label: m.shortcut_home, icon: HouseIcon, iconClass: 'text-blue-400' },
      { key: ',', label: m.shortcut_settings, icon: GearIcon, iconClass: 'text-gray-400' },
      { key: 'C', label: m.shortcut_comments, icon: ChatTextIcon, iconClass: 'text-theme-primary-light' },
      { key: 'V', label: m.shortcut_details, icon: BookOpenIcon, iconClass: 'text-purple-400' },
      { key: 'Y', label: m.shortcut_history, icon: ClockCounterClockwiseIcon, iconClass: 'text-amber-400' },
      { key: 'N', label: m.source_navigation, icon: SquaresFourIcon, iconClass: 'text-cyan-400' },
    ],
  },
  {
    id: 'actions',
    label: m.shortcuts_action,
    icon: LightningIcon,
    items: [
      { key: '/', label: m.focus_search, icon: MagnifyingGlassIcon, iconClass: 'text-green-400' },
      { key: '?', label: m.shortcut_help, icon: QuestionIcon, iconClass: 'text-indigo-400' },
    ],
  },
  {
    id: 'scroll',
    label: m.shortcut_scroll,
    icon: CommandIcon,
    items: [
      { key: 'T', label: m.back_top, icon: ArrowUpIcon, iconClass: 'text-rose-400' },
      { key: '[', label: m.previous_source, icon: CaretLeftIcon, iconClass: 'text-orange-400' },
      { key: ']', label: m.next_source, icon: CaretRightIcon, iconClass: 'text-orange-400' },
    ],
  },
]
