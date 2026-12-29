# 对搜索引擎和 AI 全面开放：允许 AI 引用，也允许用于训练

Lab 希望公开的 Tool 能被搜索引擎和 AI 助手找到并引用（GEO）。为此，`robots.txt` 由仓库生成（`src/shared/seo/files.ts`），不使用 Cloudflare 托管的版本。生成的文件声明 `Content-Signal: search=yes, ai-input=yes, ai-train=yes`，并把主流 AI 爬虫（GPTBot、ClaudeBot、PerplexityBot、Google-Extended 等）显式列入允许名单；只有 `/p` 下的 Private 页面被排除。允许训练，是因为仓库本身就是 Apache-2.0 公开的，页面上也没有需要保护的原创内容；被训练进模型，反而能提高模型在回答中“知道”这些 Tool 的概率。

## Considered Options

- **ai-train=no，只允许搜索和实时引用**：多数站点的默认选择。但对一个代码已经公开的个人工具站来说，拒绝训练几乎没有好处，还会降低 Tool 被模型记住的机会。
- **沿用 Cloudflare 托管的 robots.txt**：Cloudflare 会把自己的内容前置合并进来，规则因此分散在仪表盘和仓库两处，也无法做版本控制。

## Consequences

- 内容一旦被训练进模型就无法收回，这个决定实际上不可逆。将来如果要改成 `ai-train=no`，只对此后的抓取有效。
- Cloudflare 仪表盘里托管的 robots.txt，以及 AI Crawl Control / Block AI bots 一类开关，都必须保持关闭；否则它们会在 WAF 层或文件层覆盖这里的声明。
- Unlisted 和 Private Entry 不受影响：它们带 `noindex`，也不出现在 sitemap 和 llms.txt 中（见 GLOSSARY 中的 Unlisted）。
