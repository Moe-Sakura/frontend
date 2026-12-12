// 领券和商品推广是两个独立入口，停用领券不影响购买。
const defaultCampaign = 'https://cn.dlsite-coupon.com/kol_searchgal/?utm_source=indep_y&utm_content=cppg_kol_searchgal&cpid=03df50c2-cb35-47da-9751-d4df5adf96db&oid=e4d0c6a7-1e2f-43a9-ba3c-7ed59bf9bcdb'

export function couponUrl(address = defaultCampaign, enabled = true) {
  if (!enabled || !address.trim()) { return null }
  try {
    const url = new URL(address)
    if (url.protocol !== 'https:' || url.username || url.password || url.port) { return null }
    return /(^|\.)(dlsite-coupon|dlsite)\.com$/i.test(url.hostname) ? url.href : null
  } catch {
    return null
  }
}

export const dlsiteCoupon = couponUrl(import.meta.env.VITE_DLSITE_COUPON_URL, import.meta.env.VITE_ENABLE_DLSITE_COUPON !== 'false')

const locales = { zh: 'zh_CN', ja: 'ja_JP', en: 'en_US' }

// 只转换已知的商品页。沿用 VNDB 原分区和完整作品号，不转发外部查询参数。
export function dlsiteAffiliateUrl(address: string, language: keyof typeof locales) {
  let url: URL
  try { url = new URL(address) } catch { return null }
  if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port
    || !['www.dlsite.com', 'dlsite.com'].includes(url.hostname)) { return null }

  const match = /^\/(soft|pro|home|maniax|girls|bl)\/work\/=\/product_id\/((?:VJ|RJ)\d{6,8})\.html\/?$/i.exec(url.pathname)
  if (!match) { return null }
  const section = match[1]?.toLowerCase()
  const code = match[2]?.toUpperCase()
  if (!section || !code) { return null }
  const locale = locales[language]
  return `https://dlaf.jp/${section}/dlaf/=/t/s/link/work/aid/SearchGal/locale/${locale}/id/${code}.html/?locale=${locale}`
}
