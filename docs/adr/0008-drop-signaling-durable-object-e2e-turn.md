# P2P 传文件：每个 Session 一个只做信令的 Durable Object，信令端到端加密，Cloudflare TURN 兜底

公开 Tool `drop` 让两个 Peer 通过 WebRTC DataChannel 直接传文件，文件内容从不经过、也从不存放在 Lab 的服务器上。服务器只负责信令。

每个 Session 对应一个 Durable Object。它不使用存储，只管理该 Session 的 WebSocket 连接，并在两个 Peer 之间转发信令消息。同一时刻最多接纳两个 Peer，第三个会被拒绝。没有连接时 DO 自然休眠，不需要 alarm 清理。配对方式沿用 ADR-0007：Session Key 只出现在 URL fragment 里（`/drop#<session-key>`），客户端从中派生出 Session ID（向 DO 证明有权进入）和一个 AES-GCM 信令密钥。WebSocket 入口是 `/_ws/drop/<route-id>`，其中 Route ID 是 Session ID 的哈希。第一条消息必须携带 Session ID，DO 核对通过后才转发后续消息。

SDP 和 ICE candidate 都先用信令密钥加密，再交给 DO 转发。WebRTC 的端到端安全依赖 SDP 里的 DTLS 指纹，如果服务器能改写 SDP，就能冒充双方做中间人。把信令加密之后，即使服务器不可信，也无法插入自己。

直连失败（对称 NAT、移动网络等）时，用 Cloudflare TURN 中继。TURN 凭据由 Worker 用 secret 调用 Cloudflare API 签发，TTL 很短，而且只有当 DO 确认两个 Peer 都已到齐，才发给它们。中继的流量仍然是 DTLS 加密，Cloudflare 看不到文件内容。

## Considered Options

- **只用 STUN**：零成本、零配置，但有相当比例的网络组合会直接失败，而“跨网络也能用”是这个 Tool 的核心场景。
- **信令不加密，信任服务器**：实现更简单。但这样 E2E 只防得住第三方，防不住 Lab 自己，和 clipboard 的安全承诺不一致。
- **短码配对**：理由同 ADR-0007。短码能被服务器暴力穷举，再配合信令中间人，就能完整窃听。
- **对方不在线时暂存到 R2**：有存储成本，也有内容滥用风险，不符合 P2P 的本意。

## Consequences

- 需要在 `wrangler.jsonc` 里新增 DO 绑定和对应的 migration，并新增 TURN 的 key ID 和 API token secret。
- TURN 凭据 TTL 为 1 小时，凭据过期后正在使用的中继会被断开。所以连接期间 Peer 每 40 分钟向 DO 申请一次新凭据，并通过 `setConfiguration()` 换上；万一中继还是断了，断点续传会接上。
- TURN 中继流量每月超过 1000 GB 会产生费用。防滥用靠三点：凭据只在配对成功后签发、凭据 TTL 很短、每个 IP 建立连接和申请凭据共用 `RATE_LIMITER` 的 `drop:<ip>` 额度。
- 知道 Session Key 的任何人都能进入 Session（比如拿到旧链接的人）。连接后两端显示由双方 DTLS 指纹派生的 6 位 Safety Code，用户对一眼即可确认对方身份；每个页面只生成一张证书，所以同一对页面重连后安全码不变。
- Lab 无法得知传了什么，也无法审核内容。
- 和 clipboard 一样，WebSocket 入口必须在 `src/server.ts` 里、TanStack Start 之前处理，并且只能 import `src/entries/drop/worker.ts`。
