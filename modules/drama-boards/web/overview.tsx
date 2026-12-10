import { useLoaderData } from "react-router";
import { SEO_KEYWORDS, SITE } from "@aihot/site";
import { apiGet, cachedPage, pageHeaders } from "@aihot/web/lib/api.server";
import { pageReuse } from "@aihot/web/lib/page-reuse";
import { breadcrumbLd, pageMeta, webPageLd } from "@aihot/web/lib/seo";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import { IconChevronRight } from "@aihot/web/components/icons";
import { aboutPlatformHref } from "../geo-facts.ts";
import { formatHeat } from "./format.ts";
import {
  BoardDateLine, DataNote, FailureState, HighlightSpots, PlatformSwitch, RankRow, Subnav, VacantState, errorPayload, isFailure, type Failure,
} from "./ui.tsx";
import { SharePosterButton, SharePosterActions } from "./share-poster.tsx";

export { pageHeaders as headers };

export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

type Summary = {
  id: string;
  label: string;
  date: string | null;
  count: number;
  summary: { new_entries?: number; dropped?: number; top_tags?: string[] };
  lead: Array<{ id: string; rank: number; title: string; heat?: number; delta?: number | null; badge?: string | null; is_new?: boolean; tags?: string[]; cover?: string | null }>;
};

type OverviewOk = {
  ok: true;
  fetchedAt: string;
  sourceUrl: string;
  status: {
    label: string;
    latest_date: string | null;
    generated_at: string | null;
    fetched_at: string | null;
    stale: boolean;
    history_days: number;
  };
  insights: { date: string | null; items: Array<{ kind?: string; text: string }> };
  insightsUnavailable?: boolean;
  boardsUnavailable?: boolean;
  empty: boolean;
  summaries: Summary[];
  highlights?: {
    data_date?: string | null;
    method?: string;
    source?: string;
    cards: Array<{ kind: string; title: string; text: string; drama_id?: string; cover?: string | null }>;
  };
  douyin?: {
    fetchedAt: string;
    date: string;
    count: number;
    lead: Array<{ id: string; rank: number; title: string; heat?: number; cover?: string | null; tags?: string[] }>;
  } | null;
};

type Overview = OverviewOk | Failure;

export async function loader({ request }: { request: Request }) {
  const data = await apiGet<Overview>("/api/drama-boards/overview", { signal: request.signal }).catch(errorPayload);
  return cachedPage(60, data);
}

export function meta({ loaderData }: { loaderData?: Overview }) {
  const date = loaderData && !isFailure(loaderData) ? loaderData.status.latest_date : null;
  return pageMeta({
    title: "榜单总览 · 短剧榜单",
    description: date
      ? `红果短剧榜单与短剧排行榜的公开发布分析，数据日期 ${date}。本栏目转载已发布结果，不是实时榜。`
      : "查看红果短剧榜单与短剧排行榜的公开发布分析。本栏目转载已发布结果，不是实时榜。",
    path: "/boards",
    keywords: SEO_KEYWORDS.boards,
    jsonLd: [
      webPageLd({
        path: "/boards",
        name: "榜单总览 · 短剧榜单",
        description: date
          ? `红果短剧榜单与短剧排行榜的公开发布分析，数据日期 ${date}。本栏目转载已发布结果，不是实时榜。`
          : "查看红果短剧榜单与短剧排行榜的公开发布分析。本栏目转载已发布结果，不是实时榜。",
        keywords: SEO_KEYWORDS.boards,
        type: "CollectionPage",
      }),
      breadcrumbLd([{ name: SITE.name, path: "/" }, { name: "短剧榜单", path: "/boards" }]),
    ],
  });
}

