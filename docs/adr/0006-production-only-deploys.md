# 只部署生产环境，不做分支预览

Workers Builds 只构建并部署 `main`；`workers.dev` 和 Preview URLs 都关闭，站点唯一的入口是 `lab.vuiki.com`。没有 staging 环境，也没有预览环境。改动在本地用 `vite dev` 验证（它在 workerd 中运行，绑定与生产一致），通过 GitHub Actions 的校验后合入 main 并直接上线。

这样做是有意偏离常规做法。预览版本会和生产共用 D1 等绑定，预览代码可能写坏生产数据；而且每多一个 hostname，Access 就要多保护一个入口。对一个只有 Owner 一个人维护的试验场来说，预览环境的收益抵不上这些风险和配置成本。

## Consequences

D1 迁移会在新代码上线之前执行，所以迁移必须对旧代码向前兼容。
