import { useLoaderData } from "react-router";
import { SEO_KEYWORDS, SITE } from "@aihot/site";
import { apiGet, cachedPage, pageHeaders } from "@aihot/web/lib/api.server";
import { pageReuse } from "@aihot/web/lib/page-reuse";
import { breadcrumbLd, pageMeta, webPageLd } from "@aihot/web/lib/seo";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import { IconChevronRight } from "@aihot/web/components/icons";
import { DataNote, FailureState, PlatformSwitch, Poster, VacantState, errorPayload, isFailure, padRank, rankColor, type Failure } from "./ui.tsx";

export { pageHeaders as headers };
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

type Lead = {
  id: string;
  rank: number;
  title: string;
  cover: string | null;
  tags: string[];
  heatText: string | null;
  heatKind: "period" | "peak" | null;
  move?: "up" | "down" | "flat" | "first" | "returning" | "new" | null;
  delta?: number | null;
  moveText?: string | null;
};

type Board = {
  id: string;
  label: string;
  shortLabel: string;
  date: string | null;
  previousPeriod?: string | null;
  compareText?: string | null;
  href: string;
  count: number;
  lead: Lead[];
  tags: Array<{ name: string; count: number; share: string | null }>;
  highlight: string;
  leaderId: string | null;
  cover: string | null;
};

type OverviewOk = {
  ok: true;
  fetchedAt: string;
  boards: Board[];
};

type Overview = OverviewOk | Failure;

export async function loader({ request }: { request: Request }) {
  const data = await apiGet<Overview>("/api/drama-boards/lppdj/overview", { signal: request.signal }).catch(errorPayload);
  return cachedPage(60, data);
}

export function meta() {
  const description = "绿泡泡短剧榜总览：热榜、口碑榜、漫剧榜、总榜、新剧榜、热搜榜各自的榜首、较多题材和前几名。有上一期的分榜写出上升、下降、首次上榜、回榜和落榜，并写明比较的两个榜期。";
  return pageMeta({
    title: "榜单总览 · 绿泡泡短剧榜",
    description,
    path: "/boards/lppdj",
    keywords: SEO_KEYWORDS.boards,
    jsonLd: [
      webPageLd({ path: "/boards/lppdj", name: "榜单总览 · 绿泡泡短剧榜", description, keywords: SEO_KEYWORDS.boards, type: "CollectionPage" }),
      breadcrumbLd([{ name: SITE.name, path: "/" }, { name: "短剧榜单", path: "/boards" }, { name: "绿泡泡短剧榜", path: "/boards/lppdj" }]),
    ],
  });
}

function dateLine(boards: Board[]): string {
  const groups = new Map<string, string[]>();
  for (const board of boards) {
    const date = board.date ?? "日期未提供";
    const key = board.previousPeriod ? `${date}，对比 ${board.previousPeriod}` : `${date}，没有上一期`;
    const names = groups.get(key) ?? [];
    names.push(board.label);
    groups.set(key, names);
  }
  const parts = [...groups.entries()].map(([key, names]) => `${names.join("、")} ${key}`);
  const rule = boards.some((board) => !board.previousPeriod) ? "没有上一期的不写升降。" : "";
  return `${parts.join("。")}。${rule}`;
}

function moveClass(move: Lead["move"]): string {
  if (move === "up" || move === "first" || move === "returning") return "dj-rank-change is-up";
  if (move === "down") return "dj-rank-change is-down";
  return "dj-rank-change";
}

function tagLine(tags: Board["tags"]): string {
  return tags.map((tag) => tag.share ? `${tag.name} ${tag.count} 部（${tag.share}）` : `${tag.name} ${tag.count} 部`).join("、");
}