export default function BoardsOverviewPage() {
  const data = useLoaderData<typeof loader>();
  return (
    <div className="pb-10">
      <PhoneBar title="榜单总览" actions={data.ok ? <SharePosterActions src="/og/boards/overview.png" title="榜单总览" fileName={`短剧雷达-榜单总览-${data.status.latest_date ?? "快照"}.png`} /> : undefined} />
      <header className="pb-2 pt-3 lg:pt-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h1 data-page-title="" className="text-ui-heading-lg font-semibold leading-[1.3] text-ink">榜单总览</h1>
        {data.ok ? <span className="hidden lg:inline"><SharePosterButton src="/og/boards/overview.png" title="榜单总览" fileName={`短剧雷达-榜单总览-${data.status.latest_date ?? "快照"}.png`} /></span> : null}
        </div>
        <p className="mt-1.5 text-ui-label leading-relaxed text-ink-3">红果榜单保留综合、真人、AI、漫剧四个官方榜的公开快照。抖音、河马、西饭、绿泡泡在侧栏「短剧榜单」里分开。</p>
        {data.ok && (
          <BoardDateLine
            date={data.status.latest_date}
            stale={data.status.stale}
            generatedAt={data.status.generated_at}
            fetchedAt={data.fetchedAt}
            historyDays={data.status.history_days}
          />
        )}
        <PlatformSwitch current="hongguo" />
      <Subnav current="/boards" />
      </header>
      {isFailure(data) ? (
        <FailureState data={data} />
      ) : (
        <>
          {data.highlights && data.highlights.cards.length > 0 ? (
            <HighlightSpots cards={data.highlights.cards} method={data.highlights.method} source={data.highlights.source} />
          ) : data.insights.items.length > 0 ? (
            <HighlightSpots
              cards={data.insights.items.slice(0, 3).map((item, i) => ({
                kind: i === 0 ? "conclusion" : i === 1 ? "rising" : "watch",
                title: i === 0 ? "主结论" : i === 1 ? "上升信号" : "值得观察",
                text: item.text,
              }))}
              method="deterministic"
              source="本期快照要点"
            />
          ) : null}
          {data.insightsUnavailable && <p className="mt-2 text-ui-caption text-ink-4">看点摘要暂时读不到，下面的排名仍以完整榜单为准。</p>}
          {data.boardsUnavailable ? (
            <FailureState data={{ ok: false, message: "完整榜单暂时读不到。" }} title="暂时读不到完整榜单" />
          ) : data.empty ? (
            <VacantState title="这一期没有可展示的排名" />
          ) : (
            <div className="grid gap-6 pt-8 lg:grid-cols-2">
              {data.summaries.map((board) => (
                <section key={board.id} aria-labelledby={`board-${board.id}`} className="min-w-0">
                  <div className="flex items-baseline justify-between gap-3">
                    <h2 id={`board-${board.id}`} className="text-ui-body font-bold text-ink">{board.label}</h2>
                    <p className="text-ui-caption text-ink-4">
                      {board.count} 部
                      {board.summary.new_entries ? ` · 新上榜 ${board.summary.new_entries}` : ""}
                    </p>
                  </div>
                  {board.lead.length === 0 ? (
                    <VacantState title={`${board.label}暂无排名`} />
                  ) : (
                    <ul className="mt-3 divide-y divide-line-soft overflow-hidden rounded-card border border-line bg-surface">
                      {board.lead.map((row) => (
                        <RankRow key={row.id} id={row.id} rank={row.rank} title={row.title} heat={row.heat} delta={row.delta} badge={row.badge} isNew={row.is_new} tags={row.tags} cover={row.cover} />
                      ))}
                    </ul>
                  )}
                  <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <IntentLink to={`/boards/lists/${encodeURIComponent(board.id)}`} className="inline-flex items-center gap-1 text-ui-caption-lg font-medium text-accent">
                      查看完整{board.label}
                      <IconChevronRight size={14} />
                    </IntentLink>
                    <IntentLink to={aboutPlatformHref("hongguo")} className="text-ui-caption font-medium text-accent">数据说明</IntentLink>
                  </p>
                  {board.summary.top_tags && board.summary.top_tags.length > 0 && (
                    <p className="mt-1 text-ui-caption text-ink-4">较多题材：{board.summary.top_tags.join("、")}</p>
                  )}
                </section>
              ))}
            </div>
          )}
          {data.douyin && data.douyin.lead.length > 0 ? (
            <section aria-labelledby="board-douyin" className="pt-8">
              <div className="flex items-baseline justify-between gap-3">
                <h2 id="board-douyin" className="text-ui-body font-bold text-ink">抖音热剧榜</h2>
                <p className="text-ui-caption text-ink-4">{data.douyin.count} 部 · 官方游客接口</p>
              </div>
              <ul className="mt-3 divide-y divide-line-soft overflow-hidden rounded-card border border-line bg-surface">
                {data.douyin.lead.map((row) => (
                  <RankRow key={row.id} id={row.id} rank={row.rank} title={row.title} heat={row.heat} tags={row.tags} cover={row.cover} />
                ))}
              </ul>
              <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                <IntentLink to="/boards/lists/douyin" className="inline-flex items-center gap-1 text-ui-caption-lg font-medium text-accent">
                  查看抖音热剧榜
                  <IconChevronRight size={14} />
                </IntentLink>
                <IntentLink to={aboutPlatformHref("douyin")} className="text-ui-caption font-medium text-accent">数据说明</IntentLink>
              </p>
            </section>
          ) : null}
          <p className="mt-8 text-ui-caption text-ink-4">热度数字按快照发布值换算展示，例如 {formatHeat(100_000_000)}。</p>
          <DataNote date={data.status.latest_date} stale={data.status.stale} />
        </>
      )}
      {isFailure(data) && <DataNote />}
    </div>
  );
}
