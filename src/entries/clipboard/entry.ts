import { defineEntry } from '@/shared/registry/define'

export default defineEntry({
  slug: 'clipboard',
  kind: 'tool',
  private: false,
  unlisted: false,
  title: { en: 'Clipboard', zh: '云剪贴板' },
  summary: {
    en: 'Sync text between your devices, end-to-end encrypted.',
    zh: '在设备之间实时同步文本，端到端加密。',
  },
  createdAt: '2026-12-02',
})
