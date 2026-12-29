# 云剪贴板：每个 Board 一个 Durable Object，Board Key 只放在 URL fragment 里做端到端加密

公开 Tool `clipboard` 的每个 Board 对应一个 Durable Object。这个 DO 用自带的 SQLite 保存 Clip，同时管理该 Board 的 WebSocket 连接，负责实时推送和在线设备数。7 天无活动后，由 DO 的 alarm 删除整个 Board。Clip 不存进共用的 D1。这是 ADR-0004 中「需要更强隔离时可以用 Durable Objects」那条例外的第一次使用。

Board Key 只出现在 URL fragment 里（`/clipboard#<board-key>`），浏览器不会把它发给服务器。客户端从 Board Key 派生出两样东西：一个 Board ID，用来向服务器证明自己能访问这个 Board；一个 AES-GCM 密钥，只留在本地，用来加解密 Clip。WebSocket 地址里只放 Route ID，即 Board ID 的哈希值，DO 也按它来定位。连接建立后，第一条消息必须带上 Board ID，DO 核对它的哈希等于 Route ID 后，才允许这个连接读写。服务器只能看到 Board ID 和密文。分享 Board 只能靠链接或二维码，不提供短配对码。

## Considered Options

- **D1 存储，DO 只负责广播**：符合 ADR-0004 的默认做法。但每次写入要分两步（先写 D1 再通知 DO），一致性需要自己保证，而且仍然要引入 DO。
- **Board Key 放在 URL 路径里，服务器可以看到明文**：实现最简单，但服务器和日志都能读到内容。
- **路径里放 Board ID，fragment 里放密钥**：安全性和最终方案相同，但要管理两个值。最终方案只有一个秘密，一个链接、一个二维码就能分享，所以选它。
- **6 位短配对码**：手输方便，但用短码传递秘密时，服务器最多试 10^6 次就能解开，E2E 就形同虚设。

## Consequences

- 丢失 Board Key 就无法再读取这个 Board，服务器也无从恢复。
- 日志里只有 Route ID，拿到它既不能读也不能写。Board ID 只出现在 WebSocket 消息里，不会被请求日志记下来。
- 只要还有设备连着，Board 就不会被删除，alarm 会顺延。
- 服务器看不到内容，所以无法审核内容。防滥用只能靠三项限制：每个 IP 建立连接和每次写入都共用 `RATE_LIMITER` 的 `clipboard:<ip>` 额度，单条 Clip 上限 64 KB，每个 Board 最多 50 条 Clip。新建 Board 完全在客户端完成，不经过服务器。
- 64 KB 上限按密文计算。
- 需要在 `wrangler.jsonc` 里新增 DO 绑定和对应的 migration。
- WebSocket 入口是 `/_ws/clipboard/<board-id>`。它在 `src/server.ts` 里、TanStack Start 之前就被处理掉，因为 TanStack Start 交不出 101 响应。`src/server.ts` 只允许 import 各 Entry 的 `worker.ts`，这一点由守卫测试检查。
