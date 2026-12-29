import type { Localized } from '@/shared/registry/define'

/**
 * A Callsign is two indexes into these lists, so it reads in the viewer's language and needs no
 * moderation. Leaderboards store the indexes: only ever append.
 */
const FIRST: Localized[] = [
  { en: 'Amber', zh: '琥珀' },
  { en: 'Ashen', zh: '灰烬' },
  { en: 'Autumn', zh: '秋日' },
  { en: 'Bold', zh: '无畏' },
  { en: 'Bronze', zh: '青铜' },
  { en: 'Calm', zh: '沉静' },
  { en: 'Cobalt', zh: '钴蓝' },
  { en: 'Copper', zh: '赤铜' },
  { en: 'Coral', zh: '珊瑚' },
  { en: 'Crimson', zh: '绯红' },
  { en: 'Dawn', zh: '黎明' },
  { en: 'Distant', zh: '远方' },
  { en: 'Drifting', zh: '漂流' },
  { en: 'Dusk', zh: '黄昏' },
  { en: 'Ember', zh: '余火' },
  { en: 'Frost', zh: '霜白' },
  { en: 'Golden', zh: '金色' },
  { en: 'Hidden', zh: '隐秘' },
  { en: 'Indigo', zh: '靛青' },
  { en: 'Iron', zh: '钢铁' },
  { en: 'Jade', zh: '翡翠' },
  { en: 'Lone', zh: '孤独' },
  { en: 'Lunar', zh: '月光' },
  { en: 'Misty', zh: '薄雾' },
  { en: 'Quiet', zh: '寂静' },
  { en: 'Rapid', zh: '疾速' },
  { en: 'Sandy', zh: '流沙' },
  { en: 'Silver', zh: '银色' },
  { en: 'Solar', zh: '烈日' },
  { en: 'Stormy', zh: '风暴' },
  { en: 'Velvet', zh: '丝绒' },
  { en: 'Wild', zh: '狂野' },
]
const SECOND: Localized[] = [
  { en: 'Albatross', zh: '信天翁' },
  { en: 'Bat', zh: '蝙蝠' },
  { en: 'Buzzard', zh: '鵟鹰' },
  { en: 'Condor', zh: '神鹫' },
  { en: 'Crane', zh: '白鹤' },
  { en: 'Crow', zh: '乌鸦' },
  { en: 'Dragonfly', zh: '蜻蜓' },
  { en: 'Eagle', zh: '苍鹰' },
  { en: 'Falcon', zh: '猎隼' },
  { en: 'Finch', zh: '雀鸟' },
  { en: 'Gull', zh: '海鸥' },
  { en: 'Harrier', zh: '白尾鹞' },
  { en: 'Hawk', zh: '鹰隼' },
  { en: 'Heron', zh: '苍鹭' },
  { en: 'Hornet', zh: '大黄蜂' },
  { en: 'Ibis', zh: '朱鹮' },
  { en: 'Jay', zh: '松鸦' },
  { en: 'Kestrel', zh: '红隼' },
  { en: 'Kingfisher', zh: '翠鸟' },
  { en: 'Kite', zh: '黑鸢' },
  { en: 'Lark', zh: '云雀' },
  { en: 'Magpie', zh: '喜鹊' },
  { en: 'Martin', zh: '紫燕' },
  { en: 'Moth', zh: '飞蛾' },
  { en: 'Osprey', zh: '鱼鹰' },
  { en: 'Owl', zh: '夜鸮' },
  { en: 'Petrel', zh: '海燕' },
  { en: 'Raven', zh: '渡鸦' },
  { en: 'Sparrow', zh: '麻雀' },
  { en: 'Swallow', zh: '家燕' },
  { en: 'Swift', zh: '雨燕' },
  { en: 'Tern', zh: '燕鸥' },
]

export const CALLSIGN_SIZES = [FIRST.length, SECOND.length] as const

export type Callsign = [first: number, second: number]

export function randomCallsign(): Callsign {
  const [a = 0, b = 0] = crypto.getRandomValues(new Uint32Array(2))
  return [a % FIRST.length, b % SECOND.length]
}

export function callsignText([first, second]: Callsign, locale: keyof Localized): string {
  const words = [FIRST[first]?.[locale] ?? '?', SECOND[second]?.[locale] ?? '?']
  return words.join(locale === 'zh' ? '' : ' ')
}
