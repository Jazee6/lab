import { defineEntry } from '@/shared/registry/define'

export default defineEntry({
  slug: 'image-editor',
  kind: 'tool',
  private: false,
  unlisted: false,
  icon: 'sliders-horizontal',
  title: { en: 'Image Editor', zh: '图片编辑' },
  summary: {
    en: 'Crop, rotate, adjust colours, annotate and redact images in your browser.',
    zh: '在浏览器中裁剪、旋转、调色、标注和打码图片。',
  },
  seo: {
    title: {
      en: 'Image Editor — Crop, Adjust, Annotate & Blur, In-Browser',
      zh: '图片编辑 — 在线裁剪、调色、标注与打码，浏览器本地处理',
    },
    description: {
      en: 'Crop, straighten and rotate photos, tune exposure, colour and sharpness, add text, arrows and watermarks, and pixelate private details. Runs on your GPU in the browser, nothing uploaded.',
      zh: '裁剪、拉直和旋转照片，调整曝光、色彩与锐度，添加文字、箭头和水印，给隐私信息打码。在浏览器中用本机 GPU 处理，不上传任何数据。',
    },
  },
  createdAt: '2026-12-10',
})
