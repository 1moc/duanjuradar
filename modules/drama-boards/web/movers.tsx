import { useLoaderData } from "react-router";
import { SEO_KEYWORDS, SITE } from "@aihot/site";
import { apiGet, cachedPage, pageHeaders } from "@aihot/web/lib/api.server";
import { pageReuse } from "@aihot/web/lib/page-reuse";
import { breadcrumbLd, pageMeta, webPageLd } from "@aihot/web/lib/seo";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import type { Screen } from "@aihot/web/components/shell/screens";
import { formatHeat } from "./format.ts";
import {
  DataNote, BoardDateLine, FailureState, FilmGrid, Subnav, Switcher, VacantState, errorPayload, isFailure, type Failure,
} from "./ui.tsx";
import { SharePosterButton, SharePosterActions } from "./share-poster.tsx";

export const handle: Screen = { tab: "/boards", name: "飙升榜" };
export { pageHeaders as headers };
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

type Item = {
  id: string; title: string; tags?: string[]; heat?: number; value?: number;
  board_label?: string; rank?: number; is_new?: boolean; cover?: string | null; delta?: number | null;
};

type MoversOk = {
  ok: true;
  fetchedAt: string;
  sourceUrl: string;
  date: string | null;
  prev_date: string | null;
  gap?: number;
  listId: string;
  list: { label: string; desc?: string; unit?: string; items: Item[] };
  listIds: Array<{ id: string; label: string; count: number }>;
  empty: boolean;
};

type Movers = MoversOk | Failure;

export async function loader({ request }: { request: Request }) {
  const list = new URL(request.url).searchParams.get("list") || "fav";
  const data = await apiGet<Movers>(`/api/drama-boards/movers?list=${encodeURIComponent(list)}`, { signal: request.signal }).catch(errorPayload);
  return cachedPage(60, data);
}

export function meta({ loaderData }: { loaderData?: Movers }) {
  const label = loaderData && !isFailure(loaderData) ? loaderData.list.label : "飙升榜";
  return pageMeta({
    title: `${label} · 短剧榜单`,
    description: "红果短剧榜单已发布结果中的飙升与变动，不是实时榜。",
    path: "/boards/movers",
    keywords: SEO_KEYWORDS.lists,
    jsonLd: [
      webPageLd({ path: "/boards/movers", name: `${label} · 短剧榜单`, description: "红果短剧榜单已发布结果中的飙升与变动，不是实时榜。", keywords: SEO_KEYWORDS.lists }),
      breadcrumbLd([{ name: SITE.name, path: "/" }, { name: "短剧榜单", path: "/boards" }, { name: "飙升榜", path: "/boards/movers" }]),
    ],
  });
}

export default function BoardsMoversPage() {
  const data = useLoaderData<typeof loader>();
  const title = data.ok ? data.list.label : "飙升榜";
  const posterSrc = data.ok ? `/og/boards/movers/${encodeURIComponent(data.listId)}.png` : "";
  const posterFile = data.ok ? `短剧雷达-飙升-${data.list.label}-${data.date ?? "快照"}.png` : "短剧雷达-飙升榜.png";
  return (
    <div className="pb-10">
      <PhoneBar back={{ to: "/boards", label: "短剧榜单" }} title={title} actions={posterSrc ? <SharePosterActions src={posterSrc} title={title} fileName={posterFile} /> : undefined} />
      <header className="pb-2 pt-3 lg:pt-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h1 data-page-title="" className="text-ui-heading-lg font-semibold leading-[1.3] text-ink">{title}</h1>
        {posterSrc ? <span className="hidden lg:inline"><SharePosterButton src={posterSrc} title={title} fileName={posterFile} /></span> : null}
        </div>
        {data.ok && (
          <>
            {data.list.desc && <p className="mt-1.5 text-ui-label leading-relaxed text-ink-3">{data.list.desc}</p>}
            <BoardDateLine date={data.date} fetchedAt={data.fetchedAt} />
          </>
        )}
        <Subnav current="/boards/movers" />
        {data.ok && (
          <Switcher items={data.listIds} current={data.listId} href={(id) => `/boards/movers?list=${encodeURIComponent(id)}`} />
        )}
      </header>
      {isFailure(data) ? (
        <FailureState data={data} />
      ) : data.empty ? (
        <VacantState title={`${data.list.label}这一期没有可展示的条目`} />
      ) : (
        <FilmGrid
          items={data.list.items.map((item, i) => ({
            id: item.id,
            title: item.title,
            cover: item.cover,
            rank: item.rank ?? i + 1,
            heat: item.heat,
            tags: item.tags,
            isNew: item.is_new,
            meta: [
              item.value != null ? `变动 ${formatHeat(item.value)}${data.list.unit ?? ""}` : null,
              item.board_label,
              item.rank != null ? `第 ${item.rank}` : null,
            ].filter(Boolean).join(" · ") || null,
          }))}
        />
      )}
      <DataNote date={"date" in data && typeof data.date === "string" ? data.date : null} />
    </div>
  );
}
