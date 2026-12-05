import { useLoaderData, useLocation } from "react-router";
import { useMemo, useState } from "react";
import { SEO_KEYWORDS, SITE } from "@aihot/site";
import { apiGet, cachedPage, pageHeaders } from "@aihot/web/lib/api.server";
import { pageReuse } from "@aihot/web/lib/page-reuse";
import { breadcrumbLd, listPath, pageMeta, webPageLd } from "@aihot/web/lib/seo";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import type { Screen } from "@aihot/web/components/shell/screens";
import { redirect } from "react-router";
import { formatDelta, formatHeat } from "./format.ts";
import {
  BoardDateLine, DataNote, EditionHead, FailureState, padRank, Subnav, Switcher, VacantState, errorPayload, isFailure, type Failure,
} from "./ui.tsx";
import { SharePosterButton, SharePosterActions } from "./share-poster.tsx";

export const handle: Screen = { tab: "/boards", name: "红果榜单" };
export { pageHeaders as headers };
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

type Board = {
  id: string;
  label: string;
  date: string | null;
  prev_date: string | null;
  rows: Array<{
    id: string; rank?: number; title: string; heat?: number | null; delta?: number | null;
    badge?: string | null; is_new?: boolean; tags?: string[]; days_on?: number; fav?: number | null; cover?: string | null; like?: number;
    play_vv?: number | null; episodes?: number | null;
  }>;
  list?: "hot" | "new" | "suggest" | "topic";
  ranked?: boolean;
  topic?: string | null;
  topicIndex?: number | null;
  topics?: Array<{ name: string; count: number; index: number }>;
  dropped: Array<{ id?: string; last_rank?: number; title: string }>;
  summary: { count: number; new_entries?: number; dropped?: number };
};

type ListsOk = {
  ok: true;
  platform?: "douyin";
  fetchedAt: string;
  sourceUrl: string;
  date: string | null;
  prev_date: string | null;
  board: Board;
  boardIds: Array<{ id: string; label: string; count: number }>;
  empty: boolean;
};

type Lists = ListsOk | Failure;

export async function loader({ request, params }: { request: Request; params: { boardId?: string } }) {
  const url = new URL(request.url);
  const queried = url.searchParams.get("board");
  if (queried && !params.boardId) return redirect(`/boards/lists/${encodeURIComponent(queried)}`);
  const board = params.boardId || queried || "hot";
  const list = url.searchParams.get("list") || "";
  const topic = url.searchParams.get("topic") || "";
  const index = url.searchParams.get("i") || "";
  const query = new URLSearchParams({ board });
  if (list) query.set("list", list);
  if (list === "topic" && topic) query.set("topic", topic);
  if (list === "topic" && !topic && index) query.set("i", index);
  const data = await apiGet<Lists>(`/api/drama-boards/lists?${query}`, { signal: request.signal }).catch(errorPayload);
  return cachedPage(60, data);
}

export function meta({ loaderData }: { loaderData?: Lists }) {
  const douyin = loaderData && !isFailure(loaderData) && loaderData.platform === "douyin";
  const label = loaderData && !isFailure(loaderData) ? loaderData.board.label : "红果榜单";
  const date = loaderData && !isFailure(loaderData) ? loaderData.date : null;
  const boardId = loaderData && !isFailure(loaderData) ? loaderData.board.id : "hot";
  const list = douyin ? loaderData.board.list ?? "hot" : null;
  const path = douyin
    ? listPath("/boards/lists/douyin", {
        list: list === "hot" ? null : list,
        topic: list === "topic" && loaderData.board.topic ? loaderData.board.topic : null,
        i: list === "topic" && !loaderData.board.topic && loaderData.board.topicIndex != null ? loaderData.board.topicIndex : null,
      })
    : boardId === "hot" && !loaderData ? "/boards/lists" : `/boards/lists/${boardId}`;
  const description = douyin
    ? list === "suggest"
      ? `${label}来自官方「抖音短剧榜」为你推荐的公开快照，按返回顺序，不编排名。不是全平台剧库，也不是实时榜。`
      : list === "topic"
        ? `${label}来自官方「抖音短剧榜」专题的公开快照，专题名和剧目顺序都以接口返回为准。不是全平台剧库，也不是实时榜。`
        : list === "new"
          ? `${label}来自官方「抖音短剧榜」H5 游客接口的公开快照，最新固定 4 部。不是全平台剧库，也不是实时榜。`
          : `${label}来自官方「抖音短剧榜」H5 游客接口的公开快照，最热固定 7 部。不是全平台剧库，也不是实时榜。`
    : date ? `${label}的已发布完整排名（短剧排行榜），数据日期 ${date}。不是实时排行。` : "红果短剧官方热播榜（短剧排行榜）的已发布完整排名。不是实时排行。";
  return pageMeta({
    title: `${label} · 短剧榜单`,
    description,
    path,
    keywords: SEO_KEYWORDS.lists,
    jsonLd: [
      webPageLd({
        path,
        name: `${label} · 短剧榜单`,
        description,
        keywords: SEO_KEYWORDS.lists,
        type: "CollectionPage",
      }),
      breadcrumbLd([{ name: SITE.name, path: "/" }, { name: "短剧榜单", path: "/boards" }, { name: label, path }]),
    ],
  });
}

