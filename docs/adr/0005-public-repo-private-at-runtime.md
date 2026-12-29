# 仓库公开，Private 只保护运行时访问和数据

Lab 的仓库公开，使用 Apache-2.0 协议。Private Entry 的源码、prompt 和表结构因此都是公开的。「Private」只表示页面和数据只有 Owner 能访问，并不表示代码保密。需要保密的代码或 prompt 不放进 Lab。

所有凭据都通过 `wrangler secret` 注入，不进仓库。Owner 邮箱只配置在 Access 策略中。GitHub Actions 不持有任何 Cloudflare secret。

## Considered Options

- **私有 Entry 放到私有仓库或独立 Worker，再挂载进来**：放弃。这会打破「单应用、单 Worker」的结构（ADR-0001），换来的保密性对一个个人试验场意义不大。
