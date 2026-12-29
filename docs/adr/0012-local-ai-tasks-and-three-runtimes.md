# Local LLM 改为 Local AI：按 Task 分视图，使用三条推理路径

本 ADR 修订 ADR-0011。Experiment `local-llm` 改名为 `local-ai`（Local AI / 本机 AI）。改名后旧 URL 失效，也不做重定向，因为 Experiment 本来就不承诺 URL 稳定。Local AI 按 Task 分视图，有对话、OCR、语音识别、语音合成、图像生成五个 Task。切换方式照搬 Built-in AI：用 Select 选 Task，URL 带 `?task=` 参数，默认是对话。每个 Model 只属于一个 Task。对话以外的 Task 都是一次性的，不保存历史；文本类结果可以发到对话 Task 里继续追问。

ADR-0011 只有一条推理路径（transformers.js）。现在扩展为三条：

- **transformers.js**：transformers.js 支持的架构都走这条，包括对话、GLM-OCR、Cohere Transcribe / Whisper 和 Supertonic 3。
- **onnxruntime-web 直接调用**：用于 SANA-Sprint 0.6B 文生图。transformers.js 没有扩散模型的推理流程，文本编码、去噪、VAE 和调度器都由 Entry 自己编排。
- **ppu-paddle-ocr**：用于 PP-OCRv6。它是检测加识别的经典流程，能给出行级位置框，这是 GLM-OCR 做不到的。

## Considered Options

- **只用 transformers.js**：transformers.js 里能做图像生成的只有 Janus-Pro-1B（2025-01），质量一般；也没有带行级位置框、中文又好的 OCR（granite-docling 的中文还是实验性的）。
- **PaddleOCR-VL-1.8**：准确率最高，但 transformers.js 里没有它的架构，要自己写 ORT 生成循环，WebGPU 能不能跑也没验证过。
- **BiRefNet / BEN2 抠图**：Apple GPU 的 WebGPU 每个 shader 最多只有 10 个存储缓冲区，onnxruntime-web 为它们生成的 shader 需要 11 个，在 Mac 上无法运行。能跑的 ISNet 和 MODNet 都太旧，所以这一轮不做抠图。
- **中文语音合成**：Supertonic 3 不支持中文（实测转写回来是乱的）；Kokoro 也不支持中文，而且需要再引入一个音素化库；Chatterbox multilingual 支持中文，但 transformers.js 跑不了它，中文分词和仓颉码预处理都得自己写。所以语音合成只放 Supertonic 3，界面上写明不支持中文。
- **FLUX.2 klein 4B**：画质更好，也能编辑图片，但下载量有 5.6–6.5 GB，q4 版本的画质也没验证过。以后可以再加，作为可选的高画质档位。
- **自己实现 PP-OCR 的后处理**：可以少加一个库，但 DB 后处理和 CTC 解码都要自己写。只有 ppu-paddle-ocr 不能用我们自己缓存的模型文件时，才退回这条路。

## Consequences

- 新增直接依赖 `onnxruntime-web`（版本锁定为 transformers.js 依赖的那一版，保证只打包一份 ORT）和 `ppu-paddle-ocr`。和 ADR-0011 一样，这些依赖只在 `inference.worker.ts` 一侧 import。
- 仍然只支持 WebGPU（ADR-0011）。即使 Model 小到 CPU 也跑得动，也不退回 WASM。
- 所有 Task 共用一个 Worker，任何时候只加载一个 Model，切换 Task 或 Model 时先卸载旧的。
- 所有 Model 的文件都缓存在 Cache API 里，列在同一个「已下载 Model」对话框中，可以删除。走 onnxruntime-web 和 ppu-paddle-ocr 的 Model 不能靠 transformers.js 自动缓存，需要 Entry 自己下载、写入缓存，再把文件交给运行时。
- 接入前已在 Apple M 系列芯片的 Chrome 上实测过（打包用的是 bun，不是应用里的 Vite），下面这些坑实现时要绕开：
  - GLM-OCR 的仓库配置没有声明外部数据文件，加载时要传 `use_external_data_format: true`。
  - Cohere Transcribe 要显式设置 `max_new_tokens`，否则输出会被截断。
  - 语音识别 Model 一次最多听约 30 秒。Entry 先在页面上把长录音在静音处切成小于 28 秒的片段，逐段识别后再拼接。transformers.js 4.3 还没实现 Whisper 的语言检测（源码里是 TODO，不传语言就按英语处理），所以两个 Model 都要求用户选择语言。
  - `ModelRegistry` 查编码器的 dtype 用的是 session 名 `model`，加载时用的却是文件名 `encoder_model`。不处理的话，Cohere、Whisper 这类编码器-解码器模型下载后仍显示未下载，删除时也会删错文件。Worker 查缓存和删缓存时会把 dtype 补一个 `model` 别名。
  - SANA-Sprint 的文本编码器没有 attention mask，只传真实 token，再按 diffusers 的 `select_index` 取第 0 个 token 加上最后 299 个位置；token embedding 由 Entry 自己从 4-bit 表里反量化。
  - SANA-Sprint 的三个网络（文本编码器 1.3 GB、transformer 1.2 GB、VAE 解码器 0.3 GB）每张图按顺序各建一次会话，用完立刻释放，显存峰值只有最大的那个网络。代价是每张图约 20 秒，大部分花在建会话上（M 系列实测 19–22 秒）。只有 float16 版本，没有 float32 build。
  - PP-OCRv6 要用可移植的 `.onnx` 文件，不能用 ppu-paddle-ocr 预设的 `.ort` 文件。`.ort` 里有只在 CPU 上实现的内部算子，在 WebGPU 上建不了会话，ppu-paddle-ocr 会悄悄退回 CPU。
  - ppu-paddle-ocr 声明的 peer 依赖是 `onnxruntime-web@^1.23.2`，与 transformers.js 锁定的预发布版不匹配，npm 会报冲突，bun 能装上。
  - ppu-paddle-ocr 引用 `onnxruntime-web` 主入口，transformers.js 引用 `onnxruntime-web/webgpu`。Vite alias 把主入口指向 `/webgpu`，打包后只有一份 ORT，wasm 也只拉一份（已在构建产物里确认）。
  - ppu-paddle-ocr 同时创建检测和识别两个会话，但 WebGPU 后端不允许并发建会话，会退回 CPU。所以 Worker 里把 `InferenceSession.create` 包了一层，让会话按顺序创建。
- 不在 onnx-community 下的模型（个人或第三方重新打包的仓库），要防止上游删除或替换文件：
  - 小于 Workers 静态资源 25 MiB 上限的文件由本站自己托管（`hosted.ts`）。构建时从固定的 revision 下载并校验 sha256，哈希不符就让构建失败。PP-OCRv6 small 的三个文件最大 21 MB，属于这种情况。
  - 更大的模型（Supertonic 3 约 200 MB，SANA-Sprint 1.5 GB 以上）不拆分进静态资源，否则每次 CI 构建都要下载几百 MB 到几 GB，部署也会变慢。它们仍从 Hugging Face 下载，但用 `revision` 固定到某个提交，文件内容不会被替换；代价是仓库被删时会下载失败。
  - transformers.js 4.3 列文件时会丢掉 `revision`，所以固定版本的 build 不能用 `ModelRegistry.is_cached`（否则每次检查都会去拉 `main`），Worker 改为直接按固定版本的 URL 查缓存。加载时 transformers.js 仍会对 `main` 发 1 字节的 Range 请求来算下载进度，内容本身来自固定版本。
