# TanStack Start 全栈框架，整站部署为单个 Worker

所有 Entry 都放在同一个 TanStack Start 应用里，用 `@cloudflare/vite-plugin` 构建，部署成一个名为 `lab` 的 Worker。这样共享外壳、UI 和构建配置，新增一个 Entry 只需要一个目录加一个路由文件。选 TanStack Start 的理由是：

- 文件路由全程类型安全，按路由可以选择 SSR 模式；
- Server Functions 可以直接使用 Cloudflare 绑定；
- 和已经确定的 TanStack Form、TanStack Table 属于同一生态。

## Considered Options

- **React Router v8 框架模式**：成熟稳定，Cloudflare 模板齐全，但类型安全和数据层不如 TanStack 一体化。
- **Vite SPA + Hono API**：结构最简单，但没有 SSR，首页没法在服务端按 Owner 身份渲染。
- **Monorepo，每个 Entry 一个 Worker**：隔离彻底，但脚手架和依赖的维护成本跟 Entry 数量成正比，不适合一个低成本的试验场。

## Consequences

所有 Entry 共享同一套依赖版本，也一起部署。一个 Entry 的构建失败会阻塞整站部署。Entry 的专属重型依赖只能在它自己的目录里 import，靠路由级代码分割避免影响其他页面。
