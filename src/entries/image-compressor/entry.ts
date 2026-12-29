import { defineEntry } from '@/shared/registry/define'

export default defineEntry({
  slug: 'image-compressor',
  kind: 'tool',
  private: false,
  unlisted: false,
  icon: 'image-down',
  title: { en: 'Image Compressor', zh: '图片压缩' },
  summary: {
    en: 'Compress, convert and resize images in your browser: JPEG, PNG, WebP, AVIF, JPEG XL and HEIC.',
    zh: '在浏览器中压缩、转换和缩放图片，支持 JPEG、PNG、WebP、AVIF、JPEG XL 和 HEIC。',
  },
  seo: {
    title: {
      en: 'Image Compressor — Compress & Convert to WebP, AVIF, JPEG XL, In-Browser',
      zh: '图片压缩 — 在线压缩、转 WebP / AVIF / JPEG XL，浏览器本地处理',
    },
    description: {
      en: 'Compress JPEG, PNG, WebP, AVIF and HEIC photos in batches with MozJPEG, OxiPNG, AVIF and JPEG XL encoders, convert formats, resize and strip GPS data. Runs entirely in your browser, nothing uploaded.',
      zh: '用 MozJPEG、OxiPNG、AVIF、JPEG XL 编码器批量压缩 JPEG、PNG、WebP、AVIF 和 HEIC 照片，可转换格式、缩小尺寸并去除 GPS 等信息。全部在浏览器本地完成，不上传任何数据。',
    },
  },
  createdAt: '2026-12-10',
})
