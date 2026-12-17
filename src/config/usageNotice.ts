import { m } from '@/paraglide/messages.js'
/**
 * 首页「使用须知」的文案数据
 *
 * 原先是硬编码在 SearchHeader.vue 模板里的 115 行（占模板 30%），零 state、
 * 零事件。挪到这里之后改文案不用再动组件，模板只剩两个 v-for。
 *
 * 关于 `html` 字段：这些段落里的 <strong> / <a> 是排版的一部分，拆成
 * 结构化片段反而更难维护。字段值全部是本文件里的编译期常量，不接受任何
 * 运行时输入，所以模板里用 v-html 渲染是安全的 —— 但**不要**把用户输入
 * 或接口返回拼进来。
 *
 * 配色一律走 theme-* / 语义色工具类，不写死十六进制，用户换主题色时跟随。
 */

import type { Icon as PhosphorIcon } from '@phosphor-icons/react'
import {
  BookOpenIcon, HeartIcon, LightbulbIcon, MagnifyingGlassIcon, ShieldCheckIcon, ShieldWarningIcon, StarIcon,
  WarningIcon, WrenchIcon,
} from '@phosphor-icons/react'

/** 强调卡片（顶部提示 + 底部「支持我们」共用同一套结构） */
export interface UsageCallout {
  key: string
  icon: PhosphorIcon
  /** 正文，含排版用的行内标签，详见文件头 */
  html: () => string
}

/** 说明列表的单条 */
export interface UsageTip {
  key: string
  icon: PhosphorIcon
  /** 仅配色，尺寸与对齐由模板统一给 */
  iconClass: string
  html: () => string
}

/** 说明列表**之前**的提示卡 */
export const USAGE_CALLOUTS: readonly UsageCallout[] = [
  {
    key: 'domain',
    icon: StarIcon,
    html: m.notice_domain,
  },
  {
    key: 'api-backend',
    icon: WarningIcon,
    html: m.notice_api_backend,
  },
] as const

/** 说明列表**之后**的卡片，目前只有「支持我们」 */
export const USAGE_FOOTER_CALLOUTS: readonly UsageCallout[] = [
  {
    key: 'support',
    icon: StarIcon,
    html: m.notice_support,
  },
] as const

export const USAGE_TIPS: readonly UsageTip[] = [
  {
    key: 'love',
    icon: HeartIcon,
    iconClass: 'text-theme-primary',
    html: m.notice_love,
  },
  {
    key: 'aggregator',
    icon: MagnifyingGlassIcon,
    iconClass: 'text-cyan-500',
    html: m.notice_aggregator,
  },
  {
    key: 'keyword',
    icon: LightbulbIcon,
    iconClass: 'text-yellow-500',
    html: m.notice_keyword,
  },
  {
    key: 'no-abuse',
    icon: ShieldWarningIcon,
    iconClass: 'text-red-500',
    html: m.notice_no_abuse,
  },
  {
    key: 'site-down',
    icon: WrenchIcon,
    iconClass: 'text-slate-500',
    html: m.notice_site_down,
  },
  {
    key: 'adblock',
    icon: ShieldCheckIcon,
    iconClass: 'text-green-500',
    html: m.notice_adblock,
  },
  {
    key: 'vndb',
    icon: BookOpenIcon,
    iconClass: 'text-indigo-500',
    html: m.notice_vndb,
  },
] as const
