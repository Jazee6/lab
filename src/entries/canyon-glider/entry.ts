import { defineEntry } from '@/shared/registry/define'

export default defineEntry({
  slug: 'canyon-glider',
  kind: 'experiment',
  private: false,
  unlisted: false,
  icon: 'wind',
  title: { en: 'Canyon Glider', zh: '峡谷滑翔' },
  summary: {
    en: 'Skim the walls of a new canyon every day. A 3D game made entirely of code.',
    zh: '每天一条新峡谷，贴着岩壁飞。一个完全由代码生成的 3D 小游戏。',
  },
  seo: {
    title: {
      en: 'Canyon Glider — Free 3D Browser Game, a New Canyon Daily',
      zh: '峡谷滑翔 — 免费的浏览器 3D 小游戏，每日一条新峡谷',
    },
    description: {
      en: 'Glide through an endless canyon, trade height for speed and skim the rock to multiply your score. Everyone flies the same canyon each day. Drawn by your GPU, no download.',
      zh: '在无尽的峡谷中滑翔，用高度换速度，贴近岩壁让得分翻倍。每天所有人飞同一条峡谷，比拼排行榜。画面由本机 GPU 实时生成，无需下载。',
    },
  },
  createdAt: '2026-12-29',
})
