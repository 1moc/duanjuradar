import { useLoaderData } from "react-router";
import { SEO_KEYWORDS, SITE } from "@aihot/site";
import { apiGet, cachedPage, pageHeaders } from "@aihot/web/lib/api.server";
import { pageReuse } from "@aihot/web/lib/page-reuse";
import { breadcrumbLd, pageMeta, webPageLd } from "@aihot/web/lib/seo";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import type { Screen } from "@aihot/web/components/shell/screens";
import { formatHeat } from "./format.ts";
import {
  DataNote, BoardDateLine, FailureState, FilmGrid, Subnav, VacantState, errorPayload, isFailure, type Failure,
} from "./ui.tsx";
import { SharePosterButton, SharePosterActions } from "./share-poster.tsx";

export const handle: Screen = { tab: "/boards", name: "潜力新剧" };
export { pageHeaders as headers };
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

type Item = {
  id: string; title: string; tags?: string[]; heat?: number; score?: number;
  reasons?: string[]; first_visible?: string; episodes?: number; is_new?: boolean; cover?: string | null;
};

type PotentialOk = {
  ok: true;
  fetchedAt: string;
  sourceUrl: string;
  date: string | null;
  max_age_days?: number;
  candidates?: number;
  items: Item[];
  empty: boolean;
};

type Potential = PotentialOk | Failure;

export async function loader({ request }: { request: Request }) {
  const data = await apiGet<Potential>("/api/drama-boards/potential", { signal: request.signal }).catch(errorPayload);
  return cachedPage(60, data);
}

export function meta({ loaderData }: { loaderData?: Potential }) {
  const date = loaderData && !isFailure(loaderData) ? loaderData.date : null;
  return pageMeta({
    title: "潜力新剧 · 短剧榜单",
    description: date ? `已发布的潜力新剧观察，数据日期 ${date}。不是实时榜。` : "已发布的潜力新剧观察。不是实时榜。",
    path: "/boards/potential",
    keywords: SEO_KEYWORDS.lists,
    jsonLd: [
      webPageLd({ path: "/boards/potential", name: "潜力新剧 · 短剧榜单", description: date ? `已发布的潜力新剧观察，数据日期 ${date}。不是实时榜。` : "已发布的潜力新剧观察。不是实时榜。", keywords: SEO_KEYWORDS.lists }),
      breadcrumbLd([{ name: SITE.name, path: "/" }, { name: "短剧榜单", path: "/boards" }, { name: "潜力新剧", path: "/boards/potential" }]),
    ],
  });
}

export default function BoardsPotentialPage() {
  const data = useLoaderData<typeof loader>();
  return (
    <div className="pb-10">
      <PhoneBar back={{ to: "/boards", label: "短剧榜单" }} title="潜力新剧" actions={data.ok ? <SharePosterActions src="/og/boards/potential.png" title="潜力新剧" fileName={`短剧雷达-潜力新剧-${data.date ?? "快照"}.png`} /> : undefined} />
      <header className="pb-2 pt-3 lg:pt-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h1 data-page-title="" className="text-ui-heading-lg font-semibold leading-[1.3] text-ink">潜力新剧</h1>
        {data.ok ? <span className="hidden lg:inline"><SharePosterButton src="/og/boards/potential.png" title="潜力新剧" fileName={`短剧雷达-潜力新剧-${data.date ?? "快照"}.png`} /></span> : null}
        </div>
        <p className="mt-1.5 text-ui-label leading-relaxed text-ink-3">上游根据已发布榜单筛选出的较新、仍有上升空间的剧目，仅供参考。</p>
        {data.ok && (
          <BoardDateLine date={data.date} fetchedAt={data.fetchedAt} />
        )}
        <Subnav current="/boards/potential" />
      </header>
      {isFailure(data) ? (
        <FailureState data={data} />
      ) : data.empty ? (
        <VacantState title="这一期没有可展示的潜力新剧" />
      ) : (
        <>
          <p className="mt-6 text-ui-caption text-ink-4">
            {data.candidates != null ? `候选 ${data.candidates} 部 · ` : null}
            展示 {data.items.length} 部
            {data.max_age_days != null ? ` · 开播不超过 ${data.max_age_days} 天` : null}
          </p>
          <FilmGrid
            items={data.items.map((item, i) => ({
              id: item.id,
              title: item.title,
              cover: item.cover,
              rank: i + 1,
              heat: item.heat,
              tags: item.tags,
              isNew: item.is_new,
              meta: [
                item.score != null ? `观察分 ${formatHeat(item.score)}` : null,
                item.episodes != null ? `${item.episodes} 集` : null,
                item.first_visible ? `首次出现 ${item.first_visible}` : null,
                item.reasons && item.reasons.length ? item.reasons.join("；") : null,
              ].filter(Boolean).join(" · ") || null,
            }))}
          />
        </>
      )}
      <DataNote date={"date" in data && typeof data.date === "string" ? data.date : null} />
    </div>
  );
}
