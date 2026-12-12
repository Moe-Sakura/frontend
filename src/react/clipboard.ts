// 在浏览器拒绝异步剪贴板时，仍允许用户通过兼容路径复制。
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    const previous = document.activeElement
    const field = document.createElement('textarea')
    field.value = text
    field.readOnly = true
    field.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0'
    document.body.append(field)
    try {
      field.select()
      return document.execCommand('copy')
    } catch {
      return false
    } finally {
      field.remove()
      if (previous instanceof HTMLElement) { previous.focus({ preventScroll: true }) }
    }
  }
}
