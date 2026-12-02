import { defineEntry } from '@/shared/registry/define'

export default defineEntry({
  slug: 'drop',
  kind: 'tool',
  private: false,
  unlisted: false,
  icon: 'send',
  title: { en: 'Drop', zh: '文件直传' },
  summary: {
    en: 'Send files and folders straight between two devices, end-to-end encrypted.',
    zh: '在两台设备之间点对点直传文件和文件夹，端到端加密。',
  },
  seo: {
    title: {
      en: 'Drop — Peer-to-Peer File Transfer, End-to-End Encrypted',
      zh: '文件直传 — 设备间点对点传文件，端到端加密',
    },
    description: {
      en: 'Send files and whole folders directly between two devices, end-to-end encrypted. Files are never stored on a server, and transfers resume after a reconnect. No sign-up.',
      zh: '在两台设备之间直接传输文件和整个文件夹，端到端加密；文件不在服务器上存储，断线重连后自动续传，无需注册。',
    },
  },
  createdAt: '2026-12-02',
})
