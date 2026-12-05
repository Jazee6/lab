import { defineEntry } from '@/shared/registry/define'

export default defineEntry({
  slug: 'local-ai',
  kind: 'experiment',
  private: false,
  unlisted: false,
  icon: 'brain-circuit',
  title: { en: 'Local AI', zh: '本机 AI' },
  summary: {
    en: 'Run open models on your own GPU: chat, OCR, speech recognition, speech synthesis and image generation.',
    zh: '在自己的 GPU 上运行开放模型：对话、OCR、语音识别、语音合成和图像生成。',
  },
  seo: {
    title: {
      en: 'Local AI — Chat, OCR, speech and image generation in your browser with WebGPU',
      zh: '本机 AI — 用 WebGPU 在浏览器里对话、识字、语音和生成图片',
    },
    description: {
      en: 'Run open models fully in your browser on WebGPU: chat with Qwen3.5 and Gemma 4, OCR with PP-OCRv6 and GLM-OCR, transcribe with Whisper, read aloud with Supertonic 3, draw with SANA-Sprint. Nothing leaves your device.',
      zh: '在浏览器里用 WebGPU 本地运行开放模型：Qwen3.5、Gemma 4 对话，PP-OCRv6、GLM-OCR 识字，Whisper 语音识别，Supertonic 3 朗读，SANA-Sprint 生成图片，数据不离开本机。',
    },
  },
  createdAt: '2026-12-04',
})
