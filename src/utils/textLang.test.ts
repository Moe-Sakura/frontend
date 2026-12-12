import { expect, test } from 'vitest'
import { japaneseTextLang } from './textLang'

test('日文标题识别平假名、片假名和半角假名', () => {
  for (const title of ['さくらの詩', '魔法少女リリカルなのは', 'ｻｸﾗ']) {
    expect(japaneseTextLang(title)).toBe('ja')
  }
  for (const title of ['千恋万花', 'Galgame 2', '']) {
    expect(japaneseTextLang(title)).toBeUndefined()
  }
})
