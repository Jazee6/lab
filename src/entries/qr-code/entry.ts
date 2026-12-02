import { defineEntry } from '@/shared/registry/define'

export default defineEntry({
  slug: 'qr-code',
  kind: 'tool',
  private: false,
  unlisted: false,
  icon: 'qr-code',
  title: { en: 'QR Code', zh: '二维码' },
  summary: {
    en: 'Generate and decode QR codes in your browser.',
    zh: '在浏览器中生成与解析二维码。',
  },
  seo: {
    title: {
      en: 'QR Code Generator & Scanner — Free, In-Browser',
      zh: '二维码生成与识别 — 免费、浏览器本地处理',
    },
    description: {
      en: 'Create QR codes for links, Wi-Fi, contacts, events and more, with custom colors and logo; scan from camera or image. Runs entirely in your browser, nothing uploaded.',
      zh: '生成链接、Wi-Fi、名片、日程等二维码，可自定义颜色和 Logo；支持摄像头或图片识别。全部在浏览器本地完成，不上传任何数据。',
    },
  },
  createdAt: '2026-11-30',
})
