# 短剧雷达

[短剧雷达](https://duanjuradar.com) 是一个短剧与传媒行业资讯站。它从公开信源里挑选值得关注的消息（政策监管、平台动态、制作发行、商业化等），并把红果短剧公开榜单做成站内页面。关注的是行业资讯，不是追剧推荐。

本仓库是 **2026-12-03** 的源码快照。当日核实的现网发布标识是 `radar-edition-20261203a`：环境变量 `AIHOT_RELEASE` 为该值，本机回环 `GET /api/health` 返回的 `release` 也是该值（约 2026-12-03 18:47，Asia/Shanghai）。源码本身不写死这个字符串。`apps/api` 读取 `AIHOT_RELEASE`，未设置时健康检查返回 `dev`。`docker-compose.prod.yml` 里的回退默认值仍是 `radar-boards-20261123`，和当日核实的现网值不是同一个字符串，部署时请自行设置 `AIHOT_RELEASE`。

站点更新日志在 [`site/changelog.json`](site/changelog.json)，`latestVersion` 为 `2026-12-03T17:00`。2026-11-25 之后，日志主要以榜单数据、海报和《短剧观察》期刊更新为主。部分后台与法律页改动以源码日期和文件内容为准。

公开联系邮箱是 `5290307@qq.com`（`site/site.ts` 的 `contactEmail`）。正式地址是 `https://duanjuradar.com`，不要带 `www`。

## 本仓库是源码，不是现网数据包

- 只有应用源码。不含运行数据、已生成的榜单海报和 JSON、`node_modules`、前端构建产物、日志、回执或数据库转储。
- 不含 `.env`，也不含生产密钥。 [`.env.example`](.env.example) 和 [`deploy/env.production.example`](deploy/env.production.example) 里的口令、密钥为空，或只出现在注释中。公开的模型接口地址不是密钥。
- 使用前把 `.env.example` 复制成 `.env`，自行填写 `ADMIN_PASSWORD`、`SESSION_SECRET`、`IMG_PROXY_SIGN_SECRET`、`POSTGRES_PASSWORD`、`LLM_API_KEY` 等。不要把 `.env` 提交到 Git。快照中的 `node scripts/init-env.ts` 会按 `.env.example` 生成 `.env` 并写入随机密钥，模型密钥仍需自己填写。
- 生产目录不是 Git 仓库。这里是一份干净快照，没有可导入的生产提交历史，也不是把现网数据再部署一遍。
- `site/site.ts` 里的 `SITE.github` 目前是 `null`。本快照没有改生产配置。若要在页脚显示 GitHub 链接，需要另改该配置并重新构建。

框架自带的中文说明保留在 [`README.zh-framework.md`](README.zh-framework.md)，英文和日文见 [`README.en.md`](README.en.md)、[`README.ja.md`](README.ja.md)。行业定制过程见 [`docs/duanju-customization.md`](docs/duanju-customization.md)。

## 用了哪些项目

### AIHOT（主框架）

短剧雷达基于开源框架 [AIHOT](https://github.com/KKKKhazix/AIHOT) 改成行业站。线上原站是 [https://aihot.news](https://aihot.news)。

| 项 | 内容 |
|---|---|
| 许可证 | MIT。根目录 [`LICENSE`](LICENSE) 标题为 `MIT License` |
| 版权行 | `Copyright (c) 2026 数字生命卡兹克` |
| 本站所据基准 | 公开仓库 `KKKKhazix/AIHOT` 的 `main`，提交 [`aec61a4cca18ff1521f4d32040ba5ee1750d9017`](https://github.com/KKKKhazix/AIHOT/commit/aec61a4cca18ff1521f4d32040ba5ee1750d9017)（2026-11-22T10:17:09Z，北京时间 2026-11-22 18:17）。出处是 `docs/duanju-customization.md` 开篇「基准版本」，来源归档为 `https://github.com/KKKKhazix/AIHOT/archive/refs/heads/main.tar.gz`。导出这份快照时，没有重新核对该提交是否仍在 `main` 顶端 |
| 包名 | 根目录 `package.json` 的 `"name"` 仍是 `aihot` |

框架本身已提供资讯采集、精选、事件归并、日/周/月报、后台、RSS、API 和 MCP。名称「AIHOT」和 AIHOT 的 Logo **不**在 MIT 许可范围内。本站品牌是「短剧雷达」，图标是深色底金色画幅，不用 AIHOT 的青色星标，也不把 AIHOT 的名字和标识当作本站品牌。

### drama-radar / hongguo-radar（榜单这一支）

[`boards-radar/README.md`](boards-radar/README.md) 的标题是「短剧雷达 drama-radar」。说明里写：参考了 [hongguo-radar](https://github.com/2252399314-cyber/hongguo-radar) 的思路，代码重新写过；看板地址曾写为 [https://sentdz.github.io/drama-radar/](https://sentdz.github.io/drama-radar/)。2026-10-13 至 10-16 的历史数据迁移自 hongguo-radar，10-17 起为该项目自己采集。

模块代码中的上游提交是 [`modules/drama-boards/backend/edition.ts`](modules/drama-boards/backend/edition.ts) 的 `EDITION_UPSTREAM_COMMIT = "083b319b1eb7689cd546d31e45a53a0b7a6602f1"`。`docs/duanju-customization.md` 与 `apps/web/public/boards-app/SOURCE.txt` 也引用同一提交。

`boards-radar/` **没有** LICENSE 文件。`SOURCE.txt` 写明：「上游仓库未附带 LICENSE。」本仓库以 MIT 公开时，保留的是 AIHOT 的 `LICENSE` 与 `NOTICE`。这不等于 drama-radar 上游自己带有 MIT，也不等于可以再许可任意第三方内容。榜单原文、示范信源正文归原发布者。

hongguo-radar 自己的许可证和它现在的默认分支，导出时没有再打开其 GitHub 页面核实。

采集 User-Agent 在 `boards-radar/config.toml`：`duanjuradar-boards/0.1 (+https://duanjuradar.com; public ranking research)`，数据源为 `https://hongguoduanju.com`。

2026-11-23 01:30 的更新日志曾写：读取 SentDz/drama-radar 已公开发布的红果短剧官方热播榜分析 JSON，且当时未复制其采集器、解析器或看板前端。随后生产已纳入 `boards-radar/`、`bin/radar-python` 和 `opt/python-runtime/Dockerfile`（更新日志 2026-11-23 14:42、17:35）。`SOURCE.txt`（日期 2026-11-23，数据日期 2026-11-20）里「本站未接入采集脚本」已经落后于后来的改造，不要把它当成现行说明。

### 随仓库分发的字体

[`NOTICE`](NOTICE) 与 [`assets/og-fonts/LICENSE`](assets/og-fonts/LICENSE)：`assets/og-fonts/` 是 Noto Sans SC（Noto Sans CJK SC 的子集，用于 OG 分享图），许可为 SIL Open Font License 1.1。版权行写的是 Adobe / Google Noto 项目的字体版权，不是短剧雷达另加的版权人。依赖库的许可证在未随包提供的 `node_modules/` 中。

## 鸣谢

感谢 [AIHOT](https://github.com/KKKKhazix/AIHOT)（线上原站 [aihot.news](https://aihot.news)）。短剧雷达是在这个开源框架上改出来的行业站。

- 代码以 **MIT** 许可发布。版权声明原文是 **Copyright (c) 2026 数字生命卡兹克**。本仓库原样保留根目录 [`LICENSE`](LICENSE) 和 [`NOTICE`](NOTICE)。使用、复制、修改、再发布时须保留该版权与许可声明。
- [`NOTICE`](NOTICE) 写明：名称 “AIHOT” 和 AIHOT Logo **不**在 MIT 许可范围内，请使用自己的名字和标识。短剧雷达使用自己的站名和图标。
- 页脚署名仍指向框架。`site/site.ts` 中 `footerNote` 为「由 AIHOT 开源框架驱动」，`poweredBy` 为 AIHOT / `https://aihot.news`。
- 短剧雷达在该框架上的修改同样以 MIT 发布。核实记录里没有短剧雷达修改部分的另外法律名称或版权人，这里不另写一个。

也感谢 drama-radar 与 hongguo-radar 在红果短剧公开榜单采集和看板上的先行工作。这一支的上游仓库未附带 LICENSE。上面只说明谱系，不把它们写成 MIT 项目。

## 做了哪些改造

下列各项都能在源码、`site/changelog.json` 或 `docs/duanju-customization.md` 里找到依据。

1. **改成短剧行业站和正式品牌**（2026-11-22）。品牌「短剧雷达」，行业词「短剧」，地址 `https://duanjuradar.com`，联系邮箱 `5290307@qq.com`，MCP 前缀 `duanjuradar`，抓取标识 `DuanjuRadarBot/1.0`。分类和信源按短剧、传媒资讯定制。品牌图标改为深色底金色画幅。页脚保留「由 AIHOT 开源框架驱动」。
2. **精选分数门槛统一为平均分 ≥ 60。** `industry/selection.ts` 中 `thresholds` 为 `T1: 60`、`T1_5: 60`、`T2: 60`，综合媒体与娱乐频道的类别下限也是 60（更新日志 2026-11-24 00:27）。来源核实、质量、安全、去重和时效规则没有放宽。未完成分析或来源未核实的稿，不会只因分数进入精选。
3. **资讯信源调度与漏采修补**（2026-11-23）。拉长综合媒体、娱乐频道的采集间隔；T1 / T1_5 的分析排到队列前面；补上广电总局官网「工作动态」栏目；对无法稳定自动采集的已核实稿做一次人工补录，不保存不允许转载的全文。见 `docs/duanju-customization.md` 以及 `scripts/ops-source-rebalance-20261123.sql`、`scripts/ops-nrta-col114-20261123.sql`、`scripts/ops-ingest-verified-industry-20261123.ts`。这是调度和补录，不是放宽精选门槛。
4. **短剧榜单栏目：从转载 JSON，到嵌入工作区，再到站内原生页面**（更新日志 2026-11-23）。先读 SentDz/drama-radar 已发布的 JSON，再嵌入上传的预构建工作区（`apps/web/public/boards-app/`），同日改为使用本站资讯页布局的原生页面（`modules/drama-boards/`，由 `site/modules/*.ts` 启用）。页面包括总览、官方榜、演员、飙升、潜力、题材、结构、剧库、观察期刊、下载，以及剧集和演员详情。
5. **独立的 Python 3.13 采集环境。** `opt/python-runtime/Dockerfile` 基于 `node:24-trixie-slim` 安装发行版 `python3`。`bin/radar-python` 使用镜像 `duanjuradar-python:3.13`，注释写明不改系统 Python。`docker-compose.prod.yml` 中 worker 镜像为 `duanjuradar-worker:20261123`。日更入口是 `modules/drama-boards/scripts/daily_update.sh`（crontab 窗口 10:25、11:40、14:10、17:00、21:00，Asia/Shanghai，见该脚本与 `modules/drama-boards/OPS.md`）。
6. **独立的期刊编写进程。** `docker-compose.journal-writer.yml` 是一次性的 `journal-writer`，注释禁止随 `up -d` 启动，且不得重建常驻 worker。脚本见 `modules/drama-boards/scripts/run-journal-isolated.sh`、`write-boards-journal.ts`。更新日志 2026-11-25 15:53：「期刊组装改为独立限额进程」。期刊须经回执 `chatJson` 编写并通过 schema 与事实校验才发布，失败则保留上一期。
7. **把 public 里的榜单树同步到 build/client。** `modules/drama-boards/scripts/sync-boards-app-to-client.sh` 将 `apps/web/public/boards-app` 原子同步到 `apps/web/build/client/boards-app`，避免只跑 cron、不重建前端时公开树和实际静态目录脱节。`daily_update.sh` 在采集、发布后调用它。
8. **导航改版。** 更新日志 2026-11-25 15:11：桌面和手机统一为「资讯、日报、榜单、剧库」四个主入口，搜资讯和查剧目分开。对应 `apps/web/app/components/shell/nav.ts`、`TabBar.tsx`、`PhoneBar.tsx`、`Sidebar.tsx`。
9. **分享海报。** 更新日志 2026-11-24：修复 API 内存不足导致的海报失败，并为榜单、短剧详情和观察日/周/月报增加分享海报。`docker-compose.prod.yml` 将 api 内存上限调整为 512m（注释记载 2026-11-24 曾因 satori/libvips 在 192m 下 OOM）。相关代码在 `modules/drama-boards/backend/share-poster.ts`、`share-poster-http.ts`，以及 `packages/backend/src/media/` 下的海报渲染文件。
10. **没有海报时保留条目，不另造图。** `modules/drama-boards/journal-cover-policy.md`（2026-11-25）：发布以文稿和事实为准，不以图片为门槛。源站确认无封面的条目保留且不配图。临时下载失败不得记成「确无封面」。禁止使用生成图或其它剧的封面。`apps/web/public/boards-app/editorial/poster-exceptions.json` 的政策为 `confirmed-no-public-cover-kept-without-poster`，`count` 为 5。各榜「今日已缓存海报」的即时覆盖率以每日更新日志为准，本快照没有再清点线上海报文件。
11. **模型额度脚本在源码里，当前线上数值未再查库。** `scripts/ops-set-analysis-unlimited-permanent-20261125.sql` 把 `llm` / `deepseek` 的 `per_minute`、`per_hour`、`per_day` 改为 `NULL`（注释：永久取消业务上限，`null` 表示没有业务上限）。`modules/drama-boards/OPS.md` 仍写「2026-11-24 00:00 后恢复分钟 5 / 小时 20 / 日 200」，这篇运维笔记可能滞后。导出时没有查询生产数据库，不能把当前线上额度写成已核实事实。
12. **搜索与 AdSense 后台，以及法律页。** 后台路由有 `apps/web/app/routes/admin/search.tsx`、`admin/adsense.tsx`。后端有 `packages/backend/src/admin/search-settings.ts`、`adsense-settings.ts`、`packages/backend/src/site/adsense.ts`：未配置则不提供 `ads.txt`、不注入广告脚本；发布商 ID 须符合 `pub-` 加 16 位数字，不存储任意 HTML/JS。`site/pages/terms.md`、`contact.md` 的版本与生效日期是 2026-11-28；`privacy.md` 为 2026-12-06。隐私说明写明公开页已植入 Google AdSense 代码（即使广告尚未开始展示，该代码仍可能使用 Cookie）、第一方 PV/UV 的口径，以及退出个性化广告的途径，并说明 GA4 默认关闭、仅在后台启用有效衡量 ID 后才在公开页加载官方 gtag.js。使用规则写明公开页已植入该代码，并在审核通过后展示广告。这些页面和后台模块在源码中存在。更新日志没有单独一条「2026-11-28 法律页 / AdSense 后台」公告。是否已在公开页实际展示广告，本快照没有做页面取证。
13. **SEO。** 更新日志 2026-11-23 18:35：开放合格资讯与主题的搜索索引并写入站点地图，理顺日报地址；空页和工具页仍排除。`apps/web/app/lib/seo.ts` 统一 title、canonical、robots、`googleNoindex` 等页面元数据。`site/seo-remediation-plan-20261123.md` 仍在仓库中。`packages/contracts/src/http-policy.ts`、多条 web 路由、`site/public/robots.txt`、`packages/backend/src/publication/sitemap.ts` 在 2026-11-26 至 2026-12-03 有更新。本快照没有逐项回归搜索结果页，因此不在这里编造「2026-12-03 SEO 修复」的条目清单，细节以这些文件为准。
14. **第一方访问统计。** 更新日志 2026-11-23 12:10 / 16:48：资讯阅读次数（PV）；后台统计增加 UV 与独立 IP；用第一方 Cookie 的单向哈希，不展示原始 IP。实现见 `packages/backend/src/site/page-views.ts`、`apps/web/app/components/PageViewTracker.tsx`、`apps/web/app/routes/admin/stats.tsx`。HMAC 密钥只应放在被忽略的 `.env` 中，源码包不含该密钥。

## 添加了哪些功能

相对 AIHOT 框架，本站明显增加或深度改造、并且有源码或更新日志依据的部分：

- 短剧榜单与剧库：红果官方四榜、飙升、潜力、题材、结构、演员、下载，由站内原生页面渲染。
- 《短剧观察》期刊（日报、到期周报、月报），保留「看点」「为什么选它」「一句话短评」。独立 journal-writer；校验失败不覆盖上一期。
- 日更采集管线：隔离的 Python 3.13、`daily_update.sh`、海报缓存（`cache_posters.py`）、覆盖报告，以及 public 到 client 的同步。
- 榜单、期刊和资讯的分享海报。
- 导航四个主入口：资讯、日报、榜单、剧库。
- 第一方 PV、UV、独立 IP 统计和后台统计页。
- 搜索引擎站长验证与搜索设置后台（`site/site.ts` 的注释写明可在后台填写，不必改代码发布）。
- AdSense 配置后台，以及 2026-11-28 的使用规则和联系页、2026-12-06 的隐私说明。
- Google Analytics（GA4）后台开关（`/admin/ga4`），默认关闭。公开页只在启用且衡量 ID 有效时加载官方 gtag.js；后台页不加载。第一方 PV/UV 不变。
- 运营脚本：信源再平衡、精选门槛只读检查、额度变更 SQL 等，在 `scripts/ops-*`。

## 许可

- 本仓库以 **MIT** 发布。请保留 [`LICENSE`](LICENSE) 中的版权行 `Copyright (c) 2026 数字生命卡兹克` 和许可声明。软件按「原样」提供，无担保。
- 短剧雷达的修改同样以 MIT 发布。不另加版权人。
- 「AIHOT」这个名称和 AIHOT 的 Logo 不在 MIT 许可范围内。见 [`NOTICE`](NOTICE)。
- `assets/og-fonts/` 使用 SIL OFL 1.1，见 `assets/og-fonts/LICENSE`。
- `boards-radar/` 没有 LICENSE。不要把 drama-radar 上游写成已经采用 MIT。
- `industry/sources.json` 里的示范信源内容归原发布者所有。默认只展示摘要和原文链接。

Node.js 版本要求见根目录 `package.json` 的 `engines`（`>=24.22.1`）。更细的框架用法、部署示例和定制步骤在 `docs/` 与 [`README.zh-framework.md`](README.zh-framework.md)。那些文档里若出现「尚未部署」或更早的法律页表述，以本页和 `site/pages/` 为准（使用规则与联系页为 2026-11-28，隐私说明为 2026-12-06）。
