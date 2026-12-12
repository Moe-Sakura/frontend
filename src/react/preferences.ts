import { DEFAULT_API_CONFIG, DEFAULT_SETTINGS } from './preferencesDefaults'
import type { UserSettings } from './preferencesDefaults'

const storageKey = 'userSettings'
const legacyKeyDigest = '1f6f2bea47ce4bb6a11906d892e915414a35457afe0f2a57a887092d2a7aeb47'

function readPreferences(): UserSettings {
  try {
    const saved = localStorage.getItem(storageKey)
    return saved ? { ...DEFAULT_SETTINGS, ...JSON.parse(saved) } : { ...DEFAULT_SETTINGS }
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function createPreferences() {
  const listeners = new Set<() => void>()
  let settings = readPreferences()
  const history = [settings]
  let index = 0

  function publish(next: UserSettings) {
    settings = next
    try {
      localStorage.setItem(storageKey, JSON.stringify(next))
    } catch {
      // 浏览器禁用存储或空间不足时保持当前页面状态。
    }
    for (const listener of listeners) { listener() }
  }

  function update(patch: Partial<UserSettings>) {
    const next = { ...settings, ...patch }
    history.splice(index + 1, history.length, next)
    if (history.length > 20) { history.shift() }
    index = history.length - 1
    publish(next)
  }

  async function migrateTranslation() {
    const previous = settings
    if (previous.aiTranslateApiUrl !== 'https://ai.searchgal.top/v1/chat/completions'
      || previous.aiTranslateModel !== 'Qwen/Qwen2.5-32B-Instruct'
      || typeof previous.aiTranslateApiKey !== 'string' || !globalThis.crypto?.subtle) { return }

    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(previous.aiTranslateApiKey))
    const fingerprint = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
    if (fingerprint !== legacyKeyDigest) { return }

    const migrated = {
      aiTranslateApiUrl: DEFAULT_API_CONFIG.aiTranslateApiUrl,
      aiTranslateApiKey: DEFAULT_API_CONFIG.aiTranslateApiKey,
      aiTranslateModel: DEFAULT_API_CONFIG.aiTranslateModel,
    }
    for (const [position, snapshot] of history.entries()) {
      if (snapshot.aiTranslateApiUrl === previous.aiTranslateApiUrl
        && snapshot.aiTranslateApiKey === previous.aiTranslateApiKey
        && snapshot.aiTranslateModel === previous.aiTranslateModel) {
        history[position] = { ...snapshot, ...migrated }
      }
    }
    const next = history[index]
    if (next && next !== settings) { publish(next) }
  }

  const ready = migrateTranslation().catch(() => {})
  return {
    ready,
    getSnapshot: () => settings,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    update,
    canUndo: () => index > 0,
    canRedo: () => index < history.length - 1,
    undo() {
      const previous = history[index - 1]
      if (previous) { index--; publish(previous) }
    },
    redo() {
      const next = history[index + 1]
      if (next) { index++; publish(next) }
    },
  }
}

let preferences: ReturnType<typeof createPreferences> | undefined

export function getPreferences() {
  preferences ??= createPreferences()
  return preferences
}
