# 短剧站部署准备（独立站点，尚未远程写入）

目标服务器：`154.94.224.207`。正式地址：`https://duanjuradar.com`（`www.duanjuradar.com` 跳转主域名）。

本文只准备本机产物和上线步骤，**不要在确认现网空闲端口、目录和证书之前对服务器做写入**。本页依据的现网端口与路径来自 2026-11-18/19 的历史部署记录，不是今日实时探查。

## 独立性（不得复用现有项目）

同一台机器上已有 AI洞察（`/opt/aigazz`，Compose 项目名 `aigazz`，历史记录中网页发布在 `127.0.0.1:3000`）和搜短剧（历史记录中宿主 `127.0.0.1:3001` 为其 Next 进程）。本站全部使用自己的名字、目录、库和端口。

| 项 | 本站（duanjuradar） | 不得使用 |
|---|---|---|
| 代码目录 | `/opt/duanjuradar` | `/opt/aigazz` 及搜短剧目录 |
| Compose 项目名 | `duanjuradar`（写在 `docker-compose.prod.yml` 的 `name`） | `aigazz`、`aihot` |
| 镜像名 | `duanjuradar-app` | `aigazz-app`、`aihot-app` |
| 容器名 | `duanjuradar-web-1` 等（由项目名生成） | `aigazz-*` |
| 数据卷 | `duanjuradar_db`、`duanjuradar_data` | `aigazz_*` 及其它站的卷 |
| Postgres（仅 Compose 内网） | 用户/库名 `duanjuradar`，不向宿主发布端口 | 用户/库名 `aihot`，或连到其它站的库 |
| 宿主端口 | 建议 `127.0.0.1:13000` → 容器 3000 | `3000`（AI洞察）、`3001`（搜短剧） |
| 反向代理 | 宝塔 Nginx 独立 vhost（`deploy/duanjuradar.com.nginx.conf`） | 改现有 vhost；不要启动 Caddy 占用 80/443 |
| 备份目录 | 建议 `/www/backup-duanjuradar/` | 写入其它站的备份目录或数据盘 |
| 环境文件 | 只在 `/opt/duanjuradar/.env` 现场生成 | 复制 `/opt/aigazz/.env` 或其它站的密钥文件 |

## 本机已准备的文件

- [`docker-compose.prod.yml`](../docker-compose.prod.yml)：独立项目名、独立数据库、只绑定 `127.0.0.1:${PORT:-13000}`，没有 Caddy。
- [`deploy/duanjuradar.com.nginx.conf`](../deploy/duanjuradar.com.nginx.conf)：80 与 www 均 301 到 `https://duanjuradar.com`，443 反代 `127.0.0.1:13000`，并带上登录所需的 `X-Forwarded-Proto`。
- [`deploy/env.production.example`](../deploy/env.production.example)：生产环境变量模板，不含真实密钥。
- [`deploy/Caddyfile`](../deploy/Caddyfile)：仅供没有宝塔/Nginx 的空白机器；**本目标机不要用**。

本机开发与测试仍用根目录 `docker-compose.yml`（项目名 `aihot`）和 `SITE_URL=http://localhost:3000`，不要拿生产域名去跑测试。

## 建议上线顺序（仍须先做现网只读核对）

