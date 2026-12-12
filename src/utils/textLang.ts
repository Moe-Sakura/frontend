// 假名可以区分日文标题。纯汉字标题沿用页面的语言。
const kana = /[ぁ-ゟ゠-ヿｦ-ﾝ]/

export function japaneseTextLang(text: string): 'ja' | undefined {
  return kana.test(text) ? 'ja' : undefined
}
