import { getLocale } from '@/paraglide/runtime.js'
import { formatLanguage } from '@/utils/vndbFormat'

export function workLanguage(code: string) {
  if (getLocale() === 'zh') { return formatLanguage(code) }
  try { return new Intl.DisplayNames([getLocale()], { type: 'language' }).of(code) ?? code }
  catch { return code.toUpperCase() }
}
