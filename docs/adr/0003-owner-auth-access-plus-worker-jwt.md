# Owner 鉴权：Cloudflare Access 加 Worker 侧 JWT 校验

Lab 只有一个可登录的身份，就是 Owner。身份认证完全交给 Cloudflare Access：一个应用覆盖 `/p`、`/p/*`、`/zh/p`、`/zh/p/*`，策略只放行 Owner 的邮箱。应用内不建用户表，也不自己实现登录。

Worker 必须自己用 `jose` 校验 Access JWT：先读 `Cf-Access-Jwt-Assertion` 头，没有就读 `CF_Authorization` cookie，校验签名、aud、iss 和 exp。原因是 TanStack Start 的 Server Function 走的是 `/_serverFn/*`，不在 Access 保护的路径下。对 Private Entry 的 Server Function 来说，Worker 侧校验是唯一的防线。首页也依赖这次校验，来决定是否列出 Private Entry。

## Consequences

- 每个 Private Entry 的路由都必须挂上 `requireOwner`，它的每个 Server Function 都必须挂上 `ownerOnly` 中间件。漏挂一个就会泄露数据。为此由守卫测试检查：Private Entry 里的每个 `createServerFn(...)` 链都必须包含 `.middleware([ownerOnly, ...])`。
- 校验一律 fail closed：配置缺失或 JWKS 拉取失败时，都视为非 Owner。
- 关闭 workers.dev 和 Preview URLs（见 ADR-0006），这样 Access 的保护范围只需要覆盖一个 hostname。