export default function BoardsListsPage() {
  const data = useLoaderData<typeof loader>();
  const { pathname } = useLocation();
  const douyin = data.ok && data.platform === "douyin";
  const title = data.ok ? data.board.label : "红果榜单";
  const posterSrc = data.ok && !douyin ? `/og/boards/lists/${encodeURIComponent(data.board.id)}.png` : "";
  const posterFile = data.ok ? `短剧雷达-${title}-${data.board.date ?? data.date ?? "榜单"}.png` : "短剧雷达-榜单.png";
  const subnav = douyin ? "/boards/lists/douyin" : pathname === "/boards/lists" ? "/boards/lists" : data.ok ? `/boards/lists/${data.board.id}` : "/boards/lists";
  return (
    <div className="pb-10">
      <PhoneBar back={{ to: "/boards", label: "短剧榜单" }} title={title} actions={posterSrc ? <SharePosterActions src={posterSrc} title={title} fileName={posterFile} /> : undefined} />
      <EditionHead
        crumb={<><IntentLink to="/boards">短剧榜单</IntentLink><span> / </span><span>{title}</span></>}
        date={data.ok ? <>数据日期 {data.board.date ?? data.date ?? "未公布"}</> : null}
        eyebrow={douyin ? "抖音短剧榜" : "红果榜单"}
        title={title}
        actions={posterSrc ? <span className="hidden lg:inline"><SharePosterButton src={posterSrc} title={title} fileName={posterFile} /></span> : undefined}
      />
      {data.ok && <BoardDateLine date={data.board.date ?? data.date} fetchedAt={data.fetchedAt} />}
      <Subnav current={subnav} />
      {douyin ? (
        <DouyinListTabs board={data.board} />
      ) : data.ok ? (
        <Switcher
          items={data.boardIds}
          current={data.board.id}
          href={(id) => `/boards/lists/${encodeURIComponent(id)}`}
        />
      ) : null}
      {isFailure(data) ? (
        <FailureState data={data} />
      ) : data.empty ? (
        <VacantState title={data.platform === "douyin" && data.board.ranked === false ? `${data.board.label}没有可展示的剧目` : `${data.board.label}这一期没有可展示的排名`} />
      ) : data.platform === "douyin" ? (
        <DouyinListsBody data={data} />
      ) : (
        <ListsBody data={data} />
      )}
      <DataNote date={data.ok ? (data.date ?? null) : null} douyin={Boolean(data.ok && data.platform === "douyin")} />
    </div>
  );
}

type BoardRow = ListsOk["board"]["rows"][number];

function RankMovement({ row }: { row: BoardRow }) {
  const d = formatDelta(row.delta);
  const label =
    d.dir === "up" || d.dir === "down" ? `${d.text} 位` :
    row.is_new ? "新上榜" : d.dir === "flat" ? "持平" : "—";
  const tone = d.dir === "up" ? "up" : d.dir === "down" ? "down" : row.is_new ? "up" : "flat";
  return <span className={`dj-rank-change is-${tone}`}>{label}</span>;
}

function RankPoster({ src, title, eager }: { src?: string | null; title: string; eager: boolean }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  return src && failedSrc !== src
    ? <img src={src} alt={`${title}的海报`} width={80} height={120} loading={eager ? "eager" : "lazy"} decoding="async" referrerPolicy="no-referrer" onError={() => setFailedSrc(src)} />
    : <span className="dj-rank-placeholder">暂无海报</span>;
}

function OfficialBoardCard({ row, eager }: { row: BoardRow; eager: boolean }) {
  const href = `/boards/dramas/${encodeURIComponent(row.id)}`;
  return (
    <li>
      <IntentLink to={href} className={`dj-rank-card${row.rank === 1 ? " is-lead" : ""}`}>
        <span className="dj-rank-cover">
          <RankPoster src={row.cover} title={row.title} eager={eager} />
          <span className="dj-rank-number" aria-label={`第 ${row.rank ?? 0} 名`}>{padRank(row.rank ?? 0)}</span>
        </span>
        <span className="dj-rank-content">
          <span className="dj-rank-meta">
            <span className="dj-rank-genre">{row.tags?.[0] ?? ""}</span>
            <RankMovement row={row} />
          </span>
          <span className="dj-rank-title">{row.title}</span>
          <span className="dj-rank-metrics">
            <span><small>热度</small><strong>{formatHeat(row.heat)}</strong></span>
            {row.fav != null && <span><small>收藏</small><b>{formatHeat(row.fav)}</b></span>}
          </span>
        </span>
        <span className="dj-rank-next" aria-hidden="true">›</span>
      </IntentLink>
    </li>
  );
}

