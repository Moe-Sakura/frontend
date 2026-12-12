export async function retireLegacyServiceWorker() {
  if (!('serviceWorker' in navigator)) { return }

  const root = new URL('/', window.location.href)
  try {
    const registration = await navigator.serviceWorker.getRegistration(root.href)
    if (registration?.scope !== root.href) { return }
    const worker = registration.active ?? registration.waiting ?? registration.installing
    if (!worker) { return }

    const script = new URL(worker.scriptURL)
    if (script.origin !== root.origin || script.pathname !== '/sw.js') { return }

    // 已激活的退役脚本可重试清理，旧脚本会忽略这条消息。
    registration.active?.postMessage({ type: 'SEARCHGAL_RETIRE_SW' })
    await registration.update()
  } catch {
    // 离线时保留现有注册，下次访问会再检查。
  }
}
