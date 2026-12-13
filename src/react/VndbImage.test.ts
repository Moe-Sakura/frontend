import { expect, test } from 'vitest'
import { DEFAULT_API_CONFIG } from './preferencesDefaults'
import { originalVndbImage } from './VndbImage'

const proxy = DEFAULT_API_CONFIG.vndbImageProxyUrl

test('VNDB 角色、封面和截图只有默认代理失败时才回退一次', () => {
  for (const path of ['ch/30/27930.jpg', 'cv/95/75895.jpg', 'sf/10/175810.jpg', 'st/10/175810.jpg']) {
    const original = `https://t.vndb.org/${path}`
    expect(originalVndbImage(proxy + original)).toBe(original)
    expect(originalVndbImage(original)).toBeUndefined()
    expect(originalVndbImage(`https://custom.example/${original}`)).toBeUndefined()
  }
})

test('不从代理地址中提取其他站点或非图片路径', () => {
  for (const path of ['http://t.vndb.org/ch/30/27930.jpg', 'https://t.vndb.org.example/ch/30/27930.jpg',
    'https://t.vndb.org/ch/30/27930.jpg?next=external', 'https://t.vndb.org/ch/../other', 'https://t.vndb.org/other/30/27930.jpg']) {
    expect(originalVndbImage(proxy + path)).toBeUndefined()
  }
})
