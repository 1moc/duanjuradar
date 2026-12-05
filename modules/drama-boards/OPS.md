# 短剧雷达榜单运维（不对公众展示）

主机 crontab 文件：`/etc/cron.d/duanjuradar-boards`（若暂挂则为同名 `.disabled-*`）。
时区 Asia/Shanghai，窗口：10:25、11:40、14:10、17:00、21:00。
入口：`modules/drama-boards/scripts/daily_update.sh`，日志：`/opt/duanjuradar/var/boards-update/`。
锁：`daily-update.lock`（flock）。不要并行再开一次 `radar collect`。父级 10:00–10:30 核验 routine 只读日志，10:25 采集通常要到约 10:40 才结束。

发布门槛：
- 新快照先进入 staging。只有「有官方封面 URL 的展示项都已缓存为可校验图片」才发布榜单。
- 公开源确无封面的作品必须保留并在覆盖报告中点名，不得删条或隐藏以制造 100%。
- 期刊与榜单分开事务。日报/已到期周报/月报须经 `scripts/write-boards-journal.ts` 的 receipted `chatJson` 编写，并通过 schema 与事实校验后才发布；失败保持上一期可见。
- 未到期月报（如 11 月在 11-30 前）不新写；已发布阶段刊保持可见。
- 确定性整理不得标成 AI。今日分析限额窗口在 2026-11-24 00:00（Asia/Shanghai）结束后恢复分钟 5 / 小时 20 / 日 200，不得改限额。

期刊在 worker 容器执行（`JOURNAL_CMD`），不在宿主机直接用密钥调用。幂等 subject：`journal:{kind}:{slug}:boards-journal-v1`。
海报缓存脚本：`cache_posters.py`，来源仅 `pN-novel.byteimg.com/novel-pic/`，Referer 为红果公开站。
覆盖报告：`coverage_report.py`（按页面分母分子）。

抖音短剧榜是另一条任务，不并进上面的窗口，也不共用 `daily-update.lock`。
入口：`modules/drama-boards/scripts/douyin_update.sh`。
示例 crontab：`modules/drama-boards/scripts/crontab.douyin.example`（建议单独的 `/etc/cron.d/duanjuradar-douyin`）。
时区 Asia/Shanghai，每天 09:00、14:00、20:00。日志：`/opt/duanjuradar/var/douyin-update/`。
只请求官方游客接口 `/aweme/v1/series/` 的 billboard、suggestion 首屏、topic/cards。
快照写在 `apps/web/public/boards-app/data/douyin/`（`snapshots/`、`catalog.json`、`history.json`），不改红果数据目录。
`catalog.json` 另存当前推荐顺序（`suggestion`）和专题榜（`topics`：官方名称与剧目 id 顺序）。这两份名单每次任务整表替换，不从最热、最新或其他名单倒推。

河马和西饭目录是第三条任务，不并进上面的窗口，也不共用 `daily-update.lock` 或 `douyin-update.lock`。
入口：`modules/drama-boards/scripts/partners_update.sh`。
示例 crontab：`modules/drama-boards/scripts/crontab.partners.example`（建议单独的 `/etc/cron.d/duanjuradar-partners`）。
时区 Asia/Shanghai，每天 11:00、22:00。日志：`/opt/duanjuradar/var/partners-update/`。锁：`partners-update.lock`。
河马只读 kuaikaw.cn 的公开页（首页栏目、`/browse/0/{page}` 翻到空页、`/drama/{bookId}`）。西饭只读 `xifan-api-cn.youlishipin.com` 的 `version=2001001` 游客 JSON（题材一次，聚合列表按 `hasMore` 和下一页 `offset` 翻完，详情同时带 `source` 和 `duanjuId`），官网链接只核对 `https://www.youlishipin.com/`。
快照写在 `apps/web/public/boards-app/data/hema/` 和 `data/xifan/`（`catalog.json`、`snapshots/`），回执在 `data/partners-receipt.json`。不改红果或抖音目录。某一页失败就留下那一页对应的上一份名单，不整库清空。
