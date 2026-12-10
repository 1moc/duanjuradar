# 短剧行业定制说明

本工作副本按 `AGENTS.md` 与 `docs/customize.md`，把默认的 AI 示例站改成中文「短剧行业」热点追踪站。关注的是短剧与传媒产业资讯（政策监管、平台动态、制作发行、商业化、行业媒体热点），不是追剧推荐或单纯剧集榜单。

基准版本：公开仓库 [KKKKhazix/AIHOT](https://github.com/KKKKhazix/AIHOT) 的 `main` 分支，提交 `aec61a4cca18ff1521f4d32040ba5ee1750d9017`（提交时间 2026-11-22T10:17:09Z，对应北京时间 2026-11-22 18:17），来源归档 `https://github.com/KKKKhazix/AIHOT/archive/refs/heads/main.tar.gz`。未使用仓库登录凭据，也未向远端推送、开 PR、合并或部署。

## 已落实的决定

- 正式品牌「短剧雷达」（`SITE.name`、`homeTitle`、`organization.name`）。行业词仍为「短剧」。
- 公开联系邮箱 `5290307@qq.com`（`SITE.contactEmail`，并写入使用规则与隐私说明）。
- 正式域名 `https://duanjuradar.com`（不要带 www）。`www.duanjuradar.com` 由反向代理永久跳转到主域名。本机开发与测试仍用 `SITE.defaultUrl` / `SITE_URL=http://localhost:3000`。
- 目标服务器 `154.94.224.207`，独立项目部署（见 [短剧站部署准备](duanju-deploy.md)）。**尚未远程写入。**
- MCP 前缀 `duanjuradar`，抓取标识 `DuanjuRadarBot/1.0`。上线前已按正式品牌确定；公开接入后不要再改前缀。
- 保留已写入的综合媒体（界面、钛媒体、FT中文网）和娱乐频道（新浪娱乐·热点）示范信源，不上线就删除。上线后仍可在后台为它们设置「信源类别」；本站分数门槛已统一为平均分 ≥ 60，类别不再把分数线抬高。
- 采集与模型步骤使用 DeepSeek：`LLM_MODEL=deepseek-flash`，`LLM_BASE_URL=https://api.deepseek.com`，`LLM_EXTRA_JSON={"thinking":{"type":"disabled"}}`。取值已对照官方文档，见下方「官方文档」。API 密钥在服务器写入，不放进仓库。
- 使用规则与隐私说明已按当前实际情况改写（生效日期 2026-11-22），覆盖真实处理范围、联系与删除申诉、外链及版权与模型风险；写明目前不投放广告，并预先说明若将来启用 Google 广告时的披露与 CMP 要求。未填写未披露的法人名称，不保证通过广告审核。
- 分类：政策监管、平台动态、制作发行、商业化、行业动态、解读、观点。网址里的 `key`（`policy`、`platform`、`production`、`business`、`industry`、`analysis`、`opinion`）一旦上线就不要再改。
- 报头计数按「政策发布」计「N 项政策」。本站精选分数门槛已统一为平均分 ≥ 60（含 60；T1 / T1_5 / T2 与信源类别下限相同），评分标准本身未改。
- 品牌图标已换成深色底、金色画幅标记，不再使用 AIHOT 的青色星标；页脚仍可保留「由 AIHOT 开源框架驱动」的署名。

## 本次核实过、已写入 `industry/sources.json` 的信源

只收录本次用公开 HTTP 请求实际拿到内容、且不需要额外密钥的来源。全文展示默认关闭，只保留摘要和原文链接。

| 信源 | 类型 | 分级 | 核查结果（2026-11-22，北京时间） |
|---|---|---|---|
| 国家广播电视总局（法规规章、公告公示、政策解读） | `web_list`，读官网首页栏目 | T1 | 首页静态 HTML 中有列表和日期；栏目页本身由脚本加载，未配置 Jina，故不用栏目页 |
| 国家广播电视总局（总局要闻） | `web_list`，`li.zjywlist` | T1 | 首页 HTML 中有该列表；列表项常无日期，配置了有限次详情页补齐（`meta[name=PubDate]`） |
| 国家互联网信息办公室（通知公告） | `web_list`，`.notice-list li` | T1 | 官网首页通知公告列表在静态 HTML 中，标题可用 |
| 界面新闻 | RSS `https://a.jiemian.com/index.php?m=article&a=rss` | T2 | 200，RSS |
| 钛媒体 | RSS `https://www.tmtpost.com/feed` | T2 | 200，RSS |
| FT中文网 · 新闻 | RSS `https://www.ftchinese.com/rss/news` | T2 | 200，RSS |
| 新浪娱乐 · 热点 | RSS `https://rss.sina.com.cn/ent/hot_ent.xml` | T2 | 200，RSS；娱乐频道杂质较多，建议在后台把类别设为「娱乐频道」 |
| Variety · TV / Streaming / China | RSS | T2 | 均为 200，RSS |
| Deadline · TV / International | RSS | T2 | 均为 200，RSS |
| The Hollywood Reporter · TV News | RSS | T2 | 200，RSS |

综合媒体（界面、钛媒体、FT中文网）和娱乐频道（新浪娱乐）**已决定保留**，列在示范信源中。它们不会在首次导入时自动带上 `selection_class`（种子脚本不支持该字段）。上线后请在后台把它们分别标成「综合媒体」或「娱乐频道」，以便抬高精选门槛。预筛提示词会拦明显的八卦、剧评和追剧推荐，但综合源仍会先收再筛。

## 未写入示范信源、需要你决定或另配授权的来源

下面这些没有写成“已经接好”的信源。有的是页面结构不适合当前采集器，有的需要付费密钥，有的这次请求失败或内容对不上。

- **国家新闻出版署「通知公示」**：列表页可打开，但标题由页面脚本写入，无渲染时标题为空，不宜直接做 `web_list`。若要收，需配置 Jina Reader（`JINA_API_KEY`，按次计费）或改用可解析的接口。
- **广电总局、网信办的栏目页本身**：多为脚本加载，未配置 Jina 时当前采集器拿不到条目。
- **微信公众号行业媒体**（如传媒内参、广电时评、影视产业观察类账号）：需要极致了（Dajiala）密钥和预算，本次未配置，故未添加 `mp_account`。
- **X 账号**：需要 SocialData 密钥，未添加。
- **澎湃、第一财经、人民网、新华网、36氪、虎嗅等**：本次未找到可用的公开 RSS，或返回了错误页、登录墙、空Feed，未收录。
- **中国网络视听协会、艺恩、骨朵等行业站点**：本次请求失败或没有可用订阅，未收录。
- **中新网即时新闻等过宽综合源**：能打开，但噪音太大，默认不收。


## 正式域名与部署配置（已指定目标机，尚未远程写入）

已确认：

| 项 | 值 |
|---|---|
| 主域名 / canonical | `https://duanjuradar.com` |
| `SITE_URL`（生产） | `https://duanjuradar.com` |
| www | `https://www.duanjuradar.com` 永久跳转到 `https://duanjuradar.com`（含路径和查询） |
| 目标服务器 | `154.94.224.207`（与现有站点共用机器，但必须是独立项目） |
| 建议代码目录 | `/opt/duanjuradar` |
| Compose 项目 / 镜像 | `duanjuradar` / `duanjuradar-app` |
| 建议宿主端口 | `127.0.0.1:13000`（须现网确认空闲；不得占用 3000、3001） |
| 反向代理 | 宝塔 Nginx 独立 vhost；**不要**在此机启动 Caddy 占用 80/443 |
| 本机试用 | `SITE_URL=http://localhost:3000`（`defaultUrl` 保持这个兜底） |

完整清单、隔离表和上线顺序见 [短剧站部署准备](duanju-deploy.md)。历史记录里 AI洞察占用 `127.0.0.1:3000`、搜短剧占用 `127.0.0.1:3001`，不是今日实时探查，上线前需再核对。

落地位置：

- `.env.example`、`deploy/env.production.example`：正式站注释与生产模板，不含真实密钥。
- `docker-compose.prod.yml`：独立项目名、独立数据库、只绑定 `127.0.0.1:13000`。
- `deploy/duanjuradar.com.nginx.conf`：www / 80 跳转与反代。
- `deploy/Caddyfile` 仅留给没有 Nginx 的空白机器，本目标机不要用。

在现网端口、目录和证书核对完成前，不要远程写入。不要读取或复制其它项目的 `.env`。

## 官方文档（本轮查阅，不是凭记忆）

DeepSeek：

- 首次调用与模型名 `deepseek-flash`、OpenAI 兼容 BASE URL `https://api.deepseek.com`：https://api-docs.deepseek.com/
- 模型与定价表（同样列出 `deepseek-flash` 与上述 BASE URL；思考模式默认可关）：https://api-docs.deepseek.com/quick_start/pricing/
- Chat Completions 中 `model` 枚举含 `deepseek-flash`，`thinking.type` 为 `enabled` 或 `disabled`：https://api-docs.deepseek.com/api/create-chat-completion/
- 思考模式说明，官方开关为 `{"thinking": {"type": "enabled/disabled"}}`，默认开启：https://api-docs.deepseek.com/guides/thinking_mode/
- 官方 curl 示例路径为 `https://api.deepseek.com/chat/completions`（不是 `/v1/chat/completions`）。本仓库把 `LLM_BASE_URL` 再拼上 `/chat/completions`，因此环境变量应写成 `https://api.deepseek.com`。

Google 发布商 / AdSense 政策（用于撰写隐私与条款；本站目前不投放广告）：

- 与隐私保护有关的信息披露：https://support.google.com/publisherpolicies/answer/10437794?hl=zh-Hans
- 针对个性化广告更新网站或政策：https://support.google.com/adsense/answer/140377?hl=zh-Hans
- Google 发布商政策总述：https://support.google.com/adsense/answer/10502938
- Google 如何利用从使用其服务的网站和应用中收集的信息：https://policies.google.com/technologies/partner-sites?hl=zh-Hans
- EU user consent policy：https://www.google.com/about/company/user-consent-policy/
- 该政策的说明：https://www.google.com/about/company/user-consent-policy-help/
- 在欧洲经济区、英国和瑞士投放广告的同意管理（认证 CMP）要求：https://support.google.com/adsense/answer/13554116
- Google CMP 如何工作：https://support.google.com/adsense/answer/16918505
- 广告设置：https://adssettings.google.com/?hl=zh-Hans
- 我的广告中心：https://myadcenter.google.com

## 还需要你本人决定或后续完成的事

下列事项**已经落实，不再作为待决定**：站名「短剧雷达」、域名 `https://duanjuradar.com`（www 跳转主域名）、联系邮箱 `5290307@qq.com`、保留综合媒体与娱乐频道示范信源、DeepSeek 模型配置（密钥除外）、使用规则与隐私说明（在未披露法人名称的前提下）。

仍待完成或需你决定的：

1. 依法需要时再公示的运营主体全称、ICP / 公安备案号、关于页作者与二维码。
2. 是否另外增加公众号、X、或需要 Jina 才能采集的官方栏目（综合媒体和娱乐源已决定保留）。
3. 「什么算重要、什么是噪声」的标定：用 `industry/gold.example.jsonl` 的格式标注 100–200 条，跑 `scripts/eval-selection.ts` 后再改门槛或评分提示词。
4. 在服务器写入 `LLM_API_KEY` 等密钥，以及是否打开采集与模型调用安全阀（开发环境默认关闭）。不要从其它项目拷贝整份 `.env`。
5. 上线后在后台为综合媒体、娱乐频道信源设置「信源类别」。
6. 现网只读核对端口、目录、DNS 与证书后，再做独立项目的远程部署（本次仍未写入服务器）。
7. 若日后启用广告：先更新隐私说明、部署适用的认证 CMP（向欧洲经济区、英国或瑞士用户投放个性化广告时），再接入广告代码；本页披露不保证通过审核。
8. Google Analytics（GA4）在后台「分析设置」（`/admin/ga4`）填写衡量 ID 并开关，默认关闭，源码不写死 ID。隐私说明 2026-12-06 有一段对应披露。启用前请自行确认是否还需要同意管理。

在本机跑通三项检查，不代表信源在生产环境里已经抓成功，也不代表精选口味已经校准，更不代表已部署到服务器。

## 短剧榜单（2026-11-23，版本 radar-boards-20261123）

在桌面侧栏「内容」与「更多」之间新增模块分区「短剧榜单」，手机底栏在「我的」之前增加「榜单」标签。这是站点功能，不是指向 GitHub 的链接，也不把仓库列表当作榜单。

### 上游与许可

- 仓库：https://github.com/SentDz/drama-radar
- 基准提交：`1afa4a7034ec`（2026-11-22，说明为 `data: 2026-11-22`）
- 许可：仓库没有 LICENSE，GitHub 许可证字段为空。因此本站**没有复制**其采集器、解析器、看板前端或样式，只读取该项目已经公开发布、并允许跨域访问的 GitHub Pages 分析 JSON。
- 发布页：https://sentdz.github.io/drama-radar/
- 上游 README 写明：数据仅用于研究和内部分析，转载或商用前请自行确认平台条款。页面和接口都会展示来源、本站读取时间和上述说明。原始榜单来自红果短剧官网公开页面；本栏目不自行抓取红果，也不申请付费 API。

### 集成方式与功能范围

原生于 `modules/drama-boards/`（`@aihot/drama-boards`），按框架模块插口接入，没有改引擎插口，也没有替换原站资讯、筛选、后台或 MCP。

- 接口：`GET /api/drama-boards/{overview,lists,movers,potential,tags}`。上游失败或空数据时仍返回 HTTP 200，正文 `ok: false` 或 `empty: true`，供页面展示真实错误态/空态，不编造排名。
- 页面：`/boards`（总览）、`/boards/lists`（四个官方榜完整排名）、`/boards/movers`（飙升）、`/boards/potential`（潜力新剧）、`/boards/tags`（题材冷热）。
- 读取地址默认 `https://sentdz.github.io/drama-radar`，可用环境变量 `DRAMA_BOARDS_SOURCE_URL` 覆盖。API 进程用 `guardedFetch` 拉取，缓存约 15 分钟（失败缓存约 1 分钟），不把上游 JSON 提交进 git。
- 不新增 MCP 工具，避免扩大契约。（2026-12-10 起见文末「Agent 接入里的短剧榜单」：只读已发布快照，不新开采集。）未增加 worker/cron：按需读取并缓存即可。

若生产环境无法访问 `sentdz.github.io`，应停止并报告，而不是改去抓取红果官网或移植上游分析代码。

## 短剧榜单替换与首页热点调度（2026-11-23，版本 radar-edition-20261123）

导航位置不变：桌面侧栏仍在「内容」与「更多」之间，手机底栏仍在「我的」之前。默认页面不再以 GitHub Pages JSON 为界面，改为嵌入运营者 2026-11-23 上传的 drama-radar 本地修改版预构建工作区（`apps/web/public/boards-app/`，由 web 进程按文件流式输出，避免 API 进程把大文件缓存进内存）。

- 页面：`/boards` 总览面板、`/boards/lists` 官方榜、`/boards/actors` 演员榜、`/boards/movers` 飙升、`/boards/potential` 潜力新剧、`/boards/tags` 题材、`/boards/structure` 内容结构、`/boards/library` 剧集库、`/boards/journal` 观察期刊、`/boards/downloads` 数据下载。嵌入时隐藏工作区自带侧栏，避免双导航。
- 捆绑数据截至 **2026-11-20**，生成于 2026-11-21 14:48:14（北京时间）。这比此前线上读取的 Pages JSON（2026-11-22）更早两天；按运营者要求使用上传版本，不混合两套数据，也不在本站对红果短剧做采集。
- 该修改版声明基于上游提交 `083b319b1eb7689cd546d31e45a53a0b7a6602f1`。上游仍无 LICENSE。授权范围是运营者把该修改版用于本站栏目，不等于可再许可任意第三方内容。
- 可选接口 `GET /api/drama-boards/*` 仍可读取已发布的 Pages JSON，但不是默认页面数据。
- 静态入口 `/boards-app/` 在 `robots.txt` 中禁止收录，以免与栏目页重复。

### 首页没有热点的根因（生产库实测，不是只改文案）

2026-11-23 上午只读核对生产库时：13 个信源采集健康，约 249 篇近 48 小时文章；当日 `llm` 回执次数已达每日 80 次上限（最后一次约 2026-11-23 03:50:36 CST）。其中绝大多数是对界面新闻、新浪娱乐热点等泛财经/八卦条目的预筛，判断为不相关是对的。与此同时，广电总局、网信办已经入库且正文完整的短剧行业稿（例如微短剧论坛、微短剧精品创作传播计划公示、《微短剧发展管理办法》）没有进入模型。精选为 0、热点为 0，是因为队列只按「当天/历史」排序，一般媒体洪流占满额度，而不是精选门槛过高这一个原因。当时唯一通过预筛的「可灵AI融资」得分 58，未达综合媒体有效门槛，所以即使分析完也不会进首页精选。

本次因此：

- **没有**降低精选门槛，**没有**把精选伪装成全部。当日诊断时每日模型限额仍是 80 次；之后运营者将 `llm`/`deepseek` 的每日上限永久改为 200，分钟 5、小时 20 不变。该每日上限按回执 `started_at > now() - interval '1 day'` 的滚动 24 小时窗口计算，不是北京时间日历日午夜重置。
- 分析/抽取队列让当天的 T1、T1_5 信源排在其他当天任务前面；当天的综合媒体/行业稿（T2）再排在首次导入时已算作历史稿的官方积压前面，这样旧的官方历史稿不会继续挤掉当日可核实的行业事件。历史官方稿仍优先于其他历史稿，且仍按历史稿处理（不创建新事件、精选门槛不变）。
- 2026-11-23 信源核查：近 48–72 小时可核实的短剧行业新报道（如 11 月 22 日京报网/每经网转载的红果治理公告）不在现有 13 源中；总局 11 月 6 日《新一轮微短剧专项治理》因官网首页「工作动态」(col114) 未纳入 `allowUrlPrefixes` 而漏抓。已用可回退 SQL 把 col114 补进 `web-nrta-policy`，下次采集安排在已排队的官方分析窗口之后。未降低精选门槛，未改历史稿规则，未接入公众号或无公开 RSS 的行业站。
- `industry/sources.json` 与可回退 SQL（`scripts/ops-source-rebalance-20261123.sql`）拉长界面新闻、新浪娱乐热点和好莱坞电视/流媒体频道的采集间隔，仍保留这些综合媒体与娱乐频道；官方源与钛媒体间隔不变。已在库中的信源行不会因编辑 JSON 自动更新，生产环境必须跑上述 SQL。不批量删除历史文章。
- 未新增未验证信源，未接入付费采集或受限页面。
- DeepSeek Flash 官方公开价格（https://api-docs.deepseek.com/quick_start/pricing/ ，2026-11-23 查阅）写入回执估算，`cost_basis=estimated`。未知模型仍记 `null`，不记 0。表内只编码周一至周五 UTC 高峰时段；中国法定节假日应为低峰但未内置日历，假期可能高估而不是当成免费。


## 2026-11-23 核实行业稿漏报的补录（radar-edition-20261123d）

首页没有热点的直接原因之一，是现有 13 个自动信源没有覆盖近 24 小时已核实的短剧行业报道。本轮在公开标准页面上核查了京报网、每经网、河南日报网：

- 每经「影视界」栏目（https://www.nbd.com.cn/columns/2261/）是可用的 HTML 列表，内容偏影视综，最近条目也不包含 11 月 22 日红果治理快讯；该快讯在高噪声的「首发快讯」栏目。每经「新文化」子域 `movie.nbd.com.cn` 在本环境 TLS 握手失败，不能作为稳定采集目标。未把「首发快讯」或整站要闻加成自动源（噪声和额度风险与此前界面/新浪问题同类）。
- 京报网该稿在 `news.bjd.com.cn` 综合新闻，而不是一个可稳定、少噪声的短剧/传媒栏目。「艺绽」文化频道（https://www.bjd.com.cn/jbw/culture/）当天列表没有该稿，也没有「短剧」条目。
- 河南日报该稿在「要闻」，不是短剧专栏。要闻列表过宽，不宜作为自动源。

因此本轮**没有新增自动采集源**。三篇已核实正文的文章通过框架支持的 `external` + `upsertMaterial`（与 `POST /api/ingest/items` 同一入库入口）做**一次人工补录**，信源 id 为 `external-manual-verified-20261123`，参与方式 `editorial`，站点全文和转载全文均关闭，只保留标题、原文时间、出处和原文链接，`body_status=none`，不抓取、不存储全文（每经网与河南日报网版权声明禁止未经授权转载、摘编或镜像）。采集方式标记为 `first-import`；按现有 48 小时规则，这三篇在补录时均未超过发现与发表间隔，**不是** historical，不会被改成“非历史”标签，也不手造精选或热度。

可回退脚本：`scripts/ops-ingest-verified-industry-20261123.ts`（及对应 `.rollback.sql`）。已排队的历史官方分析任务可用 `scripts/ops-retune-historical-priority-20261123.sql` 把优先级从 1 调到 -1，不改 11:41 的重试时间。

## Agent 接入里的短剧榜单（2026-12-10）

2026-11-23 写过「不新增 MCP 工具」。从这一版起，`/agent` 的 MCP、RSS、REST API 三个页签都能读已经发布的短剧榜单快照。仍然不新开采集，不改定时任务，也不把榜单写进 `/openapi-v1.json`。

- MCP 增加一个工具 `duanjuradar_get_boards`（工具数从 7 变为 8）。参数：`platform`（默认 hongguo）、`list`、抖音 `topic`、西饭 `genre`、`limit`（1–30，默认 10）。红果四个热播榜和抖音热剧榜、新剧榜保留官方名次；抖音推荐榜、专题榜以及河马、西饭按来源顺序，不输出名次。缺失指标保持缺失，不写成 0。不返回会过期的抖音封面链接。
- RSS 增加 `/feed/boards.xml`。每个平台每个榜单每天一条，正文列前 10 部。guid 是平台、榜单和数据日期，新的一天才是新条目。不排名的榜在正文里注明按来源顺序。
- API 页签的「接口一览」列出已有的 `GET /api/drama-boards/lists` 及其 `board`、`list`、`topic`、`col`、`genre` 参数，作为一组「短剧榜单」。不另造 `/api/v1` 榜单 JSON。
- 模块 ability 还会带出 Markdown 地址 `/api/v1/agent/boards`。引擎这条地址不接受查询参数，所以它只返回默认的红果热播榜前 10 部。换平台用 MCP 参数，或用 `/api/drama-boards/lists`。这份地址没有写进 `openapi-v1.json`：那份文档只描述 `/api/v1`，而榜单 JSON 的失败形态（HTTP 200 且 `ok: false`）也和 v1 不同。