function OfficialBoardTable({ rows, boardLabel }: { rows: BoardRow[]; boardLabel: string }) {
  return (
    <div className="dj-ranks-table-shell">
      <table className="dj-ranks-table">
        <caption className="sr-only">{boardLabel}完整排名</caption>
        <thead><tr>
          <th scope="col">排名</th><th scope="col">剧名</th><th scope="col">热度</th><th scope="col">名次变化</th>
          <th scope="col" className="dj-rank-wide">收藏</th><th scope="col" className="dj-rank-wide">点赞</th>
          <th scope="col" className="dj-rank-wide">在榜</th>
        </tr></thead>
        <tbody>{rows.map((row) => (
          <tr key={row.id}>
            <td className="dj-rank-table-value">{padRank(row.rank ?? 0)}</td>
            <th scope="row"><IntentLink to={`/boards/dramas/${encodeURIComponent(row.id)}`}>{row.title}</IntentLink></th>
            <td className="dj-rank-table-value">{formatHeat(row.heat)}</td>
            <td><RankMovement row={row} /></td>
            <td className="dj-rank-wide dj-rank-table-value">{formatHeat(row.fav)}</td>
            <td className="dj-rank-wide dj-rank-table-value">{formatHeat(row.like)}</td>
            <td className="dj-rank-wide dj-rank-table-value">{row.days_on == null ? "—" : `${row.days_on} 天`}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function DouyinBoardCard({ row, eager, ranked }: { row: BoardRow; eager: boolean; ranked: boolean }) {
  return (
    <li>
      <IntentLink to={`/boards/dramas/${encodeURIComponent(row.id)}`} className="dj-rank-card">
        <span className="dj-rank-cover">
          <RankPoster src={row.cover} title={row.title} eager={eager} />
          {ranked && row.rank != null && row.rank > 0 ? <span className="dj-rank-number" aria-label={`第 ${row.rank} 名`}>{padRank(row.rank)}</span> : null}
        </span>
        <span className="dj-rank-content">
          <span className="dj-rank-meta">
            <span className="dj-rank-genre">{row.tags?.[0] ?? ""}</span>
          </span>
          <span className="dj-rank-title">{row.title}</span>
          <span className="dj-rank-metrics">
            {row.play_vv != null && <span><small>播放</small><strong>{formatHeat(row.play_vv)}</strong></span>}
            {row.fav != null && <span><small>收藏</small><b>{formatHeat(row.fav)}</b></span>}
            {row.heat != null && <span><small>热度</small><b>{formatHeat(row.heat)}</b></span>}
          </span>
        </span>
        <span className="dj-rank-next" aria-hidden="true">›</span>
      </IntentLink>
    </li>
  );
}

function douyinTabClass(active: boolean) {
  return `shrink-0 whitespace-nowrap rounded-tile px-2.5 py-2 ${active ? "bg-accent-soft text-accent" : "text-ink-3 hover:bg-bg-sunk hover:text-ink"}`;
}

function douyinTopicHref(topic: { name: string; index: number }) {
  const params = new URLSearchParams({ list: "topic" });
  if (topic.name) params.set("topic", topic.name);
  else params.set("i", String(topic.index));
  return `/boards/lists/douyin?${params.toString()}`;
}

function DouyinListTabs({ board }: { board: Board }) {
  const kind = board.list ?? "hot";
  const tabs = [
    { id: "hot", label: "最热", to: "/boards/lists/douyin" },
    { id: "new", label: "最新", to: "/boards/lists/douyin?list=new" },
    { id: "suggest", label: "推荐", to: "/boards/lists/douyin?list=suggest" },
    { id: "topic", label: "分类", to: "/boards/lists/douyin?list=topic" },
  ] as const;
  const topics = board.topics ?? [];
  return (
    <>
      <nav aria-label="抖音榜单" className="mt-3 flex gap-1 overflow-x-auto text-ui-caption-lg font-semibold">
        {tabs.map((tab) => {
          const active = kind === tab.id;
          return <IntentLink key={tab.id} to={tab.to} aria-current={active ? "page" : undefined} className={douyinTabClass(active)}>{tab.label}</IntentLink>;
        })}
      </nav>
      {kind === "topic" && topics.length > 1 ? (
        <nav aria-label="抖音分类" className="mt-2 flex gap-1 overflow-x-auto text-ui-caption-lg font-semibold">
          {topics.map((topic) => {
            const active = topic.name ? topic.name === board.topic : topic.index === board.topicIndex;
            return (
              <IntentLink key={`${topic.index}-${topic.name}`} to={douyinTopicHref(topic)} aria-current={active ? "page" : undefined} className={douyinTabClass(active)}>
                {topic.name}
              </IntentLink>
            );
          })}
        </nav>
      ) : null}
    </>
  );
}

function DouyinListsBody({ data }: { data: ListsOk }) {
  const rows = data.board.rows;
  const ranked = data.board.ranked !== false && data.board.list !== "suggest" && data.board.list !== "topic";
  const [q, setQ] = useState("");
  const filtered = rows.filter((row) => `${row.title} ${(row.tags ?? []).join(" ")}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <section className="pt-2" aria-label={data.board.label}>
      <div className="dj-stats">
        <span>本榜 {rows.length} 部</span>
        {ranked ? null : <span>按官方返回顺序，不编排名</span>}
      </div>
      <div className="dj-toolbar dj-ranks-toolbar">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索剧名或题材" aria-label="搜索剧名或题材" />
      </div>
      {filtered.length === 0 ? <VacantState title="没有符合条件的剧目" /> : (
        <ul className="dj-rank-grid" aria-label={`${data.board.label}海报卡片`}>
          {filtered.map((row, index) => <DouyinBoardCard key={row.id} row={row} eager={index < 4} ranked={ranked} />)}
        </ul>
      )}
    </section>
  );
}

function ListsBody({ data }: { data: ListsOk }) {
  const rows = data.board.rows;
  const [q, setQ] = useState("");
  const [view, setView] = useState<"cards" | "table">("cards");
  const [kind, setKind] = useState("all");
  const kinds = useMemo(() => {
    const set = new Set<string>();
    for (const row of rows) if (row.tags) for (const tag of row.tags) set.add(tag);
    return [...set].slice(0, 12);
  }, [rows]);
  const filtered = rows.filter((row) => {
    const hay = `${row.title} ${(row.tags ?? []).join(" ")}`.toLowerCase();
    if (q && !hay.includes(q.trim().toLowerCase())) return false;
    if (kind !== "all" && !(row.tags ?? []).includes(kind)) return false;
    return true;
  });
  return (
    <section className="pt-2" aria-label={data.board.label}>
      <div className="dj-stats">
        <span>在榜 {rows.length} 部</span>
        {data.board.summary.new_entries ? <span>新上榜 {data.board.summary.new_entries}</span> : null}
        {data.board.dropped.length > 0 ? <span>落榜 {data.board.dropped.length}</span> : null}
        {data.prev_date ? <span>对比 {data.prev_date}</span> : null}
      </div>
      <div className="dj-toolbar dj-ranks-toolbar">
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索剧名或题材" aria-label="搜索剧名或题材" />
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="按题材筛选">
          <option value="all">全部题材</option>
          {kinds.map((tag) => <option key={tag} value={tag}>{tag}</option>)}
        </select>
        <span className="text-ui-caption text-ink-4" role="status">显示 {filtered.length} / {rows.length}</span>
        <div role="group" aria-label="榜单展示方式" className="dj-rank-view">
          <button type="button" aria-pressed={view === "cards"} onClick={() => setView("cards")}>卡片</button>
          <button type="button" aria-pressed={view === "table"} onClick={() => setView("table")}>表格</button>
        </div>
      </div>
      {filtered.length === 0 ? (
        <VacantState title="没有符合条件的剧目">换个关键词，或把题材切回「全部题材」再试。</VacantState>
      ) : view === "table" ? (
        <OfficialBoardTable rows={filtered} boardLabel={data.board.label} />
      ) : (
        <ul className="dj-rank-grid" aria-label={`${data.board.label}海报卡片`}>
          {filtered.map((row, index) => <OfficialBoardCard key={row.id} row={row} eager={index < 4} />)}
        </ul>
      )}
      {data.board.dropped.length > 0 && (
        <div className="mt-8">
          <h2 className="text-ui-body font-bold text-ink">本期落榜</h2>
          <ul className="mt-3 divide-y divide-line-soft overflow-hidden rounded-card border border-line bg-surface">
            {data.board.dropped.map((row) => (
              <li key={row.id ?? row.title} className="flex items-baseline gap-3 px-4 py-2.5 text-ui-label text-ink-2">
                <span className="text-ink-4">{row.last_rank ? `原第 ${row.last_rank}` : "落榜"}</span>
                {row.id ? <IntentLink to={`/boards/dramas/${encodeURIComponent(row.id)}`} className="hover:text-accent">{row.title}</IntentLink> : <span>{row.title}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
