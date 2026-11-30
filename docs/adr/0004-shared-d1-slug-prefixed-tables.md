# 所有 Entry 共用一个 D1 数据库，表名以 slug 为前缀

需要持久化的 Entry 默认使用同一个 D1 数据库 `lab`，通过 Drizzle ORM 访问。每个 Entry 的表名必须以 `<slug_snake>_` 开头。迁移统一由 drizzle-kit 生成到 `drizzle/`，只在 main 分支部署时通过 `wrangler d1 migrations apply --remote` 执行。

不给每个 Entry 单独建数据库，是因为每多一个库就要多一个绑定和多一处配置，与「新增 Entry 成本最低」的目标冲突。用 slug 前缀隔离已经足够让我们看清每张表的归属，删除 Entry 时也能按前缀清理。

## Consequences

- Entry 之间在技术上可以互相读表，所以禁止跨前缀访问只能靠约定和评审。
- 所有 Entry 共享 D1 的容量和吞吐上限。
- 如果哪个 Entry 需要更强的隔离或更高的吞吐，可以单独使用 Durable Objects 或新开一个 D1，不受本决定约束。