1. 只读确认：`13000` 未被占用；`/opt/duanjuradar` 不存在或为空；没有同名 Compose 项目或卷；DNS 的 `duanjuradar.com` 与 `www` 已指向 `154.94.224.207`。若 13000 已被占用，另选未被 3000/3001 占用的本机端口，并同步改 `.env` 的 `PORT` 和 Nginx 里的 `proxy_pass`。
2. 在服务器创建 `/opt/duanjuradar`，放入本站源码（不要放进 `/opt/aigazz`）。
3. 复制 `deploy/env.production.example` 为 `.env`，在服务器上生成 `ADMIN_PASSWORD`、`SESSION_SECRET`、`IMG_PROXY_SIGN_SECRET`、`POSTGRES_PASSWORD`。`SITE_URL` 必须是 `https://duanjuradar.com`。DeepSeek / `LLM_*` 若已有指定的安全配置，核实后再写入本站 `.env`，不要从其它项目目录直接拷贝整个环境文件。
4. 在宝塔为 `duanjuradar.com`（含 www）申请证书，按 Nginx 模板增加独立站点，站点根目录可用 `/www/wwwroot/duanjuradar.com` 只给 ACME，不要指向其它站的根。先 `nginx -t` 再重载。
5. 在 `/opt/duanjuradar` 执行：`docker compose -f docker-compose.prod.yml --env-file .env up -d --build`。第一次会跑迁移并导入示范信源。
6. 本机或服务器上用 `node scripts/smoke.ts --base https://duanjuradar.com` 做冒烟（DNS 与证书生效后）。

在第 1 步的现网核对完成前，不要执行第 2 步及之后的写入。

## 现网状态与更新部署（2026-11-23）

站点已于 2026-11-22 以独立项目 `duanjuradar` 部署在 `154.94.224.207` 的 `/opt/duanjuradar`，对外地址 `https://duanjuradar.com`。首发标识为 `radar-final-20261122`。生产树采用官方镜像 `node:24-trixie-slim` / `postgres:17-alpine`，把 `/opt/duanjuradar` bind-mount 到容器 `/app`，**不要在服务器上执行镜像构建**，不要改写 `/opt/aigazz` 或搜短剧。

此前功能更新版本标识：`radar-boards-20261123`。当前功能更新版本标识：`radar-edition-20261123`。更新时：

1. 备份本站生产树（保留 `.env`、数据库卷、证书、预算和采集阀门；不要用示例 `.env` 覆盖现网 `.env`）。
2. 在本机工作副本完成 `npm run typecheck`、`npm test`、`npm run build -w @aihot/web` 和 `node scripts/smoke.ts` 后，把预构建源码同步到 `/opt/duanjuradar`，排除 `.env` 与数据库数据。
3. 只把现网 `.env` 中的 `AIHOT_RELEASE` 改为 `radar-edition-20261123e`，需要时增加可选的 `DRAMA_BOARDS_SOURCE_URL`；不要打印或打包密钥。
4. 只重启实际变化的本站服务：本栏目只需 `api` 与 `web`（`--no-build --no-deps --force-recreate`）。不要并发占用小内存机器，不要重启 aigazz 或搜短剧，不要跑 `docker system prune`。
5. 上线验收：侧栏「内容 → 短剧榜单 → 更多」、栏目真实内容或真实空态/错误态、手机底栏「榜单」、新旧站健康、MCP 与 `node scripts/smoke.ts --base https://duanjuradar.com`。

现网生产 compose 即服务器 `/opt/duanjuradar/docker-compose.prod.yml`（官方镜像 + bind-mount + 内存上限）。仓库内该文件应与现网一致，避免再次把“在服务器构建镜像”的草稿覆盖上去。


### radar-edition-20261123 额外步骤

本次同时改了 worker 内的分析队列优先级，以及生产库信源采集间隔。备份后同步预构建树（排除 `.env`），执行可回退 SQL `scripts/ops-source-rebalance-20261123.sql`（不删历史稿），再**依次**重启本站 `worker`、`api`、`web`（`--no-build --no-deps --force-recreate`，不要并发）。不要改数据库容器、不要改预算上限、不要覆盖 `.env` 中的密钥和阀门（`COLLECT_ENABLED` / `MODEL_CALLS_ENABLED` 保持现网值）。回滚信源间隔用 `scripts/ops-source-rebalance-20261123.rollback.sql`，回滚代码用备份树。

### 同步生产树时不要误排除榜单静态数据

`rsync --exclude data` 会排除路径中任何名为 `data` 的目录，包括 `apps/web/public/boards-app/data` 和 `apps/web/build/client/boards-app/data`。生产树若有顶层数据目录，应只排除根上的 `/data`。漏掉该目录时，工作区的分析 JSON 会 404。

