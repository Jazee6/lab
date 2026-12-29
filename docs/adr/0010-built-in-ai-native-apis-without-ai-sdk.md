# Built-in AI 直接调用浏览器原生 API，不使用 AI SDK

Built-in AI 的 7 个 Capability 都直接调用浏览器原生 API（`LanguageModel`、`Writer`、`Translator` 等），由 Entry 自己管理流式输出和状态；界面使用 shadcn AI Elements 的组件，只给它们传普通 props。没有使用 Vercel AI SDK（`ai` + `useChat`）和 `@browser-ai/core` provider，因为这个 provider 只覆盖 Prompt API，其余 6 个 Capability 无论如何都要直接调用原生 API。只为 Prompt 引入一整套 SDK，会让同一个 Entry 出现两套调用方式，还会带进 `ai` v7 这个较重的依赖。

## Consequences

- AI Elements 官方 Chat 示例用的是 `useChat`，这里不照搬示例，Prompt 的消息状态由 Entry 自己维护。
- 原生 API 的命名还在变化（例如 Prompt API 的 `inputQuota` 已改名为 `contextWindow`），这些变化需要 Entry 自己跟进，没有 SDK 帮忙兜底。
