# URL 方案：扁平 slug、/p/ 私有前缀、英文默认 + /zh 前缀

Experiment 和 Tool 共用一个扁平的命名空间 `/<slug>`，所以 Promotion 不改变 URL。Private Entry 一律放在 `/p/<slug>` 下，这样一条 Cloudflare Access 应用（覆盖 `/p`、`/p/*`、`/zh/p`、`/zh/p/*`）就能保护全部私有页面，不用每新增一个私有 Entry 就去 Access 里加一条路径。英文是默认语言，不加前缀；中文用 `/zh` 前缀。访问无前缀 URL 时，按偏好语言决定是否跳到 `/zh`：有语言 cookie（用户手动选择的结果）就看 cookie，没有就看浏览器的语言列表。带 `/zh` 前缀的 URL 永远不跳转。这个跳转在浏览器里完成（页面 `<head>` 里的内联脚本，首帧绘制之前执行），因为公开页面是构建时预渲染的静态文件，请求不经过 Worker。

## Considered Options

- **`/x/<slug>` 与 `/t/<slug>` 按类型分前缀**：放弃，因为 Promotion 时需要 301。
- **不分前缀，在 Access 里逐个配置私有路径**：放弃，因为很容易漏配。
- **语言不进 URL（只看 cookie 或 Accept-Language）**：放弃，选择了用 URL 表达语言。

## Consequences

- Private 与公开之间切换会改变 URL。因此规定：Tool 一旦公开，就不能再转回 Private；URL 稳定的承诺从公开那一刻开始生效。
- 首屏 HTML 只有英文版和 `/zh` 版两份静态文件；偏好中文的访客打开无前缀 URL 时，会先拿到英文 HTML 再跳转，多一次往返。换来的是公开页面零 Worker 开销。
- Access 的路径策略只保护页面路由，保护不了 Server Function（见 ADR-0003）。
