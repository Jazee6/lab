import { defineEntry } from '@/shared/registry/define'

export default defineEntry({
  slug: 'hello',
  kind: 'experiment',
  private: false,
  unlisted: false,
  title: { en: 'Hello', zh: '你好' },
  summary: {
    en: 'A minimal public experiment.',
    zh: '一个最小的公开试验。',
  },
  createdAt: '2026-11-30',
})
