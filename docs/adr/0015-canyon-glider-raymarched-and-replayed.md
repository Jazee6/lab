# 峡谷滑翔用手写 WGSL 光线步进，排行榜由 Worker 重放 Recording 算分

Experiment `canyon-glider` 不用任何模型、贴图、音频文件，也不引入 3D 引擎。整条 Canyon 是一个距离函数：`canyon.ts` 用它做碰撞和贴壁判定，`shaders.ts` 用 WGSL 写同一个函数，在全屏着色器里做光线步进。两边读同一份控制点、地标和噪声数据。只支持 WebGPU 和桌面，这一点和 Image Editor 一致（ADR-0014）；手机和不支持的浏览器只显示提示和 Leaderboard。

仓库是公开的（ADR-0005），客户端的签名或校验都能被绕过，所以 Worker 不接受客户端报的分数。浏览器上传 Recording（每个 tick 的操作输入），Worker 用同一份模拟代码重新飞一遍，自己算出分数，验证后丢弃 Recording。为了让不同浏览器和 Worker 算出完全相同的结果，模拟按固定的 30 Hz 推进，`canyon.ts` 和 `flight.ts` 只用 `+ - * /`、`Math.sqrt`、`Math.floor`、`Math.imul` 这类结果有明确规定的运算；`Math.sin` 等函数在不同引擎里可能有细微差别，不能用。

Workers 免费套餐每个请求只有 10 ms CPU，Durable Object 在免费套餐下的限制官方文档说法不一，因此验证直接放在 Server Function 里，并限定只重放前 5 分钟；在开发机的 workerd 里，满 5 分钟的 Recording 比空 Recording 多花约 4 ms。

## Considered Options

- **three.js（WebGPURenderer）**：开发更快，但多一个大依赖，也违背「纯代码」的初衷。
- **Compute 着色器生成网格再光栅化**：帧率更稳，但代码量大得多，碰撞还得另写一套。
- **只检查分数是否合理**：实现简单，但伪造一个看起来合理的分数很容易。
- **分段上传并逐段验证**：Flight 可以不限时长，但请求更多，还要新增一个签名密钥。

## Consequences

- 改动物理或 Canyon 生成时，必须同时提高 `SIM_VERSION`，否则部署前打开的页面提交的 Recording 会被算成别的分数。`recording.test.ts` 里有一组固定数值用来提醒。
- 改距离函数要同时改 TypeScript 和 WGSL 两份。画面上的岩石细节只能在碰撞形状之外增加，这样看起来没碰到就一定没碰到；代价是可以轻微穿过凸起的细节而不撞毁。
- 重放能挡住伪造的分数，挡不住写程序自动飞。
- 这是 Lab 第一张 D1 表（ADR-0004）。旧 Leaderboard 在有新成绩写入时顺带清理，不设 Cron。
