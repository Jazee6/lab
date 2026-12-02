import { defineEntry } from '@/shared/registry/define'

export default defineEntry({
  slug: 'clipboard',
  kind: 'tool',
  private: false,
  unlisted: false,
  icon: 'clipboard-list',
  title: { en: 'Clipboard', zh: '云剪贴板' },
  summary: {
    en: 'Sync text between your devices, end-to-end encrypted.',
    zh: '在设备之间实时同步文本，端到端加密。',
  },
  seo: {
    title: {
      en: 'Online Clipboard — Sync Text Across Devices, Encrypted',
      zh: '云剪贴板 — 跨设备同步文本，端到端加密',
    },
    description: {
      en: 'Share text between your phone and computer in real time. Open the same board on any device; content is end-to-end encrypted and the key never leaves your devices. No sign-up.',
      zh: '在手机和电脑之间实时同步文本。在任意设备打开同一个剪贴板即可；内容端到端加密，密钥只保存在你的设备上，无需注册。',
    },
  },
  createdAt: '2026-12-02',
})
