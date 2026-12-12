import { MANAGED_TRANSLATION_PATH } from '@/api/translationRequest'

export interface UserSettings {
  customApi: string
  customCSS: string
  customJS: string
  customHTML: string
  autoLoadMore: boolean
  resultsPerPage: number
  enableAnimations: boolean
  showPlatformIcons: boolean
  compactMode: boolean
  enableNotifications: boolean
  enableSound: boolean
  // API 高级配置
  vndbApiBaseUrl: string
  vndbImageProxyUrl: string
  aiTranslateApiUrl: string
  aiTranslateApiKey: string
  aiTranslateModel: string
  backgroundImageApiUrl: string
  videoParseApiUrl: string
}

// 默认 API 配置
export const DEFAULT_API_CONFIG = {
  vndbApiBaseUrl: 'https://api.vndb.org/kana',
  vndbImageProxyUrl: 'https://rp.searchgal.top/',
  aiTranslateApiUrl: MANAGED_TRANSLATION_PATH,
  aiTranslateApiKey: '',
  aiTranslateModel: 'deepseek-flash',
  backgroundImageApiUrl: 'https://api.illlights.com/v1/img',
  videoParseApiUrl: 'https://vp.searchgal.top/',
}

export const DEFAULT_SETTINGS: UserSettings = {
  customApi: '',
  customCSS: '',
  customJS: '',
  customHTML: '',
  autoLoadMore: false,
  resultsPerPage: 10,
  enableAnimations: true,
  showPlatformIcons: true,
  compactMode: false,
  enableNotifications: true,
  enableSound: true,
  // API 高级配置
  vndbApiBaseUrl: DEFAULT_API_CONFIG.vndbApiBaseUrl,
  vndbImageProxyUrl: DEFAULT_API_CONFIG.vndbImageProxyUrl,
  aiTranslateApiUrl: DEFAULT_API_CONFIG.aiTranslateApiUrl,
  aiTranslateApiKey: DEFAULT_API_CONFIG.aiTranslateApiKey,
  aiTranslateModel: DEFAULT_API_CONFIG.aiTranslateModel,
  backgroundImageApiUrl: DEFAULT_API_CONFIG.backgroundImageApiUrl,
  videoParseApiUrl: DEFAULT_API_CONFIG.videoParseApiUrl,
}
