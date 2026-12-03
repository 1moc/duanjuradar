import { useLoaderData } from "react-router";
import { useMemo, useState } from "react";
import { SEO_KEYWORDS, SITE } from "@aihot/site";
import { apiGet, cachedPage, pageHeaders } from "@aihot/web/lib/api.server";
import { pageReuse } from "@aihot/web/lib/page-reuse";
import { breadcrumbLd, itemListLd, pageMeta, webPageLd } from "@aihot/web/lib/seo";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import type { Screen } from "@aihot/web/components/shell/screens";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import { formatHeat } from "./format.ts";
import { DataNote, EditionHead, FailureState, Subnav, VacantState, errorPayload, isFailure, padRank, type Failure } from "./ui.tsx";
import { SharePosterButton, SharePosterActions } from "./share-poster.tsx";

export const handle: Screen = { tab: "/boards", name: "演员榜" };
export { pageHeaders as headers };
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

type Actor = {
  id: string; name: string; labels: string[]; portrait: string | null;
  listed: number; works: number; heat: number; rank: number | null;
};

type ActorsOk = { ok: true; items: Actor[]; empty: boolean };
type Actors = ActorsOk | Failure;

export async function loader({ request }: { request: Request }) {
  const data = await apiGet<Actors>("/api/drama-boards/actors", { signal: request.signal }).catch(errorPayload);
  return cachedPage(60, data);
}

export function meta({ loaderData }: { loaderData?: Actors }) {
  const n = loaderData && !isFailure(loaderData) ? loaderData.items.length : 0;
  return pageMeta({
    title: "演员榜 · 短剧榜单",
    description: n
      ? `按当前上榜作品热度合计排列的短剧演员榜，共 ${n} 位。依据公开快照，不是实时排行。`
      : "按当前上榜作品热度合计排列的短剧演员榜。依据公开快照，不是实时排行。",
    path: "/boards/actors",
    keywords: SEO_KEYWORDS.actors,
    jsonLd: [
      webPageLd({ path: "/boards/actors", name: "演员榜 · 短剧榜单", description: n ? `按当前上榜作品热度合计排列的短剧演员榜，共 ${n} 位。依据公开快照，不是实时排行。` : "按当前上榜作品热度合计排列的短剧演员榜。依据公开快照，不是实时排行。", keywords: SEO_KEYWORDS.actors, type: "CollectionPage" }),
      breadcrumbLd([{ name: SITE.name, path: "/" }, { name: "短剧榜单", path: "/boards" }, { name: "演员榜", path: "/boards/actors" }]),
      ...(loaderData && !isFailure(loaderData)
        ? [itemListLd("/boards/actors", "演员榜", loaderData.items.slice(0, 20).map((a) => a.name))]
        : []),
    ],
  });
}

export default function BoardsActorsPage() {
  const data = useLoaderData<typeof loader>();
  return (
    <div className="pb-10">
      <PhoneBar back={{ to: "/boards", label: "短剧榜单" }} title="演员榜" actions={<SharePosterActions src="/og/boards/actors.png" title="演员榜" fileName="短剧雷达-演员榜.png" />} />
      <EditionHead
        crumb={<><IntentLink to="/boards">短剧榜单</IntentLink><span> / </span><span>演员榜</span></>}
        eyebrow="ACTOR HEAT"
        title="演员作品热度榜"
        actions={<span className="hidden lg:inline"><SharePosterButton src="/og/boards/actors.png" title="演员榜" fileName="短剧雷达-演员榜.png" /></span>}
      />
      <p className="mt-1.5 text-ui-label leading-relaxed text-ink-3">按当前仍在官方榜中的作品热度合计排列，热度相同则名次并列。</p>
      <Subnav current="/boards/actors" />
      {isFailure(data) ? <FailureState data={data} /> : data.empty ? <VacantState title="这一期没有可展示的演员" /> : (
        <ActorsBody items={data.items} />
      )}
      <DataNote />
    </div>
  );
}

function ActorsBody({ items }: { items: Actor[] }) {
  const [q, setQ] = useState("");
  const [onlyListed, setOnlyListed] = useState(true);
  const filtered = useMemo(() => items.filter((a) => {
    if (onlyListed && !a.listed) return false;
    if (q && !a.name.toLowerCase().includes(q.trim().toLowerCase()) && !(a.labels ?? []).join(" ").includes(q.trim())) return false;
    return true;
  }), [items, q, onlyListed]);
  const [first, second, third] = items.filter((a) => a.rank != null).slice(0, 3);
  return (
    <>
      {first && (
        <div className="dj-actor-top">
          {[first, second, third].filter(Boolean).map((actor, i) => (
            <IntentLink key={actor!.id} to={`/boards/actors/${encodeURIComponent(actor!.id)}`} className={`dj-actor-card ${i === 0 ? "is-first" : ""}`}>
              <div className="dj-rank">NO. {actor!.rank ? padRank(actor!.rank) : "—"}</div>
              <h2>{actor!.name}</h2>
              <p>上榜 {actor!.listed} 部 · 热度 {formatHeat(actor!.heat)}</p>
              {actor!.portrait ? <img src={actor!.portrait} alt="" /> : <span className="dj-face" aria-hidden="true">{actor!.name.slice(0, 1)}</span>}
            </IntentLink>
          ))}
        </div>
      )}
      <div className="dj-table-card">
        <div className="dj-toolbar">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索演员" aria-label="搜索演员" />
          <label className="text-ui-caption text-ink-3">
            <input type="checkbox" checked={onlyListed} onChange={(e) => setOnlyListed(e.target.checked)} className="mr-1" />
            仅看当前上榜
          </label>
          <span className="text-ui-caption text-ink-4">{filtered.length} 位</span>
        </div>
        <table className="dj-table">
          <thead>
            <tr>
              <th>排名</th>
              <th>演员</th>
              <th>上榜作品</th>
              <th>收录作品</th>
              <th>合计热度</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((actor) => (
              <tr key={actor.id}>
                <td className="dj-num">{actor.rank ? padRank(actor.rank) : "—"}</td>
                <td>
                  <IntentLink to={`/boards/actors/${encodeURIComponent(actor.id)}`}>{actor.name}</IntentLink>
                </td>
                <td className="dj-num">{actor.listed}</td>
                <td className="dj-num">{actor.works}</td>
                <td className="dj-num">{formatHeat(actor.heat)}</td>
                <td><IntentLink to={`/boards/actors/${encodeURIComponent(actor.id)}`}>详情</IntentLink></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
