import type { SearchBubble } from '../../workers/presence/danmaku'

// 国家分组避免同名地名串译。两列依次是中文、日文，未收录时保留原文。
const names: Record<string, Record<string, [string, string]>> = {
  CN: {
    Beijing: ['北京', '北京'], Shanghai: ['上海', '上海'], Guangzhou: ['广州', '広州'], Shenzhen: ['深圳', '深圳'],
    Chongqing: ['重庆', '重慶'], Tianjin: ['天津', '天津'], Chengdu: ['成都', '成都'], Hangzhou: ['杭州', '杭州'],
    Wuhan: ['武汉', '武漢'], Nanjing: ['南京', '南京'], Suzhou: ['苏州', '蘇州'], Dongguan: ['东莞', '東莞'],
    Foshan: ['佛山', '仏山'], Qingdao: ['青岛', '青島'], Jinan: ['济南', '済南'], Changsha: ['长沙', '長沙'],
    Zhengzhou: ['郑州', '鄭州'], Kunming: ['昆明', '昆明'], Harbin: ['哈尔滨', 'ハルビン'], Shenyang: ['沈阳', '瀋陽'],
    Dalian: ['大连', '大連'], Changchun: ['长春', '長春'], Fuzhou: ['福州', '福州'], Xiamen: ['厦门', '廈門'],
    Ningbo: ['宁波', '寧波'], Hefei: ['合肥', '合肥'], Nanchang: ['南昌', '南昌'], Wuxi: ['无锡', '無錫'], Wenzhou: ['温州', '温州'],
    "Xi'an": ['西安', '西安'], Shijiazhuang: ['石家庄', '石家荘'], Nanning: ['南宁', '南寧'], Taiyuan: ['太原', '太原'],
    Guiyang: ['贵阳', '貴陽'], Zhuhai: ['珠海', '珠海'], Taipei: ['台北', '台北'], Anhui: ['安徽', '安徽省'],
    Fujian: ['福建', '福建省'], Gansu: ['甘肃', '甘粛省'], Guangdong: ['广东', '広東省'], Guangxi: ['广西', '広西チワン族自治区'],
    Guizhou: ['贵州', '貴州省'], Hainan: ['海南', '海南省'], Hebei: ['河北', '河北省'], Heilongjiang: ['黑龙江', '黒竜江省'],
    Henan: ['河南', '河南省'], Hubei: ['湖北', '湖北省'], Hunan: ['湖南', '湖南省'], 'Inner Mongolia': ['内蒙古', '内モンゴル自治区'],
    Jiangsu: ['江苏', '江蘇省'], Jiangxi: ['江西', '江西省'], Jilin: ['吉林', '吉林省'], Liaoning: ['辽宁', '遼寧省'],
    Ningxia: ['宁夏', '寧夏回族自治区'], Qinghai: ['青海', '青海省'], Shaanxi: ['陕西', '陝西省'], Shandong: ['山东', '山東省'],
    Shanxi: ['山西', '山西省'], Sichuan: ['四川', '四川省'], Tibet: ['西藏', 'チベット自治区'], Xinjiang: ['新疆', '新疆ウイグル自治区'],
    Yunnan: ['云南', '雲南省'], Zhejiang: ['浙江', '浙江省'],
  },
  US: {
    California: ['加利福尼亚州', 'カリフォルニア州'], 'Los Angeles': ['洛杉矶', 'ロサンゼルス'], 'San Jose': ['圣何塞', 'サンノゼ'],
    'San Francisco': ['旧金山', 'サンフランシスコ'], 'New York': ['纽约', 'ニューヨーク'], 'New York City': ['纽约', 'ニューヨーク'],
    Seattle: ['西雅图', 'シアトル'], Chicago: ['芝加哥', 'シカゴ'], Texas: ['得克萨斯州', 'テキサス州'],
  },
  JP: {
    Tokyo: ['东京', '東京'], 'Tokyo Prefecture': ['东京', '東京'], Osaka: ['大阪', '大阪'], 'Osaka Prefecture': ['大阪', '大阪'],
    Kyoto: ['京都', '京都'], Kanagawa: ['神奈川', '神奈川'], Yokohama: ['横滨', '横浜'], Hokkaido: ['北海道', '北海道'],
    Sapporo: ['札幌', '札幌'], Fukuoka: ['福冈', '福岡'], Shinjuku: ['新宿区', '新宿区'], Shibuya: ['涩谷区', '渋谷区'],
    Nagoya: ['名古屋', '名古屋'], Aichi: ['爱知', '愛知'],
  },
  KR: {
    Seoul: ['首尔', 'ソウル'], 'Seoul Special City': ['首尔', 'ソウル'], Busan: ['釜山', '釜山'], Incheon: ['仁川', '仁川'],
  },
  HK: {
    'Hong Kong': ['香港', '香港'], Kowloon: ['九龙', '九龍'],
  },
  MO: {
    Macau: ['澳门', 'マカオ'], Macao: ['澳门', 'マカオ'],
  },
  TW: {
    Taipei: ['台北', '台北'], 'Taipei City': ['台北', '台北'], Kaohsiung: ['高雄', '高雄'], Taichung: ['台中', '台中'],
  },
  SG: {
    Singapore: ['新加坡', 'シンガポール'],
  },
  GB: {
    England: ['英格兰', 'イングランド'], London: ['伦敦', 'ロンドン'],
  },
  FR: {
    Paris: ['巴黎', 'パリ'],
  },
}

const regionNames = new Map<string, Intl.DisplayNames>()
function countryLabel(code: string, locale: string) {
  if (!/^[A-Z]{2}$/.test(code) || code === 'XX' || code === 'ZZ') { return '' }
  if (code === 'US') { return locale === 'en' ? 'USA' : locale === 'ja' ? 'アメリカ' : '美国' }
  if (locale === 'en' && code === 'GB') { return 'UK' }
  if (locale === 'zh' && code === 'HK') { return '香港' }
  if (locale === 'zh' && code === 'MO') { return '澳门' }
  try {
    const names = regionNames.get(locale) ?? new Intl.DisplayNames([locale], { type: 'region', fallback: 'none' })
    regionNames.set(locale, names)
    return names.of(code) ?? ''
  } catch { return code }
}

export function bubbleLocation({ country = '', region = '', city }: Pick<SearchBubble, 'country' | 'region' | 'city'>, locale: string) {
  const labels = names[country || 'CN']
  function localize(value: string) {
    const label = labels?.[value]
    if (!Array.isArray(label)) { return value }
    if (locale === 'zh') { return label[0] }
    if (locale === 'ja') { return label[1] }
    return value
  }
  const parts = [countryLabel(country, locale), localize(region), localize(city)]
  const seen = new Set<string>()
  const distinct = parts.filter(part => {
    const key = part.trim().toLowerCase()
    if (!key || seen.has(key)) { return false }
    seen.add(key)
    return true
  })
  return locale === 'en' ? distinct.reverse().join(', ') : distinct.join(' · ')
}
