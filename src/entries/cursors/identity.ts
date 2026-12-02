import { getLocale } from '@/paraglide/runtime.js'

const COLORS = {
  en: ['Red', 'Orange', 'Yellow', 'Green', 'Teal', 'Blue', 'Violet', 'Pink'],
  zh: ['红色', '橙色', '黄色', '绿色', '青色', '蓝色', '紫色', '粉色'],
}

const ANIMALS = {
  en: [
    'Otter',
    'Fox',
    'Panda',
    'Owl',
    'Koala',
    'Whale',
    'Tiger',
    'Rabbit',
    'Penguin',
    'Deer',
    'Hedgehog',
    'Falcon',
    'Turtle',
    'Lynx',
    'Seal',
    'Crane',
  ],
  zh: [
    '水獭',
    '狐狸',
    '熊猫',
    '猫头鹰',
    '考拉',
    '鲸鱼',
    '老虎',
    '兔子',
    '企鹅',
    '小鹿',
    '刺猬',
    '游隼',
    '海龟',
    '猞猁',
    '海豹',
    '仙鹤',
  ],
}

export function displayName(color: number, animal: number): string {
  const locale = getLocale()
  const separator = locale === 'zh' ? '' : ' '
  return `${COLORS[locale][color] ?? ''}${separator}${ANIMALS[locale][animal] ?? ''}`
}

/** The CSS variable holding a palette color, defined in styles.css for both themes. */
export const colorVar = (color: number) => `--cursor-${color + 1}`
