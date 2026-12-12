import { DEFAULT_THEME_PRESET } from '@/config/themePresets'
import { applyRadius, DEFAULT_RADIUS_PERCENT } from '@/utils/radius'
import { applyTheme, getSystemTheme } from '@/utils/theme'
import { applyThemeColor } from '@/utils/themeColor'

export type ThemeMode = 'system' | 'light' | 'dark'

export interface Appearance {
  themeMode: ThemeMode
  themeColor: string
  radius: number
}

function readStoredAppearance(): Record<string, unknown> {
  try {
    return JSON.parse(localStorage.getItem('ui-state') || '{}') ?? {}
  } catch {
    return {}
  }
}

export function readAppearance(): Appearance {
  const saved = readStoredAppearance()
  const mode = saved.themeMode
  return {
    themeMode: mode === 'dark' || mode === 'light' || mode === 'system'
      ? mode
      : typeof saved.isDarkMode === 'boolean' ? saved.isDarkMode ? 'dark' : 'light' : 'system',
    themeColor: typeof saved.themeColor === 'string' ? saved.themeColor : DEFAULT_THEME_PRESET,
    radius: typeof saved.radius === 'number' ? saved.radius : DEFAULT_RADIUS_PERCENT,
  }
}

export function applyAppearance(appearance: Appearance) {
  applyTheme(appearance.themeMode === 'system' ? getSystemTheme() : appearance.themeMode)
  applyThemeColor(appearance.themeColor)
  applyRadius(appearance.radius)
}

export function saveAppearance(appearance: Appearance) {
  try {
    localStorage.setItem('ui-state', JSON.stringify({ ...readStoredAppearance(), ...appearance }))
  } catch {
    // 仍然可在当前页面应用主题。
  }
}
