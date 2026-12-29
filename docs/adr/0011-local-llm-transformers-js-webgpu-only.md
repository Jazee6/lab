# Local LLM 用 transformers.js v4 在 Web Worker 中运行，只支持 WebGPU，不使用 AI SDK

Experiment `local-llm` 由页面自己下载 Model，并在本机推理。推理运行时选用 transformers.js v4（`@huggingface/transformers`），运行在一个 Web Worker 里，主线程只负责界面。选它的理由是：当前候选里只有它同时覆盖了精选清单中 Model 的全部输入模态（Qwen3.5 的图片，Gemma 4 的图片和音频），而且流式输出、Cache API 缓存和 ONNX 模型生态都现成可用。

只支持 WebGPU。浏览器没有 WebGPU 时显示 Empty 状态，不退回 WASM/CPU，因为在 CPU 上跑 1–3 GB 的 LLM，速度慢到无法当作对话使用。量化精度不交给用户选，而是按 GPU 是否支持 `shader-f16`，为每个 Model 的每个 ONNX 组件选一套 dtype（见 `models.ts` 的 `builds`）。比如 Qwen3.5 有 f16 时用 q4f16 加 fp16 视觉编码器，没有时全部用 q4。Gemma 4 E2B 有 f16 时用 QAT 的 q2f16 版本（约 2.6 GB），没有时退回普通 q4 版本（约 3.9 GB）。

与 Built-in AI（ADR-0010）一样，不使用 Vercel AI SDK 和 `@browser-ai/core`。界面用 shadcn AI Elements 组件，只传普通 props，消息状态由 Entry 自己维护。

## Considered Options

- **WebLLM（MLC）**：纯 WebGPU 下文本速度最快，还提供 OpenAI 风格的 API。但多模态只是部分支持（Gemma 4 只有音频，没有图片），覆盖不了已选的 Model。
- **LiteRT-LM Web**：Google 官方，但只支持 Gemma 4，README 里仍写着只支持文本输入。
- **wllama（llama.cpp wasm）**：GGUF 生态广，多模态也强。但以 CPU 为主，WebGPU 只是混合加速，而且主要靠一位维护者。
- **MediaPipe LLM Inference**：已经进入只维护状态，Google 推荐迁移到 LiteRT-LM。
- **保留 WASM 回退**：Firefox 在 Linux、Android 和 Intel Mac 上默认不开 WebGPU，回退能让这些用户也打开页面。但对 LLM 来说，能打开不等于能用，所以放弃。

## Consequences

- 新增依赖 `@huggingface/transformers`。按 ADR-0001 的约定，只在 `src/entries/local-llm/` 中 import，靠路由级代码分割避免拖慢其他页面。
- 精选清单里的 Model 都必须有 `onnx-community` 等现成的 ONNX 权重。更换运行时，就意味着要换整份清单。
- 同一时刻只加载一个 Model，切换时先卸载旧的，以免显存不够。
- Model 文件动辄 0.6–3 GB。首次下载时调用 `navigator.storage.persist()` 申请持久存储；页面提供已缓存 Model 的列表，显示占用和剩余配额，并且可以删除。
- 不支持 WebGPU 的浏览器完全用不了 Local LLM。
- onnxruntime-web 的 wasm（约 26 MiB）超过了 Workers 单个静态资源 25 MiB 的上限，所以不随站点部署。运行时由 transformers.js 从 jsDelivr 加载，`vite.config.ts` 里的 `dropOrtWasm` 会把 Vite 顺带打出的那份副本删掉。模型权重本来就从 Hugging Face 下载，这里只是多了一个运行时 CDN。
- Worker 文件叫 `inference.worker.ts`，不叫 `worker.ts`，因为 `entries/*/worker.ts` 已经约定为 Cloudflare 侧的处理器（ADR-0007）。transformers.js 只能在这个文件里 import，以免进入 SSR bundle。
