import { defineEntry } from '@/shared/registry/define'

export default defineEntry({
  slug: 'built-in-ai',
  kind: 'experiment',
  private: false,
  unlisted: false,
  icon: 'cpu',
  title: { en: 'Built-in AI', zh: '内置 AI' },
  summary: {
    en: "Try the browser's built-in AI models: chat, write, rewrite, summarize, proofread, translate and detect languages, all on your device.",
    zh: '试用浏览器内置的 AI 模型：对话、写作、改写、摘要、校对、翻译与语言检测，全部在本机运行。',
  },
  seo: {
    title: {
      en: "Built-in AI — Try Chrome's Prompt, Writer and Translator APIs",
      zh: '浏览器内置 AI 试验 — Prompt、Writer、Translator 等 API',
    },
    description: {
      en: 'Try Chrome and Edge built-in AI APIs (Prompt, Writer, Rewriter, Summarizer, Proofreader, Translator, Language Detector) in one page. The model runs on your device; nothing is uploaded.',
      zh: '在一个页面里试用 Chrome 与 Edge 的内置 AI API：Prompt、Writer、Rewriter、Summarizer、Proofreader、Translator、Language Detector。模型在本机运行，不上传任何数据。',
    },
  },
  createdAt: '2026-12-03',
})
