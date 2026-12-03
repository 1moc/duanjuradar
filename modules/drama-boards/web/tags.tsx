import { useLoaderData } from "react-router";
import { SEO_KEYWORDS, SITE } from "@aihot/site";
import { apiGet, cachedPage, pageHeaders } from "@aihot/web/lib/api.server";
import { pageReuse } from "@aihot/web/lib/page-reuse";
import { breadcrumbLd, pageMeta, webPageLd } from "@aihot/web/lib/seo";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import type { Screen } from "@aihot/web/components/shell/screens";
import { formatHeat, formatShare } from "./format.ts";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import {
  DataNote, BoardDateLine, FailureState, Poster, Subnav, Switcher, VacantState, errorPayload, isFailure, type Failure,
} from "./ui.tsx";
import { SharePosterButton, SharePosterActions } from "./share-poster.tsx";

export const handle: Screen = { tab: "/boards", name: "题材分布" };
export { pageHeaders as headers };
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

type Tag = {
  tag: string;
  count: number;
  count_share?: number;
  heat?: number;
  heat_share?: number;
  momentum?: number;
  count_delta?: number;
  top?: Array<{ id: string; title: string; cover?: string | null }>;
};

type TagsOk = {
  ok: true;
  fetchedAt: string;
  sourceUrl: string;
  board: string;
  date: string | null;
  baseline_date: string | null;
  momentum_days?: number;
  label: string;
  tags: Tag[];
  rising: Tag[];
  falling: Tag[];
  empty: boolean;
};

type Tags = TagsOk | Failure;

const BOARD_SWITCH = [
  { id: "hot", label: "综合" },
  { id: "real", label: "真人" },
  { id: "ai", label: "AI" },
  { id: "comic", label: "漫剧" },
];

export async function loader({ request }: { request: Request }) {
  const board = new URL(request.url).searchParams.get("board") || "hot";
  const data = await apiGet<Tags>(`/api/drama-boards/tags?board=${encodeURIComponent(board)}`, { signal: request.signal }).catch(errorPayload);
  return cachedPage(60, data);
}

export function meta({ loaderData }: { loaderData?: Tags }) {
  const label = loaderData && !isFailure(loaderData) ? loaderData.label : "题材分布";
  return pageMeta({
    title: `题材分布 · 短剧榜单`,
    description: `${label}已发布结果中的题材分布，不是实时榜。`,
    path: "/boards/tags",
    keywords: SEO_KEYWORDS.boards,
    jsonLd: [
      webPageLd({ path: "/boards/tags", name: "题材分布 · 短剧榜单", description: `${label}已发布结果中的题材分布，不是实时榜。`, keywords: SEO_KEYWORDS.boards }),
      breadcrumbLd([{ name: SITE.name, path: "/" }, { name: "短剧榜单", path: "/boards" }, { name: "题材分布", path: "/boards/tags" }]),
    ],
  });
}

function TagList({ title, items, empty }: { title: string; items: Tag[]; empty: string }) {
  return (
    <section className="pt-8" aria-labelledby={title}>
      <h2 id={title} className="text-ui-body font-bold text-ink">{title}</h2>
      {items.length === 0 ? (
        <p className="mt-3 text-ui-label text-ink-4">{empty}</p>
      ) : (
        <div className="mt-3 space-y-3">
          {items.map((tag) => (
            <article key={tag.tag} className="dj-tag-card">
              <div className="flex items-baseline justify-between gap-3">
                <h3 className="text-ui-body-plus font-semibold text-ink">{tag.tag}</h3>
                <span className="text-ui-caption text-ink-4 num">{tag.count} 部{tag.count_share != null ? ` · ${formatShare(tag.count_share)}` : ""}</span>
              </div>
              <p className="mt-1 text-ui-caption text-ink-4">
                {tag.heat != null ? `热度 ${formatHeat(tag.heat)}` : null}
                {tag.heat_share != null ? ` · 占比 ${formatShare(tag.heat_share)}` : null}
                {tag.momentum != null ? ` · 动量 ${tag.momentum}` : null}
                {tag.count_delta != null && tag.count_delta !== 0 ? ` · 部数变化 ${tag.count_delta > 0 ? "+" : ""}${tag.count_delta}` : null}
              </p>
              {tag.top && tag.top.length > 0 && (
                <div className="dj-mini-films">
                  {tag.top.map((t) => (
                    <IntentLink key={t.id} to={`/boards/dramas/${encodeURIComponent(t.id)}`}>
                      <Poster src={t.cover} title={t.title} />
                      <b>{t.title}</b>
                    </IntentLink>
                  ))}
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export default function BoardsTagsPage() {
  const data = useLoaderData<typeof loader>();
  return (
    <div className="pb-10">
      <PhoneBar back={{ to: "/boards", label: "短剧榜单" }} title="题材分布" actions={data.ok ? <SharePosterActions src={`/og/boards/tags/${encodeURIComponent(data.board)}.png`} title="题材分布" fileName={`短剧雷达-题材-${data.date ?? "快照"}.png`} /> : undefined} />
      <header className="pb-2 pt-3 lg:pt-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h1 data-page-title="" className="text-ui-heading-lg font-semibold leading-[1.3] text-ink">题材冷热</h1>
        {data.ok ? <span className="hidden lg:inline"><SharePosterButton src={`/og/boards/tags/${encodeURIComponent(data.board)}.png`} title="题材分布" fileName={`短剧雷达-题材-${data.date ?? "快照"}.png`} /></span> : null}
        </div>
        <p className="mt-1.5 text-ui-label leading-relaxed text-ink-3">按已发布官方榜统计题材出现次数与热度变化。</p>
        {data.ok && (
          <BoardDateLine date={data.date} fetchedAt={data.fetchedAt} />
        )}
        <Subnav current="/boards/tags" />
        <Switcher
          items={data.ok ? BOARD_SWITCH.map((b) => ({ ...b, label: b.id === data.board ? data.label || b.label : b.label })) : BOARD_SWITCH}
          current={data.ok ? data.board : "hot"}
          href={(id) => `/boards/tags?board=${encodeURIComponent(id)}`}
        />
      </header>
      {isFailure(data) ? (
        <FailureState data={data} />
      ) : data.empty ? (
        <VacantState title="这一期没有可展示的题材统计" />
      ) : (
        <>
          {data.baseline_date && (
            <p className="mt-4 text-ui-caption text-ink-4">
              对比基准 {data.baseline_date}
              {data.momentum_days != null ? ` · 动量窗口 ${data.momentum_days} 天` : ""}
            </p>
          )}
          <TagList title="题材分布" items={data.tags} empty="没有题材分布数据。" />
          <TagList title="上升题材" items={data.rising} empty="这一期没有标记为上升的题材。" />
          <TagList title="回落题材" items={data.falling} empty="这一期没有标记为回落的题材。" />
        </>
      )}
      <DataNote date={"date" in data && typeof data.date === "string" ? data.date : null} />
    </div>
  );
}
