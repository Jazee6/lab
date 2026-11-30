import { defineEntry } from '@/shared/registry/define'

export default defineEntry({
  slug: 'qr-code',
  kind: 'tool',
  private: false,
  unlisted: false,
  title: { en: 'QR Code', zh: '二维码' },
  summary: {
    en: 'Generate and decode QR codes in your browser.',
    zh: '在浏览器中生成与解析二维码。',
  },
  createdAt: '2026-11-30',
})
