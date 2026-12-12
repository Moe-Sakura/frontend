import { getPreferences } from '@/react/preferences'
import { DEFAULT_API_CONFIG } from '@/react/preferencesDefaults'

export function getVndbApiBaseUrl(): string {
  return getPreferences().getSnapshot().vndbApiBaseUrl || DEFAULT_API_CONFIG.vndbApiBaseUrl
}

export async function waitForTranslationSettings(): Promise<void> {
  await getPreferences().ready
}

export function getAiTranslateApiUrl(): string {
  return getPreferences().getSnapshot().aiTranslateApiUrl || DEFAULT_API_CONFIG.aiTranslateApiUrl
}

export function getAiTranslateApiKey(): string {
  return getPreferences().getSnapshot().aiTranslateApiKey || DEFAULT_API_CONFIG.aiTranslateApiKey
}

export function getAiTranslateModel(): string {
  return getPreferences().getSnapshot().aiTranslateModel || DEFAULT_API_CONFIG.aiTranslateModel
}

export function getVndbImageProxyUrl(): string {
  return getPreferences().getSnapshot().vndbImageProxyUrl || DEFAULT_API_CONFIG.vndbImageProxyUrl
}

export function getVideoParseApiUrl(): string {
  return getPreferences().getSnapshot().videoParseApiUrl || DEFAULT_API_CONFIG.videoParseApiUrl
}
