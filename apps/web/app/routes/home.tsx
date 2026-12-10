import { Link, redirect, useLoaderData } from "react-router";
import type { Route } from "./+types/home";
import type { TimelineResponse } from "@aihot/contracts/site";
import { apiGet, cachedPage, loadOr404 } from "../lib/api.server";
import { pageReuse } from "../lib/page-reuse";
import { SEO_KEYWORDS } from "@aihot/site";
import { filterParams, hasFeedFilters, itemListLd, listPath, pageMeta, readFilters, siteLd } from "../lib/seo";
import { hotInNav } from "../components/shell/nav";
import type { Screen } from "../components/shell/screens";
import { Timeline } from "../features/feed/Timeline";
import { HotTopics } from "../features/feed/HotTopics";
import { beijingDate, beijingTime } from "@aihot/contracts/time";
import { boardJournalDayPath } from "../../../../modules/drama-boards/geo-facts.ts";
import { ActiveFilters, CategoryTabs, FeedBar } from "../features/feed/Filters";

export const handle: Screen = { tab: "featured", name: "资讯精选" };
export { pageHeaders as headers } from "../lib/api.server";
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

type BoardInsight = { kind?: string; text: string; id?: string | null };
type BoardOverview = {
  ok: boolean;
  status?: { latest_date: string | null; stale: boolean };
  insights?: { date: string | null; items: BoardInsight[] };
  journalSlug?: string | null;
};

const BOARD_SIGNALS = [
  { kind: "climber", label: "名次上升最快" },
  { kind: "heat", label: "热度增速最快" },
  { kind: "fav", label: "收藏增量最多" },
  { kind: "top", label: "综合榜第一" },
] as const;

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const q = url.searchParams.get("q");
  // Search lives on /all; keep the parameters so old links still land on results.
  if (q && q.trim()) throw redirect(`/all${url.search}`);
  const filters = readFilters(url.searchParams);
  const upstream = new Headers();
  const showTimeline = url.searchParams.get("view") === "timeline";
  const isDefault = !hasFeedFilters(filters) && !showTimeline;
  const [data, boardOverview] = await Promise.all([
    loadOr404<TimelineResponse>(listPath("/api/site/timeline", filterParams(filters)), { responseHeaders: upstream, signal: request.signal }),
    isDefault
      ? apiGet<BoardOverview>("/api/drama-boards/overview", { signal: AbortSignal.any([request.signal, AbortSignal.timeout(1800)]) }).catch(() => null)
      : null,
  ]);
  // A minute at most, here and on /all: new selections must not wait longer at the edge or in a browser.
  return cachedPage(60, { data, filters, isDefault, boardOverview, showTimeline }, upstream);
}

export function meta({ loaderData }: Route.MetaArgs) {
  const path = listPath("/", loaderData ? filterParams(loaderData.filters) : {});
  const entries = loaderData?.data.cards.map((c) => ({ name: c.item.title, path: `/items/${c.item.id}` })) ?? [];
  return pageMeta({ path, noindex: hasFeedFilters(loaderData?.filters) || loaderData?.showTimeline, keywords: path === "/" ? SEO_KEYWORDS.home : undefined, jsonLd: path === "/" ? [...siteLd(), itemListLd("/", "资讯精选", entries)] : undefined });
}

const headClass = "flex items-start justify-between gap-3 border-b border-line px-4 py-3.5";
const moreClass = "shrink-0 text-ui-caption-lg font-semibold text-accent hover:underline";