export default function LppOverviewPage() {
  const data = useLoaderData<typeof loader>();
  return (
    <div className="pb-10">
      <PhoneBar back={{ to: "/boards", label: "短剧榜单" }} title="榜单总览" />
      <header className="pb-2 pt-3 lg:pt-1">
        <h1 data-page-title="" className="text-ui-heading-lg font-semibold leading-[1.3] text-ink">榜单总览</h1>
        <p className="mt-1.5 text-ui-label leading-relaxed text-ink-3">绿泡泡短剧榜先看六个分榜。热榜这里用日榜 · 全部。口碑榜、漫剧榜、总榜、新剧榜、热搜榜没有日周月和全部/真人/AI。</p>
        {data.ok ? <p className="mt-1.5 text-ui-label leading-relaxed text-ink-3">{dateLine(data.boards)}</p> : null}
        <PlatformSwitch current="lppdj" />
      </header>
      {isFailure(data) ? <FailureState data={data} /> : (
        <>
          <section className="pt-8" aria-labelledby="lpp-spots">
            <h2 id="lpp-spots" className="text-ui-body font-bold text-ink">本期看点</h2>
            <div className="dj-spots">
              {data.boards.map((board) => {
                const inner = (
                  <>
                    {board.cover ? <Poster src={board.cover} title="" /> : <div className="dj-poster-ph" aria-hidden="true" />}
                    <div>
                      <p className="dj-spot-kicker">{board.shortLabel}</p>
                      <p>{board.highlight}</p>
                    </div>
                  </>
                );
                return board.leaderId ? (
                  <IntentLink key={board.id} className="dj-spot" to={`/boards/dramas/${encodeURIComponent(board.leaderId)}`}>{inner}</IntentLink>
                ) : (
                  <div key={board.id} className="dj-spot">{inner}</div>
                );
              })}
            </div>
            <p className="dj-spot-note">根据本期榜单和题材部数整理，未调用模型，也未编写数据里没有的情节或因果。</p>
          </section>
          <div className="grid gap-6 pt-8 lg:grid-cols-2">
            {data.boards.map((board) => (
              <section key={board.id} aria-labelledby={`lpp-board-${board.id}`} className="min-w-0">
                <div className="flex items-baseline justify-between gap-3">
                  <h2 id={`lpp-board-${board.id}`} className="text-ui-body font-bold text-ink">{board.label}</h2>
                  <p className="text-ui-caption text-ink-4">{board.date ?? "日期未提供"} · {board.count} 部</p>
                </div>
                {board.compareText ? <p className="mt-1 text-ui-caption leading-relaxed text-ink-3" data-rank-compare="">{board.compareText}</p> : null}
                {board.lead.length === 0 ? <VacantState title={`${board.shortLabel}暂无排名`} /> : (
                  <ul className="mt-3 divide-y divide-line-soft overflow-hidden rounded-card border border-line bg-surface">
                    {board.lead.map((row) => (
                      <li key={row.id} className="flex items-start gap-3 py-3 pl-3 pr-3">
                        <span className={`w-8 shrink-0 pt-0.5 text-ui-body font-bold num ${rankColor(row.rank)}`}>{padRank(row.rank)}</span>
                        <IntentLink to={`/boards/dramas/${encodeURIComponent(row.id)}`} className="dj-row-poster" aria-hidden={!row.cover}>
                          <Poster src={row.cover} title={row.title} />
                        </IntentLink>
                        <span className="min-w-0 flex-1">
                          <IntentLink to={`/boards/dramas/${encodeURIComponent(row.id)}`} className="block text-ui-body-plus font-semibold text-ink hover:text-accent">{row.title}</IntentLink>
                          {row.tags[0] ? <span className="mt-0.5 block text-ui-caption text-ink-4">{row.tags[0]}</span> : null}
                          <span className="mt-1 block text-ui-caption-lg text-ink-4">
                            {row.heatKind === "peak" ? "历史最高热度" : row.heatKind === "period" ? "本期热度" : "热度"} {row.heatText || "未提供"}
                            {row.moveText ? <span className={`ml-2 ${moveClass(row.move)}`}>{row.moveText}</span> : null}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-2">
                  <IntentLink to={board.href} className="inline-flex items-center gap-1 text-ui-caption-lg font-medium text-accent">
                    查看完整{board.shortLabel}
                    <IconChevronRight size={14} />
                  </IntentLink>
                </p>
                {board.tags.length > 0 ? <p className="mt-1 text-ui-caption text-ink-4">较多题材：{tagLine(board.tags)}</p> : <p className="mt-1 text-ui-caption text-ink-4">题材统计里没有可展示的部数。</p>}
              </section>
            ))}
          </div>
        </>
      )}
      <DataNote partner="lppdj" />
    </div>
  );
}
