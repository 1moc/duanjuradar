import { useLoaderData } from "react-router";
import { SEO_KEYWORDS, SITE } from "@aihot/site";
import { apiGet, cachedPage, pageHeaders } from "@aihot/web/lib/api.server";
import { pageReuse } from "@aihot/web/lib/page-reuse";
import { breadcrumbLd, pageMeta, webPageLd } from "@aihot/web/lib/seo";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import type { Screen } from "@aihot/web/components/shell/screens";
import { DataNote, FailureState, FilmGrid, Subnav, Switcher, VacantState, errorPayload, isFailure, type Failure } from "./ui.tsx";
import { SharePosterButton, SharePosterActions } from "./share-poster.tsx";

export const handle: Screen = { tab: "/boards", name: "榜单结构" };
export { pageHeaders as headers };
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

const BOARD_SWITCH = [
  { id: "hot", label: "综合热播榜" },
  { id: "real", label: "真人剧榜" },
  { id: "ai", label: "AI 剧榜" },
  { id: "comic", label: "漫剧榜" },
];

type Bucket = { bucket: string; count: number; heat_share?: number };
type BoardSplit = { label?: string; age?: Bucket[]; episodes?: Bucket[]; adaptation?: Array<{ platform: string; count: number }> };
type TrendPoint = { date: string; heat_share?: number; count?: number; known?: number };
type Recent = { id: string; title: string; first_visible?: string; first_on?: string; days?: number; cover?: string | null; heat?: number | null };
type Adapted = { id: string; title: string; platform?: string; work?: string; author?: string; best_rank?: number; heat?: number | null; cover?: string | null };

type StructureOk = {
  ok: true;
  fetchedAt?: string;
  date?: string | null;
  max_age_days?: number;
  boards?: Record<string, BoardSplit>;
  new_heat_trend?: Record<string, TrendPoint[]>;
  time_to_board?: { count?: number; median_days?: number; recent?: Recent[] };
  adapted?: Adapted[];
  board: string;
};

type Structure = StructureOk | Failure;

export async function loader({ request }: { request: Request }) {
  const board = new URL(request.url).searchParams.get("board") || "hot";
  const data = await apiGet<Structure>("/api/drama-boards/structure", { signal: request.signal }).catch(errorPayload);
  if (isFailure(data)) return cachedPage(60, data);
  const allowed = new Set(BOARD_SWITCH.map((b) => b.id));
  return cachedPage(60, { ...data, board: allowed.has(board) ? board : "hot" });
}

export function meta() {
  return pageMeta({
    title: "榜单结构 · 短剧榜单",
    description: "公开快照中的剧龄、集数、改编来源与上榜用时，不是实时统计。",
    path: "/boards/structure",
    keywords: SEO_KEYWORDS.boards,
    jsonLd: [
      webPageLd({ path: "/boards/structure", name: "榜单结构 · 短剧榜单", description: "公开快照中的剧龄、集数、改编来源与上榜用时，不是实时统计。", keywords: SEO_KEYWORDS.boards }),
      breadcrumbLd([{ name: SITE.name, path: "/" }, { name: "短剧榜单", path: "/boards" }, { name: "内容结构", path: "/boards/structure" }]),
    ],
  });
}

function pct(v?: number) {
  if (v == null || !Number.isFinite(v)) return "—";
  return `${(v * 100).toFixed(1)}%`;
}

function ShareBars({ rows, mode }: { rows: Bucket[]; mode: "count" | "heat_share" }) {
  const values = rows.map((r) => (mode === "count" ? r.count : r.heat_share ?? 0));
  const max = Math.max(1, ...values);
  return (
    <ul className="dj-bars">
      {rows.map((row) => {
        const value = mode === "count" ? row.count : row.heat_share ?? 0;
        return (
          <li key={row.bucket} className="dj-bar-row">
            <span>{row.bucket}</span>
            <span className="dj-bar"><i style={{ width: `${(value / max) * 100}%` }} /></span>
            <span className="num">{mode === "count" ? `${row.count} 部` : pct(row.heat_share)}</span>
          </li>
        );
      })}
    </ul>
  );
}

