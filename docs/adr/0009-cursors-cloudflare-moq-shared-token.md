---
status: proposed
---

# 共享光标：用 Cloudflare MoQ relay 做非媒体同步，客户端共用一个发布 token，namespace 与密钥由 Key 派生

公开 Experiment `cursors` 让任意多个 Participant 在同一个 Canvas 里实时看到彼此的光标和 Trail。整条数据链路只经过 Cloudflare MoQ relay（draft-18），客户端是 `@moq/net` + `@moq/json`。Lab 不设 Durable Object，也不保存任何状态。这么做是为了试验 MoQ 本身，所以刻意不用 Lab 已经很成熟的 DO WebSocket 方案（ADR-0007、0008）。

Canvas Key 只出现在 URL fragment 里。客户端从它派生出两样东西：一是 broadcast namespace 前缀（Key 的单向哈希），二是 AES-GCM 内容密钥。每个 Participant 在这个前缀下发布自己的 broadcast，并通过前缀订阅（announce）发现其他人。每个对象都在端侧加密，relay 和 Lab 都看不到 Key 和内容。

relay token 只能限定到 relay，不能限定到 namespace，而且每个 relay 最多 10 个 token，所以没法按人签发。Worker 把一个共享的 publish+subscribe token 存成 secret，通过一个限流的 Server Function（`RATE_LIMITER` 的 `cursors:<ip>` 额度）发给页面，需要时手动轮换。公开页面是预渲染的，所以页面在浏览器里取这个地址，token 不会进静态 HTML。

## Considered Options

- **用 DO 广播**（同 Clipboard）：更稳，也支持 Safari，但那就不是 MoQ 试验了。
- **只有 Owner 能发布**：这样能避免 token 被滥用，但做不成多人同步。
- **Cron 每天自动轮换 token**：泄露窗口更短。Experiment 阶段觉得不值得这份复杂度。
- **moq.dev 公共 relay 或自建 relay**：与 `@moq/net` 兼容性更好，但偏离了试用 Cloudflare MoQ 的初衷。

## Consequences

- 任何加载页面的人都能拿到共享 token，可以在整个 relay 上发布任意内容。缓解手段有三：Experiment 定位、beta 期间免费、token 可轮换、relay 可整个删除。
- Cloudflare relay 有已知问题：前一个 group 未结束时开始新 group 会断开订阅（moq-rs#238）；晚加入者要等下一个 group 才能收到数据；relay 不缓存 FETCH。因此同步采用「每个 group 以快照开头，后面在同一 group 里追加增量，低频才开新 group」的形状。
- `@moq/net` 在 WebKit 上禁用了 WebTransport，Cloudflare 又拒绝 WebSocket 回退，所以 Safari 和 iOS 无法使用，只显示提示。
- 不经 Private 阶段，直接公开上线做 spike，验证三件事：晚加入、高频更新、断线重连；同时确认 announce 在 Cloudflare 生产 host 上可用。验证通过后本 ADR 改为 accepted；不通过就重新评估是否退回 DO。
- 走 HTTP 系统代理的网络（代理不转发 UDP）无法建立 WebTransport，会表现为连接失败。
- 客户端不设人数上限，每人订阅其他所有人，订阅数随人数平方增长。
