import { defineEntry } from '@/shared/registry/define'

export default defineEntry({
  slug: 'local-llm',
  kind: 'experiment',
  private: false,
  unlisted: false,
  icon: 'brain-circuit',
  title: { en: 'Local LLM', zh: '本地大模型' },
  summary: {
    en: 'Download open models such as Qwen3.5 and Gemma 4 and chat with them on your own GPU, images and audio included.',
    zh: '下载 Qwen3.5、Gemma 4 等开放模型，在自己的 GPU 上和它们对话，支持图片与音频输入。',
  },
  seo: {
    title: {
      en: 'Local LLM — Run Qwen3.5, Gemma 4 and LFM3 in your browser with WebGPU',
      zh: '本地大模型 — 用 WebGPU 在浏览器里运行 Qwen3.5、Gemma 4、LFM3',
    },
    description: {
      en: 'Chat with Qwen3.5, Gemma 4 and LFM3 running fully in your browser on WebGPU. Image and audio input, thinking mode, speed metrics. Nothing leaves your device.',
      zh: '在浏览器里用 WebGPU 本地运行 Qwen3.5、Gemma 4、LFM3 并与之对话，支持图片与音频输入、思考模式和速度指标，数据不离开本机。',
    },
  },
  createdAt: '2026-12-04',
})
