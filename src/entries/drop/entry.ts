import { defineEntry } from '@/shared/registry/define'

export default defineEntry({
  slug: 'drop',
  kind: 'tool',
  private: false,
  unlisted: false,
  title: { en: 'Drop', zh: '文件直传' },
  summary: {
    en: 'Send files and folders straight between two devices, end-to-end encrypted.',
    zh: '在两台设备之间点对点直传文件和文件夹，端到端加密。',
  },
  createdAt: '2026-12-02',
})
