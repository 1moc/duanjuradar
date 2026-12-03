# 短剧雷达 SEO 整改计划（2026-11-23）

依据：本站公开抓取证据目录 `/workspace/duanjuradar-audit-20261123`（17:55–18:05 Asia/Shanghai）。不套用搜短剧结论。不声称已收录、排名或 PSI（此前 PSI 429）。开放索引 ≠ 已被收录。

现网盘点（执行前，18:19 Asia/Shanghai）：release `radar-edition-20261123i`；17:11 海报回填已结束（锁文件为空且无 flock 持有者、无 cache_posters/daily_update 进程）；唯一 cron 与本站独立 Python 3.13 包装仍在。部署不得覆盖 `boards-app` 海报与已发布期刊产物，不得动 DB / 其他站点。

## 准入规则（自动适用于未来新内容）

### /items/{id} 可被 Google 索引并进入 sitemap
同时满足：公开可读详情页（非 404 / 非撤回 / 非仅摘要壳）；`indexable`（精选或编辑标记收录，且未被排除）；有真实有效正文（非 thin：正文明显长于约 150 字摘要）；self-canonical 指向自身无查询筛选地址。

不开放：空页、404、筛选/分页/工具页（`/more`、`/starred`、`/feedback`、`/admin`、带 category/channel/tag 的列表、`/all?page=2+` 等维持现状）。thin 页可对其它引擎按 `indexable` 出现在通知清单，但 Google 仍 noindex，且不进 sitemap。

不再因为「同事件还有故事页」而对有完整正文的条目使用 googlebot noindex 或把它排除出 sitemap。

### /topics/{slug} 可索引并进入 sitemap
仅主题首页（非 `/page/2+`）；有定义；且至少 1 条精选（充实，非空壳）。0 条精选维持 noindex、不进 sitemap。未来新主题按同一条自动判断。

### 资讯日报入口与单期
`/daily/{date}` 永久单期地址，self-canonical，schema 按该期真实正文。
`/daily` 改为真实期次目录（历史列表），self-canonical 到 `/daily`，不再复制最新一期全文；schema 为目录/ItemList（含真实 url）。
`/weekly`、`/monthly` 若无已发布内容：noindex，移出 reports sitemap；一旦有内容，自动按与日报相同的「入口是目录、单期永久」规则开放。勿与 `/boards/journal` 已发布周报/月阶段刊混淆。

### robots 与图片
仅对实证需要的公开封面目录放行：`Allow: /boards-app/assets/`，其余 `/boards-app/` 继续禁止。剧集封面使用描述性 alt（剧名 +「的海报」）。

### sitemap
只列最终 200、与页面 canonical 一致的标准 URL。去掉会 302 的 `/boards/journal` 入口，改列最终日期期刊地址。`news.xml` 与 `reports.xml` 对日报/周报/月报 URL 去重（期次稳定留在 reports，news 不再重复同一 loc）。

### 首页 ItemList
ListItem 补真实 url，与首屏可见条目一致。

### 主题 H1
装饰性字标移出 H1，避免「国」+「国家广播电视总局」被读成「国国家广播电视总局 最新动态」。

## P0 / P1（本轮执行，可独立上线）

1. 条目 googlebot noindex / sitemap 按上面准入规则调整（样本 `/items/gcqu45v9j6rosuy91ksw6206l`）。
2. 充实主题开放索引并进 sitemap（样本 `/topics/nrta`，证据为 4 条精选 / 近 30 天 3 条 / 共收录 21 条）。
3. `/daily` 目录化；空的 `/weekly` `/monthly` noindex 并移出 sitemap。
4. robots 放行 `/boards-app/assets/`；封面描述性 alt。
5. sitemap：去掉 `/boards/journal` 302 入口；reports/news 日报去重。
6. 首页 ItemList 补 url。
7. `/topics/nrta` H1 语义修复。
8. `/changelog` 用户向简明记录；先备份再部署；仅必要 web/api 重建。

## P2（仅实证后最小处理，本轮不做）

- 演员 `/boards/actors/hg-{id}` 与 `/boards/actors/name-{名}`：审计抽样为不同人、各自 self-canonical、页内无互指，未经「同实体」证实，不合并、不改。
- 资讯相关推荐、剧集 TVSeries 仅真实字段：未在本轮实测问题上扩大；不虚构评分/演员。
- 尾斜杠 200（canonical 已指无斜杠）和大 HTML：未测性能结论，不改。

## 验收

对照原 HTML/响应头（本证据目录）与整改后：首页、资讯条目、主题、日报入口/单期、空周报月报、榜单/剧详情。检查 robots、sitemap、canonical、schema 一致。保护已有 UI、阅读数、UV/IP、AI 日报周报、唯一 cron、独立 Python。