function TrendChart({ points }: { points: TrendPoint[] }) {
  const rows = points.filter((p) => p.date && p.heat_share != null);
  if (rows.length < 2) return <p className="mt-3 text-ui-label text-ink-4">这一期没有足够的走势记录。</p>;
  const w = 640, h = 180, pad = 28;
  const ys = rows.map((p) => p.heat_share ?? 0);
  const min = 0, max = Math.max(0.2, ...ys);
  const x = (i: number) => pad + (i / (rows.length - 1)) * (w - pad * 2);
  const y = (v: number) => h - pad - ((v - min) / (max - min)) * (h - pad * 2);
  const d = rows.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.heat_share ?? 0).toFixed(1)}`).join(" ");
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => min + t * (max - min)).filter((v) => v <= max + 1e-9);
  return (
    <svg className="dj-spark" viewBox={`0 0 ${w} ${h}`} role="img" aria-label="上线7天内新剧的热度占比走势">
      {ticks.map((v) => (
        <g key={v}>
          <line x1={pad} x2={w - pad} y1={y(v)} y2={y(v)} className="dj-spark-grid" />
          <text x={4} y={y(v) + 4} className="dj-spark-label">{pct(v)}</text>
        </g>
      ))}
      <path d={d} className="dj-spark-line" fill="none" />
      <text x={pad} y={h - 6} className="dj-spark-label">{rows[0]!.date}</text>
      <text x={w - pad} y={h - 6} className="dj-spark-label" textAnchor="end">{rows.at(-1)!.date}</text>
    </svg>
  );
}

export default function BoardsStructurePage() {
  const data = useLoaderData<typeof loader>();
  if (isFailure(data)) {
    return (
      <div className="pb-10">
        <PhoneBar back={{ to: "/boards", label: "短剧榜单" }} title="榜单结构" />
        <header className="pb-2 pt-3 lg:pt-1">
          <h1 data-page-title="" className="text-ui-heading-lg font-semibold leading-[1.3] text-ink">内容结构</h1>
          <Subnav current="/boards/structure" />
        </header>
        <FailureState data={data} />
        <DataNote />
      </div>
    );
  }
  const boardId = data.board;
  const split = data.boards?.[boardId];
  const label = BOARD_SWITCH.find((b) => b.id === boardId)?.label ?? split?.label ?? "综合热播榜";
  const age = split?.age ?? [];
  const episodes = split?.episodes ?? [];
  const adaptation = split?.adaptation ?? [];
  const trend = data.new_heat_trend?.[boardId] ?? [];
  const ttb = data.time_to_board;
  const ageTop = [...age].sort((a, b) => (b.heat_share ?? 0) - (a.heat_share ?? 0))[0];
  const epTop = [...episodes].sort((a, b) => (b.heat_share ?? 0) - (a.heat_share ?? 0))[0];
  const recent = ttb?.recent ?? [];
  const adapted = data.adapted ?? [];
  const empty = !split && !trend.length && !recent.length && !adapted.length;

  return (
    <div className="pb-10">
      <PhoneBar back={{ to: "/boards", label: "短剧榜单" }} title="榜单结构" actions={<SharePosterActions src="/og/boards/structure.png" title="榜单结构" fileName={`短剧雷达-榜单结构-${data.date ?? "快照"}.png`} />} />
      <header className="pb-2 pt-3 lg:pt-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h1 data-page-title="" className="text-ui-heading-lg font-semibold leading-[1.3] text-ink">内容结构</h1>
        <span className="hidden lg:inline"><SharePosterButton src="/og/boards/structure.png" title="榜单结构" fileName={`短剧雷达-榜单结构-${data.date ?? "快照"}.png`} /></span>
        </div>
        <p className="mt-1.5 text-ui-label leading-relaxed text-ink-3">从剧龄、集数和改编来源，观察不同榜单的内容构成。不是实时统计。</p>
        <Subnav current="/boards/structure" />
        <Switcher items={BOARD_SWITCH} current={boardId} href={(id) => `/boards/structure?board=${encodeURIComponent(id)}`} />
      </header>
      {empty ? <VacantState title="这一期没有可展示的结构数据" /> : (
        <>
          <div className="dj-stats">
            {ageTop ? <span>主要剧龄 {ageTop.bucket}（热度占比 {pct(ageTop.heat_share)}）</span> : null}
            {epTop ? <span>主要集数段 {epTop.bucket}（热度占比 {pct(epTop.heat_share)}）</span> : null}
            {ttb?.median_days != null ? <span>上榜用时中位数 {ttb.median_days} 天{ttb.count != null ? ` · ${ttb.count} 部历史样本` : ""}</span> : null}
            {data.max_age_days != null ? <span>新剧按上线 {data.max_age_days} 天内统计</span> : null}
            <span>注明改编 {adapted.length} 部（四榜去重）</span>
          </div>

          <div className="dj-split">
            <section>
              <h2 className="text-ui-body font-bold text-ink">{label}的剧龄分布</h2>
              <p className="mt-1 text-ui-caption text-ink-4">按上线天数分组，并给出部数与热度占比。</p>
              {age.length ? <ShareBars rows={age} mode="heat_share" /> : <p className="mt-3 text-ui-label text-ink-4">没有剧龄分组。</p>}
            </section>
            <section>
              <h2 className="text-ui-body font-bold text-ink">{label}的集数分布</h2>
              <p className="mt-1 text-ui-caption text-ink-4">按已公布总集数分组。</p>
              {episodes.length ? <ShareBars rows={episodes} mode="heat_share" /> : <p className="mt-3 text-ui-label text-ink-4">没有集数分组。</p>}
            </section>
          </div>

          <div className="dj-split">
            <section>
              <h2 className="text-ui-body font-bold text-ink">改编来源</h2>
              <p className="mt-1 text-ui-caption text-ink-4">{label}中已标注的来源（按部数）。</p>
              {adaptation.length ? (
                <ul className="dj-bars">
                  {adaptation.map((row) => {
                    const max = Math.max(1, ...adaptation.map((r) => r.count));
                    return (
                      <li key={row.platform} className="dj-bar-row">
                        <span>{row.platform}</span>
                        <span className="dj-bar"><i style={{ width: `${(row.count / max) * 100}%` }} /></span>
                        <span className="num">{row.count} 部</span>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="mt-3 text-ui-label text-ink-4">没有改编来源记录。</p>}
            </section>
            <section>
              <h2 className="text-ui-body font-bold text-ink">新剧热度占比走势</h2>
              <p className="mt-1 text-ui-caption text-ink-4">上线 {data.max_age_days ?? 7} 天内新剧在{label}中的热度占比。</p>
              <TrendChart points={trend} />
            </section>
          </div>

          {adapted.length > 0 && (
            <section className="pt-8">
              <h2 className="text-ui-body font-bold text-ink">注明改编的在榜作品</h2>
              <p className="mt-1 text-ui-caption text-ink-4">来自快照里标注了原著平台或作品名的条目，四榜去重。</p>
              <FilmGrid
                items={adapted.map((item) => ({
                  id: item.id,
                  title: item.title,
                  cover: item.cover,
                  heat: item.heat,
                  meta: [item.platform, item.work, item.author ? `作者 ${item.author}` : null, item.best_rank != null ? `最好第 ${item.best_rank}` : null].filter(Boolean).join(" · ") || null,
                }))}
                initial={12}
              />
            </section>
          )}

          {recent.length > 0 && (
            <section className="pt-8">
              <h2 className="text-ui-body font-bold text-ink">近期首次上榜</h2>
              <p className="mt-1 text-ui-caption text-ink-4">从上线日到首次进入官方榜的间隔。用时按快照日期计算。</p>
              <FilmGrid
                items={recent.filter((item) => item.id && item.title).map((item) => ({
                  id: item.id,
                  title: item.title,
                  cover: item.cover,
                  heat: item.heat,
                  meta: [item.first_visible ? `上线 ${item.first_visible}` : null, item.first_on ? `首次上榜 ${item.first_on}` : null, item.days != null ? `用时 ${item.days} 天` : null].filter(Boolean).join(" · ") || null,
                }))}
                initial={12}
              />
            </section>
          )}
        </>
      )}
      <DataNote date={data.date ?? null} />
    </div>
  );
}