function HomeBrief({ cards, board }: { cards: TimelineResponse["cards"]; board: BoardOverview | null }) {
  const date = board?.ok ? board.status?.latest_date : null;
  const journalHref = board?.journalSlug && boardJournalDayPath(date) === `/boards/journal/${board.journalSlug}`
    ? `/boards/journal/${board.journalSlug}`
    : null;
  const signals = date && board?.insights?.date === date ? board.insights.items : [];
  return (
    <div className="mb-5 grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <section aria-labelledby="drama-headlines" className="card min-w-0 overflow-hidden">
        <div className={headClass}>
          <div>
            <h2 id="drama-headlines" className="text-ui-heading-sm font-semibold text-ink">今日短剧要闻</h2>
            <p className="mt-1 text-ui-caption text-ink-3">来自本站精选，优先展示最新报道</p>
          </div>
          <Link to="/daily" className={moreClass}>行业资讯日报 →</Link>
        </div>
        {cards.length ? <ul className="divide-y divide-line">
          {cards.slice(0, 3).map(({ item }) => (
            <li key={item.id} className="px-4 py-3">
              <div className="flex flex-wrap gap-x-2 text-ui-caption text-ink-3">
                <span>{item.source.name}</span>
                {item.publishedAt && (
                  <time dateTime={item.publishedAt}>原文 {beijingDate(item.publishedAt)} {beijingTime(item.publishedAt)}</time>
                )}
              </div>
              <Link to={`/items/${item.id}`} viewTransition className="mt-1 block font-semibold leading-snug text-ink hover:text-accent">{item.title}</Link>
              {item.summary && <p className="mt-1 line-clamp-2 text-ui-body-sm text-ink-3">{item.summary}</p>}
            </li>
          ))}
        </ul> : <p className="px-4 py-4 text-ui-body-sm text-ink-3">暂时没有可展示的精选报道。</p>}
      </section>

      <section aria-labelledby="drama-board-signals" className="card min-w-0 overflow-hidden">
        <div className={`${headClass} bg-accent-soft`}>
          <div>
            <h2 id="drama-board-signals" className="text-ui-heading-sm font-semibold text-ink">红果榜单异动</h2>
            <p className="mt-1 text-ui-caption text-ink-3">
              {journalHref ? <Link to={journalHref}>{date}</Link> : date || "公开快照，不是实时排行"}
              {date ? ` · 公开快照${board?.status?.stale ? "（未更新）" : ""}` : ""}
            </p>
          </div>
          <Link to={journalHref ?? "/boards"} className={moreClass}>{journalHref ? "当日日报 →" : "榜单总览 →"}</Link>
        </div>
        {signals.some((item) => BOARD_SIGNALS.some(({ kind }) => kind === item.kind)) ? (
          <ul className="divide-y divide-line">
            {BOARD_SIGNALS.map(({ kind, label }) => {
              const item = signals.find((entry) => entry.kind === kind);
              if (!item) return null;
              const line = item.text.replace(/^(?:名次上升最快|热度增速最快|收藏涨得最多|热播榜第一)[：:]\s*/, "");
              return <li key={kind} className="px-4 py-3">
                <div className="text-ui-caption font-semibold text-accent">{label}</div>
                {item.id
                  ? <Link to={`/boards/dramas/${encodeURIComponent(item.id)}`} className="mt-1 block text-ui-body-sm font-medium leading-snug text-ink hover:text-accent">{line}</Link>
                  : <p className="mt-1 text-ui-body-sm leading-snug text-ink">{line}</p>}
              </li>;
            })}
          </ul>
        ) : <p className="px-4 py-4 text-ui-body-sm text-ink-3">这一期暂时没有可展示的涨幅数据，可查看完整榜单。</p>}
      </section>
    </div>
  );
}

export default function Home() {
  const { data, filters, isDefault, boardOverview, showTimeline } = useLoaderData<typeof loader>();
  const lastUpdate = data.cards[0]?.anchorAt;
  return (
    <div className="pb-6">
      <FeedBar base="/" category={filters.category} channel={filters.channel} />
      <ActiveFilters base="/" category={filters.category} channel={filters.channel} tag={filters.tag} />
      <header className="flex items-end justify-between gap-2 py-3 lg:pb-5">
        <div>
          {isDefault && <p className="text-ui-caption-lg font-bold tracking-wider text-accent">短剧行业工作台{lastUpdate ? ` · ${beijingDate(lastUpdate)}` : ""}</p>}
          <h1 data-page-title="" className="text-ui-heading-lg font-bold leading-tight text-ink">
            {filters.tag ? `#${filters.tag}` : isDefault ? "今日概览" : "资讯精选"}
          </h1>
          {isDefault && <p className="mt-1.5 text-ui-label text-ink-3">读短剧行业要闻，查红果榜单异动。</p>}
        </div>
        {isDefault && <Link to="/boards/library" className={`${moreClass} lg:hidden`}>查剧目 ↗</Link>}
        {showTimeline && <Link to="/" className={moreClass}>返回今日概览</Link>}
      </header>
      {!isDefault && <div className="mb-4 hidden lg:block">
        <CategoryTabs base="/" category={filters.category} channel={filters.channel} layoutId="home-cat-desk" className="min-w-0" />
      </div>}
      {isDefault ? (
        <>
          <HomeBrief cards={data.cards} board={boardOverview} />
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h2 className="text-ui-heading-sm font-semibold text-ink">更多行业资讯</h2>
            <div className="flex flex-wrap gap-3">
              <Link to="/?view=timeline" className={moreClass}>完整精选时间线</Link>
              {hotInNav && <Link to="/hot" className={moreClass}>全站热点</Link>}
              <Link to="/all" className={moreClass}>资讯总览 →</Link>
            </div>
          </div>
          <div className="mb-3 hidden lg:block"><CategoryTabs base="/" category={filters.category} channel={filters.channel} layoutId="home-cat-desk" className="min-w-0" /></div>
          {data.cards.length > 3 && (
            <ul className="card divide-y divide-line-soft">
              {data.cards.slice(3, 9).map(({ item }) => (
                <li key={item.id}>
                  <Link to={`/items/${item.id}`} viewTransition className="grid gap-y-1 rounded-control px-3 py-3 hover:bg-bg-sunk sm:grid-cols-[auto_minmax(0,1fr)_auto] sm:items-baseline sm:gap-3 sm:px-4">
                    {item.publishedAt ? <time dateTime={item.publishedAt} className="text-ui-caption text-ink-3">{beijingDate(item.publishedAt)} {beijingTime(item.publishedAt)}</time> : <span />}
                    <strong className="text-ui-body-sm font-semibold text-ink">{item.title}</strong>
                    <span className="text-ui-caption text-ink-3">{item.source.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <>
          {data.hot && hotInNav && !showTimeline && <HotTopics entries={data.hot} />}
          <Timeline initial={data} filters={data.filters} />
        </>
      )}
    </div>
  );
}
