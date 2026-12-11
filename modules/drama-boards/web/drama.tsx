import { useLoaderData } from "react-router";
import { useEffect, useRef, useState } from "react";
import { SEO_KEYWORDS, SITE } from "@aihot/site";
import { cachedPage, loadOr404, pageHeaders } from "@aihot/web/lib/api.server";
import { pageReuse } from "@aihot/web/lib/page-reuse";
import { breadcrumbLd, pageMeta, webPageLd } from "@aihot/web/lib/seo";
import { copyText } from "@aihot/web/lib/clipboard";
import { PhoneBar, BarButton } from "@aihot/web/components/shell/PhoneBar";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import { IconCopy } from "@aihot/web/components/icons";
import type { Screen } from "@aihot/web/components/shell/screens";
import { dramaProfileText, observationNote, type PlatformId } from "../geo-facts.ts";
import { BOARD_NAMES, KIND_LABEL, formatHeat, formatWan } from "./format.ts";
import { DataNote } from "./ui.tsx";
import { SharePosterActions, SharePosterButton } from "./share-poster.tsx";
import "./catalog-edition.css";

export const handle: Screen = { tab: "/boards", name: "剧集" };
export { pageHeaders as headers };
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

type Credit = { id: string; name: string; role: string | null; portrait: string | null };
type Related = { id: string; title: string; reason: "cast" | "tag"; poster: string | null };
type Point = { date?: string; heat?: number; fav?: number; like?: number; rating?: number; binge?: number; ranks?: Record<string, number> };
type Field = { label: string; value: string };
type Chapter = { index: number; title: string; likeNum: number | null; videoStarsNum?: string | null; duration?: number | null; locked: boolean | null };
type Drama = {
  ok: true;
  id: string;
  title: string;
  url: string | null;
  watch_url?: string | null;
  kind?: string | null;
  meta: {
    tags: string[];
    detail_tags?: string[];
    synopsis?: string | null;
    cover?: string | null;
    first_visible?: string | null;
    episodes?: number | null;
    first_seen?: string | null;
    last_seen?: string | null;
  };
  best_ranks: Record<string, number>;
  ranks?: Record<string, number>;
  metrics?: { heat: number | null; fav: number | null; like: number | null; rating: number | null };
  latest: Record<string, unknown>;
  points: Point[];
  credits?: Credit[];
  related?: Related[];
  fetchedAt?: string;
  date?: string | null;
  platform?: "hongguo" | "douyin" | "hema" | "xifan" | "lppdj";
  chart?: Array<{ label: string; period: string | null; previousPeriod?: string | null; rank: number | null; previousRank?: number | null; move?: string | null; delta?: number | null; moveText?: string | null; heatText: string | null; heatKind?: "period" | "peak" | null; href: string }>;
  profileText?: string | null;
  movementText?: string | null;
  trendNote?: string | null;
  trends?: LppTrendSeries[];
  theater?: string | null;
  sourceName?: string | null;
  fields?: Field[];
  chapters?: Chapter[];
  followCount?: string | null;
  playViewText?: string | null;
  bingeWatchNumber?: number | null;
  provider?: string | null;
  externalId?: string | null;
  qualification?: string | null;
  statusDesc?: string | null;
  officialSite?: string | null;
  account?: string | null;
  play_vv?: number | null;
  hot_rank?: number | null;
  new_rank?: number | null;
  counterpart?: { id: string; title: string } | null;
};


function realSynopsis(value?: string | null): string | null {
  const text = value?.replace(/\s+/g, " ").trim() ?? "";
  if (!text || text === "STORY" || text === "本剧暂无公开简介。" || text === "暂无简介") return null;
  return text;
}

function dramaHasSubstance(data: Drama): boolean {
  return Boolean(realSynopsis(data.meta.synopsis) || (data.credits?.length ?? 0) > 0);
}

function tvSeriesLd(data: Drama) {
  const synopsis = realSynopsis(data.meta.synopsis);
  const actors = (data.credits ?? []).filter((c) => c.name);
  if (!synopsis && !actors.length) return null;
  return {
    "@context": "https://schema.org",
    "@type": "TVSeries",
    name: data.title,
    ...(synopsis ? { description: synopsis } : {}),
    ...(data.meta.cover ? { image: data.meta.cover } : {}),
    ...(data.meta.episodes != null ? { numberOfEpisodes: data.meta.episodes } : {}),
    ...(data.meta.first_visible ? { datePublished: data.meta.first_visible } : {}),
    ...(data.meta.tags.length ? { genre: data.meta.tags } : {}),
    ...(actors.length ? { actor: actors.map((c) => ({
      "@type": "Person",
      name: c.name,
    })) } : {}),
  };
}

export async function loader({ request, params }: { request: Request; params: { id: string } }) {
  const data = await loadOr404<Drama>(`/api/drama-boards/dramas/${encodeURIComponent(params.id)}`, { signal: request.signal });
  return cachedPage(60, data);
}

function numericDeltas(latest: Record<string, unknown> | undefined): Record<string, number | null> | null {
  const raw = latest?.deltas;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const out: Record<string, number | null> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
  }
  return out;
}

function dramaFacts(data: Drama) {
  if (data.platform === "lppdj") return { profile: data.profileText ?? "", movement: data.movementText ?? "" };
  const platform: PlatformId | null = data.platform === "douyin" || data.platform === "hema" || data.platform === "xifan" || data.platform === "hongguo"
    ? data.platform
    : "hongguo";
  return dramaProfileText({
    platform,
    episodes: data.meta.episodes,
    launchedOn: data.meta.first_visible,
    snapshotDate: data.date ?? data.meta.last_seen,
    ranks: data.ranks,
    points: data.points,
    deltas: numericDeltas(data.latest),
    hotRank: data.hot_rank,
    newRank: data.new_rank,
  });
}

export function meta({ loaderData }: { loaderData?: Drama }) {
  if (!loaderData) return [{ title: `${SITE.name}` }, { name: "robots", content: "noindex" }];
  const synopsis = realSynopsis(loaderData.meta.synopsis);
  const facts = dramaFacts(loaderData);
  const desc = (`${facts.profile} ${facts.movement} ${synopsis || `${loaderData.title}的公开快照条目，含已发布排名与标签。不是实时排行，也不表示本站评分。`}`).replace(/\s+/g, " ").trim().slice(0, 160);
  const series = tvSeriesLd(loaderData);
  return pageMeta({
    title: loaderData.platform === "lppdj" ? `${loaderData.title} · 绿泡泡短剧` : `${loaderData.title} · 剧集`,
    description: desc,
    path: `/boards/dramas/${loaderData.id}`,
    keywords: SEO_KEYWORDS.library,
    type: "website",
    noindex: !dramaHasSubstance(loaderData),
    jsonLd: [
      webPageLd({ path: `/boards/dramas/${loaderData.id}`, name: `${loaderData.title} · 剧集`, description: desc, keywords: SEO_KEYWORDS.library }),
      breadcrumbLd([
        { name: SITE.name, path: "/" },
        { name: "短剧榜单", path: "/boards" },
        { name: loaderData.platform === "lppdj" ? "绿泡泡短剧库" : "短剧库", path: loaderData.platform === "lppdj" ? "/boards/library/lppdj" : "/boards/library" },
        { name: loaderData.title, path: `/boards/dramas/${loaderData.id}` },
      ]),
      {
        "@context": "https://schema.org",
        "@type": "WebPage",
        name: loaderData.title,
        url: undefined,
        description: desc,
        isBasedOn: loaderData.url || undefined,
      },
      ...(series ? [series] : []),
    ],
  });
}

const RANK_LABEL: Record<string, string> = { hot: "综合榜", real: "真人榜", ai: "AI榜", comic: "漫剧榜" };

type LppTrendPoint = { period: string; rank: number; heat: number | null; heatText: string | null };
type LppTrendSeries = { id: string; label: string; points: LppTrendPoint[] };

function splitCount(n: number | null | undefined): { value: string; unit: string } {
  const text = formatHeat(n);
  const match = /^(.*?)(亿|万)$/.exec(text);
  return match ? { value: match[1]!, unit: match[2]! } : { value: text, unit: "" };
}

function verifiedDouyinLink(id: string, value?: string | null) {
  if (!id || !value) return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (host !== "www.iesdouyin.com" && host !== "iesdouyin.com") return null;
    if (!url.pathname.includes(id) && url.searchParams.get("object_id") !== id) return null;
    return url.href;
  } catch {
    return null;
  }
}

function officialSiteHref(value?: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || (host !== "www.youlishipin.com" && host !== "youlishipin.com")) return null;
    return url.href;
  } catch {
    return null;
  }
}

function verifiedPartnerLink(platform: "hema" | "xifan", id: string, value?: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    if (/\.(?:mp4|m3u8)(?:$|\?)/i.test(url.pathname) || url.pathname.includes("video302")) return null;
    const host = url.hostname.toLowerCase();
    if (platform === "hema") {
      return host === "www.kuaikaw.cn" && url.pathname === `/drama/${id.slice(3)}` ? url.href : null;
    }
    if (host === "youlishipin.com" || host.endsWith(".youlishipin.com") || host.endsWith(".heytapmobi.com")) return url.href;
    return null;
  } catch {
    return null;
  }
}

function verifiedHongguoLink(value?: string | null) {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && (url.hostname === "hongguoduanju.com" || url.hostname.endsWith(".hongguoduanju.com"))
      && !url.username && !url.password && !url.port ? url.href : null;
  } catch {
    return null;
  }
}

export default function DramaDetailPage() {
  const data = useLoaderData<typeof loader>();
  const [copied, setCopied] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);
  const douyin = data.platform === "douyin";
  const lpp = data.platform === "lppdj";
  const partner = data.platform === "hema" || data.platform === "xifan" ? data.platform : null;
  const watch = lpp ? null : partner ? verifiedPartnerLink(partner, data.id, data.watch_url) : douyin ? verifiedDouyinLink(data.id, data.watch_url) : verifiedHongguoLink(data.watch_url);
  const libraryTo = lpp ? "/boards/library/lppdj" : partner === "hema" ? "/boards/library/hema" : partner === "xifan" ? "/boards/library/xifan" : douyin ? "/boards/library/douyin" : "/boards/library";
  const libraryLabel = lpp ? "绿泡泡短剧库" : partner === "hema" ? "河马剧库" : partner === "xifan" ? "西饭剧库" : douyin ? "抖音剧库" : "短剧库";
  const kind = data.kind ? (KIND_LABEL[data.kind] ?? data.kind) : null;
  const metrics = data.metrics ?? { heat: null, fav: null, like: null, rating: null };
  const kpis: Array<[string, string, string]> = lpp || partner
    ? (data.fields ?? []).slice(0, 4).map((field) => [field.label, field.value, ""] as [string, string, string])
    : douyin
    ? [
        data.play_vv != null ? ["累计播放", splitCount(data.play_vv).value, splitCount(data.play_vv).unit] as [string, string, string] : null,
        metrics.fav != null ? ["累计收藏", splitCount(metrics.fav).value, splitCount(metrics.fav).unit] as [string, string, string] : null,
        metrics.heat != null ? ["热度值", splitCount(metrics.heat).value, splitCount(metrics.heat).unit] as [string, string, string] : null,
      ].filter((row): row is [string, string, string] => row != null)
    : [
        ["最近热度", formatWan(metrics.heat).value, formatWan(metrics.heat).unit],
        ["累计收藏", formatWan(metrics.fav).value, formatWan(metrics.fav).unit],
        ["累计点赞", formatWan(metrics.like).value, formatWan(metrics.like).unit],
        ["平台评分", metrics.rating != null && Number.isFinite(metrics.rating) ? metrics.rating.toFixed(1) : "—", ""],
      ];
  const boardKeys = ["hot", "real", "ai", "comic"] as const;
  const current = data.ranks ?? {};
  const credits = data.credits ?? [];
  const snapshotDate = data.date ?? data.meta.last_seen ?? null;
  async function copyLink() {
    await copyText(window.location.href);
    setCopied(true);
  }
  const facts = dramaFacts(data);
  const metaLine = lpp
    ? [data.meta.tags.slice(0, 3).join(" / ") || null, data.meta.episodes != null ? `${data.meta.episodes} 集` : null, data.theater, data.sourceName && data.sourceName !== data.theater ? data.sourceName : null].filter(Boolean).join("　/　")
    : partner
    ? [data.meta.tags.slice(0, 3).join(" / ") || null, data.meta.episodes != null ? `${data.meta.episodes} 集` : null, data.statusDesc, partner === "xifan" && data.provider ? `${data.provider} · ${data.externalId}` : null].filter(Boolean).join("　/　")
    : douyin
    ? [data.meta.tags.slice(0, 3).join(" / ") || null, data.meta.episodes != null ? `${data.meta.episodes} 集` : null, data.account ? `账号 ${data.account}` : null].filter(Boolean).join("　/　")
    : [kind, data.meta.episodes != null ? `${data.meta.episodes} 集` : null, data.meta.first_visible ? `${data.meta.first_visible} 上线` : null].filter(Boolean).join("　/　");
  return (
    <div className="dc-detail pb-10">
      <PhoneBar
        back={{ to: libraryTo, label: libraryLabel }}
        title={data.title}
        actions={partner || lpp ? <BarButton label={copied ? "已复制" : "复制链接"} onClick={copyLink}><IconCopy size={20} /></BarButton> : <SharePosterActions src={`/og/boards/dramas/${encodeURIComponent(data.id)}.png`} title={data.title} fileName={`短剧雷达-${data.title}.png`} extraBar={<BarButton label={copied ? "已复制" : "复制链接"} onClick={copyLink}><IconCopy size={20} /></BarButton>} />}
      />
      <div className="dj-crumb dc-detail-crumb pt-3 lg:pt-1">
        <span>
          <IntentLink to="/boards">短剧榜单</IntentLink>
          <span> / </span>
          <IntentLink to={libraryTo}>{libraryLabel}</IntentLink>
          <span> / </span>
          <span>剧集详情</span>
        </span>
        {snapshotDate ? <span className="dc-count">快照日期 · <time dateTime={snapshotDate}>{snapshotDate}</time></span> : null}
      </div>
      <section className="dc-detail-hero">
        <div className="dc-detail-cover">
          {data.meta.cover && !coverFailed ? (
            <img src={data.meta.cover} alt={`${data.title}的海报`} width={135} height={180} decoding="async" referrerPolicy="no-referrer" onError={() => setCoverFailed(true)} />
          ) : (
            <span className="dc-cover-placeholder" aria-hidden="true">暂无海报</span>
          )}
        </div>
        <div className="min-w-0">
          <p className="dc-kicker">{lpp ? "绿泡泡短剧 / 剧集详情" : "DRAMA PROFILE / 公开快照"}</p>
          <h1 data-page-title="">{data.title}</h1>
          {metaLine ? <p className="metadata">{metaLine}</p> : null}
          {facts.profile ? <p className="mt-2 text-ui-label leading-relaxed text-ink-2" data-rank-profile="">{facts.profile}</p> : null}
          {facts.movement ? <p className="mt-1 text-ui-label leading-relaxed text-ink-3" data-rank-movement="">{facts.movement}</p> : null}
          <div className="dc-detail-tags">
            {data.meta.tags.map((tag) => <span key={tag}>{tag}</span>)}
            {(data.meta.detail_tags ?? []).filter((t) => !data.meta.tags.includes(t)).slice(0, 6).map((tag) => <span key={tag}>{tag}</span>)}
          </div>
          <div className="dc-detail-actions">
            {lpp ? (
              <LppFindGuide title={data.title} />
            ) : watch ? (
              <a className="dc-watch" href={watch} target="_blank" rel="noopener noreferrer" data-watch-cta="">
                {partner ? null : <img src={douyin ? "/douyin-logo.svg" : "/boards-app/assets/hongguo-app-logo.png"} width={20} height={20} alt={douyin ? "抖音" : "红果短剧"} />}
                {partner === "hema" ? "去河马观看" : partner === "xifan" ? "去西饭观看" : douyin ? "去抖音观看" : "去红果观看"}
              </a>
            ) : (
              <p>{partner === "xifan" ? "西饭没有公开的单剧网页，不能从这里跳到这一部。" : partner === "hema" ? "暂无已核对的河马观看链接" : douyin ? "暂无已收录的抖音观看链接" : "暂无已收录的红果观看链接"}</p>
            )}
            {partner === "xifan" && officialSiteHref(data.officialSite) ? <a className="dc-cast-jump" href={officialSiteHref(data.officialSite)!} target="_blank" rel="noopener noreferrer">西饭官网</a> : null}
            {partner || lpp ? null : <span className="hidden lg:inline-flex items-center"><SharePosterButton src={`/og/boards/dramas/${encodeURIComponent(data.id)}.png`} title={data.title} fileName={`短剧雷达-${data.title}.png`} /></span>}
            {lpp && data.externalId ? <p className="text-ui-caption text-ink-4">playletId {data.externalId}</p> : null}
            {credits.length > 0 ? <a className="dc-cast-jump" href="#cast">演员表（{credits.length}）</a> : null}
          </div>
        </div>
      </section>
      <dl className="dc-detail-kpis">
        {kpis.map(([label, value, unit]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd><strong>{value}</strong>{unit ? <small>{unit}</small> : null}</dd>
            <span>{value === "—" ? "快照未提供" : "平台快照"}</span>
          </div>
        ))}
      </dl>
      <div className="dc-detail-body">
        <section className="dj-panel">
          {lpp ? <LppTrend data={data} /> : partner ? <PartnerTrend data={data} /> : <TrendChart points={data.points} rankLabels={douyin ? { hot: "热剧榜", newest: "新剧榜" } : undefined} />}
        </section>
        <div className="dc-detail-side">
        {lpp ? <SynopsisPanel text={data.meta.synopsis} empty="暂无简介" /> : null}
        <section className="dj-panel">
          <div className="dj-brandline"><h2>榜单记录</h2><span className="small-en">RECORD</span></div>
          <table className="dj-rank-record">
            <thead><tr><th>榜单</th><th>本期</th><th>{lpp ? "榜期" : "最好"}</th><th>{lpp ? "热度" : "在榜"}</th></tr></thead>
            <tbody>
              {lpp ? (
                (data.chart ?? []).map((row) => (
                  <tr key={row.label}>
                    <td><IntentLink to={row.href}>{row.label}</IntentLink></td>
                    <td>
                      <b>{row.rank != null ? `#${row.rank}` : "—"}</b>
                      {row.moveText ? <span className="mt-0.5 block text-ui-caption leading-snug text-ink-3">{row.moveText}</span> : null}
                    </td>
                    <td>{row.period || "—"}</td>
                    <td>{row.rank == null ? "—" : row.heatKind === "peak" ? `历史最高 ${row.heatText}` : (row.heatText || "未提供")}</td>
                  </tr>
                ))
              ) : partner ? (
                <tr>
                  <td>{partner === "hema" ? "河马栏目" : "西饭题材"}</td>
                  <td colSpan={3}>按来源顺序，没有官方名次</td>
                </tr>
              ) : douyin ? (
                <>
                  <tr>
                    <td><IntentLink to="/boards/lists/douyin">热剧榜</IntentLink></td>
                    <td><b>{data.hot_rank != null ? `#${data.hot_rank}` : "—"}</b></td>
                    <td>—</td>
                    <td>—</td>
                  </tr>
                  <tr>
                    <td><IntentLink to="/boards/lists/douyin?list=new">新剧榜</IntentLink></td>
                    <td><b>{data.new_rank != null ? `#${data.new_rank}` : "—"}</b></td>
                    <td>—</td>
                    <td>—</td>
                  </tr>
                </>
              ) : boardKeys.map((key) => {
                const days = data.points.filter((p) => Number.isFinite(p.ranks?.[key])).length;
                const now = current[key];
                const best = data.best_ranks[key];
                return (
                  <tr key={key}>
                    <td><IntentLink to={`/boards/lists/${key}`}>{BOARD_NAMES[key] ?? key}</IntentLink></td>
                    <td><b>{now != null ? `#${now}` : "—"}</b></td>
                    <td>{best != null ? `#${best}` : "—"}</td>
                    <td>{days} 期</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
        {lpp ? null : <SynopsisPanel text={data.meta.synopsis} empty="本剧暂无公开简介。" />}
        </div>
      </div>
      <div className="dj-dossier">
        <section id="cast" className="dj-panel">
          <div className="dj-brandline"><h2>演员与角色</h2>{lpp ? null : <IntentLink to="/boards/actors">查看演员榜</IntentLink>}</div>
          {credits.length ? (
            <div className="dj-credit-grid">
              {credits.map((c) => {
                const named = partner ? (
                  <span className="dj-credit-entry">
                    <span className="dj-face">{c.name.slice(0, 1)}</span>
                    <div><b>{c.name}</b><small>来源署名</small></div>
                  </span>
                ) : (
                  <IntentLink to={`/boards/actors/${encodeURIComponent(c.id)}`} className="dj-credit-entry">
                    {c.portrait ? <img src={c.portrait} alt={`${c.name}的照片`} /> : <span className="dj-face">{c.name.slice(0, 1)}</span>}
                    <div><b>{c.name}</b><small>{c.role ? `饰 ${c.role}` : "参演"}</small></div>
                  </IntentLink>
                );
                return <span key={c.id}>{named}</span>;
              })}
            </div>
          ) : <p>{lpp ? "这份资料没有演员署名。" : "快照里暂无演员署名。"}</p>}
        </section>
        <section className="dj-panel">
          <h2>相关短剧</h2>
          {(data.related ?? []).length ? (
            <div className="dj-related mt-3">
              {data.related!.map((r) => (
                <IntentLink key={r.id} to={`/boards/dramas/${encodeURIComponent(r.id)}`}>
                  <small>{r.reason === "cast" ? "同演员" : "同题材"}</small>
                  <b>{r.title}</b>
                </IntentLink>
              ))}
            </div>
          ) : <p className="mt-2">快照里没有可对照的关联作品。</p>}
        </section>
      </div>
      <div className="mt-4 hidden lg:block">
        <button type="button" onClick={copyLink} className="text-ui-label text-ink-3 hover:text-ink">{copied ? "链接已复制" : "复制本页链接"}</button>
      </div>
      {data.counterpart ? (
        <section className="dj-panel mt-4">
          <div className="dj-brandline"><h2>{douyin ? "红果剧库中的同名剧目" : "抖音剧库中的同名剧目"}</h2></div>
          <p className="mt-2"><IntentLink to={`/boards/dramas/${encodeURIComponent(data.counterpart.id)}`} className="font-semibold text-accent hover:underline">{data.counterpart.title}</IntentLink></p>
        </section>
      ) : null}
      {(data.chapters ?? []).length > 0 ? (
        <section className="dj-panel mt-4">
          <div className="dj-brandline"><h2>分集</h2><span className="small-en">EPISODES</span></div>
          <ul className="mt-3 divide-y divide-line-soft text-ui-label text-ink-2">
            {(data.chapters ?? []).slice(0, 12).map((chapter) => (
              <li key={chapter.index} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <span>{chapter.title}</span>
                <span className="text-ui-caption text-ink-4">
                  {chapter.likeNum != null ? `点赞 ${chapter.likeNum.toLocaleString("zh-CN")}` : ""}
                  {chapter.duration != null ? ` · ${Math.round(chapter.duration)} 秒` : ""}
                  {chapter.videoStarsNum ? ` · 星标展示 ${chapter.videoStarsNum}` : ""}
                  {chapter.locked ? " · 锁定" : ""}
                </span>
              </li>
            ))}
          </ul>
          {(data.chapters ?? []).length > 12 ? <p className="mt-2 text-ui-caption text-ink-4">共 {(data.chapters ?? []).length} 集，这里列出前 12 集。不提供播放地址。</p> : <p className="mt-2 text-ui-caption text-ink-4">不提供播放地址。</p>}
          {partner === "hema" && (data.chapters ?? []).some((chapter) => chapter.videoStarsNum) ? <p className="mt-1 text-ui-caption text-ink-4">星标展示是来源原文字段，没有被当成播放量或收藏。</p> : null}
        </section>
      ) : null}
      <DataNote date={snapshotDate} douyin={douyin} partner={lpp ? "lppdj" : partner} />
    </div>
  );
}

function SynopsisPanel({ text, empty }: { text?: string | null; empty: string }) {
  return (
    <section id="story" className="dj-panel">
      <div className="dj-brandline"><h2>剧情简介</h2><span className="small-en">STORY</span></div>
      <p data-synopsis="">{text || empty}</p>
    </section>
  );
}

function LppFindGuide({ title }: { title: string }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  const returnRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open]);
  function show() {
    returnRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setOpen(true);
  }
  function hide() {
    setOpen(false);
    returnRef.current?.focus();
  }
  async function copyTitle() {
    try {
      await copyText(title);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }
  return (
    <>
      <button type="button" className="dc-watch lpp-find-trigger" aria-haspopup="dialog" aria-controls="lpp-find-dialog" onClick={show}>
        <WechatMark />
        <span>去微信绿泡泡观看</span>
      </button>
      <button type="button" className="lpp-find-hint" aria-haspopup="dialog" aria-controls="lpp-find-dialog" onClick={show}>查看找剧步骤</button>
      {open ? (
        <div className="lpp-find-overlay" id="lpp-find-overlay" onClick={(event) => { if (event.target === event.currentTarget) hide(); }}>
          <div className="dj-panel lpp-find-dialog" id="lpp-find-dialog" role="dialog" aria-modal="true" aria-labelledby="lpp-find-title">
            <div className="lpp-find-handle" aria-hidden="true" />
            <div className="dj-brandline lpp-find-head">
              <h2 id="lpp-find-title">在微信找这部剧</h2>
              <button type="button" className="lpp-find-close" aria-label="关闭" ref={closeRef} onClick={hide}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </div>
            <ol className="lpp-find-steps">
              <li><span className="lpp-find-num" aria-hidden="true">1</span><p><strong>推荐：微信搜一搜。</strong>打开微信，搜索「绿泡泡短剧」，进入腾讯的小程序，再粘贴下方剧名搜索。</p></li>
              <li><span className="lpp-find-num" aria-hidden="true">2</span><p><strong>备用：发现 → 看一看。</strong>如果你的微信里显示「短剧」入口，可以从那里浏览；没看到就用上面的搜索方式。</p></li>
            </ol>
            <div className="lpp-find-name-block">
              <p className="lpp-find-name-label">搜索剧名</p>
              <div className="lpp-find-name-row">
                <span className="lpp-find-name" id="lpp-find-name" data-drama-name="">{title}</span>
                <button type="button" className="lpp-find-copy" onClick={copyTitle}>复制剧名</button>
              </div>
              {copied ? <p className="lpp-find-copied" aria-live="polite">已复制剧名</p> : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

function WechatMark() {
  return (
    <svg width="20" height="20" aria-hidden="true" focusable="false" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
      <path fill="#07C160" d="M8.691 2.188C3.891 2.188 0 5.476 0 9.53c0 2.212 1.17 4.203 3.002 5.55a.59.59 0 0 1 .213.665l-.39 1.48c-.019.07-.048.141-.048.213 0 .163.13.295.29.295a.326.326 0 0 0 .167-.054l1.903-1.114a.864.864 0 0 1 .717-.098 10.16 10.16 0 0 0 2.837.403c.276 0 .543-.027.811-.05-.857-2.578.157-4.972 1.932-6.446 1.703-1.415 3.882-1.98 5.853-1.838-.576-3.583-4.196-6.348-8.596-6.348zM5.785 5.991c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178A1.17 1.17 0 0 1 4.623 7.17c0-.651.52-1.18 1.162-1.18zm5.813 0c.642 0 1.162.529 1.162 1.18a1.17 1.17 0 0 1-1.162 1.178 1.17 1.17 0 0 1-1.162-1.178c0-.651.52-1.18 1.162-1.18zm5.34 2.867c-1.797-.052-3.746.512-5.28 1.786-1.72 1.428-2.687 3.72-1.78 6.22.942 2.453 3.666 4.229 6.884 4.229.826 0 1.622-.12 2.361-.336a.722.722 0 0 1 .598.082l1.584.926a.272.272 0 0 0 .14.047c.134 0 .24-.111.24-.247 0-.06-.023-.12-.038-.177l-.327-1.233a.582.582 0 0 1-.023-.156.49.49 0 0 1 .201-.398C23.024 18.48 24 16.82 24 14.98c0-3.21-2.931-5.837-6.656-6.088V8.89c-.135-.01-.27-.027-.407-.03zm-2.53 3.274c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.97-.982zm4.844 0c.535 0 .969.44.969.982a.976.976 0 0 1-.969.983.976.976 0 0 1-.969-.983c0-.542.434-.982.969-.982z" />
    </svg>
  );
}

function lppUsableHeat(point: LppTrendPoint): boolean {
  return point.heat != null && point.heat > 0;
}

function lppMetricCount(series: LppTrendSeries, field: "heat" | "rank"): number {
  return field === "heat" ? series.points.filter(lppUsableHeat).length : series.points.length;
}

function preferLppSeries(list: LppTrendSeries[], field: "heat" | "rank"): string {
  const ranked = list.filter((series) => lppMetricCount(series, field) > 0);
  ranked.sort((a, b) => lppMetricCount(b, field) - lppMetricCount(a, field));
  return ranked[0]?.id ?? "";
}

function LppTrend({ data }: { data: Drama }) {
  const series = data.trends ?? [];
  const heatSeries = series.filter((item) => lppMetricCount(item, "heat") > 0);
  const rankSeries = series.filter((item) => lppMetricCount(item, "rank") > 0);
  const fields = [
    heatSeries.length ? "heat" as const : null,
    rankSeries.length ? "rank" as const : null,
  ].filter((field): field is "heat" | "rank" => field != null);
  const defaultField: "heat" | "rank" | null = heatSeries.some((item) => lppMetricCount(item, "heat") > 1)
    ? "heat"
    : rankSeries.some((item) => lppMetricCount(item, "rank") > 1)
      ? "rank"
      : fields[0] ?? null;
  const [pickedField, setField] = useState<"heat" | "rank" | null>(null);
  const [pickedSeries, setSeries] = useState<string | null>(null);
  const field = pickedField && fields.includes(pickedField) ? pickedField : defaultField;
  const options = field === "heat" ? heatSeries : rankSeries;
  const seriesId = pickedSeries && options.some((item) => item.id === pickedSeries) ? pickedSeries : (field ? preferLppSeries(options, field) : "");
  const current = options.find((item) => item.id === seriesId) ?? null;
  const records = current
    ? field === "heat" ? current.points.filter(lppUsableHeat) : current.points
    : [];
  const single = records.length === 1 ? records[0] : null;
  return (
    <div data-lpp-trend="" data-trend-field={field ?? ""} data-trend-series={current?.label ?? ""} data-trend-count={records.length}>
      <div className="dj-brandline dj-sect dc-trend-head">
        <h2>历史趋势</h2>
        {fields.length > 0 ? (
          <div className="dj-pills" role="group" aria-label="历史趋势指标">
            {fields.map((item) => (
              <button key={item} type="button" data-field={item} aria-pressed={field === item} onClick={() => setField(item)}>
                {item === "heat" ? "热度" : "名次"}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      <p className="dc-trend-note">只连接同一分榜、同一筛选里已经采集到的榜期。日榜、周榜、月榜分开画，没有的日期不补点。</p>
      {field && options.length > 1 ? (
        <div className="mb-2">
          <label className="text-ui-caption text-ink-3">
            查看榜单{" "}
            <select aria-label="历史趋势榜单" value={seriesId} onChange={(event) => setSeries(event.target.value)}>
              {options.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
            </select>
          </label>
        </div>
      ) : null}
      {!current || !field ? (
        <p className="dc-trend-note">已采集的榜期里没有可连成线的名次。历史最高热度不是逐日热度，不在这里画点。</p>
      ) : single ? (
        <>
          <p className="dc-trend-note">已收录 1 期，暂无法比较趋势。</p>
          <div className="dc-trend-single">
            <strong>{field === "heat" ? (single.heatText || "—") : `第 ${single.rank} 名`}</strong>
            <span>{field === "heat" ? `${current.label}本期热度` : current.label}</span>
            <i aria-hidden="true" />
            {/^\d{4}-\d{2}-\d{2}$/.test(single.period) ? <time dateTime={single.period}>{single.period}</time> : <time>{single.period}</time>}
          </div>
        </>
      ) : (
        <LppChartCanvas points={records} field={field} label={current.label} />
      )}
    </div>
  );
}

function LppChartCanvas({ points, field, label }: { points: LppTrendPoint[]; field: "heat" | "rank"; label: string }) {
  const first = points[0]?.period ?? "";
  const last = points.at(-1)?.period ?? "";
  const initial = field === "heat"
    ? `${label} · ${first} 至 ${last} · ${points.length} 个观测值`
    : `${label} · ${first} 至 ${last} · ${points.length} 期有名次 · 第 1 名在上`;
  const [note, setNote] = useState(initial);
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const redraw = () => drawLppTrend(node, points, field, label, setNote);
    redraw();
    const ro = new ResizeObserver(redraw);
    ro.observe(node);
    return () => ro.disconnect();
  }, [points, field, label]);
  return (
    <>
      <canvas role="img" aria-label={`${label}${field === "heat" ? "热度" : "名次"}历史趋势，${points.length} 个已采集榜期`} className="dj-chart" ref={ref} />
      <div className="dj-chartnote">{note}</div>
    </>
  );
}

function lppPeriodStamp(period: string): number | null {
  if (/^\d{4}-\d{2}-\d{2}$/.test(period)) return Date.parse(`${period}T00:00:00+08:00`);
  const range = /^(\d{4}-\d{2}-\d{2})\s*~/.exec(period);
  if (range) {
    const stamp = Date.parse(`${range[1]}T00:00:00+08:00`);
    return Number.isFinite(stamp) ? stamp : null;
  }
  if (/^\d{4}-\d{2}$/.test(period)) {
    const stamp = Date.parse(`${period}-01T00:00:00+08:00`);
    return Number.isFinite(stamp) ? stamp : null;
  }
  return null;
}

function lppPeriodsTouch(left: string, right: string): boolean {
  if (/^\d{4}-\d{2}-\d{2}$/.test(left) && /^\d{4}-\d{2}-\d{2}$/.test(right)) {
    const a = Date.parse(`${left}T00:00:00+08:00`);
    const b = Date.parse(`${right}T00:00:00+08:00`);
    return b - a === 86_400_000;
  }
  return true;
}

function lppPeriodTick(period: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(period)) return period.slice(5);
  const range = /^(\d{4}-\d{2}-\d{2})\s*~\s*(\d{4}-\d{2}-\d{2})$/.exec(period);
  if (range) return `${range[1]!.slice(5)}~${range[2]!.slice(5)}`;
  return period;
}

function lppAxisHeat(n: number): string {
  if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(n >= 1_000_000_000 ? 0 : 1).replace(/\.0$/, "")}亿`;
  if (n >= 10_000) return `${(n / 10_000).toFixed(n >= 1_000_000 ? 0 : 1).replace(/\.0$/, "")}万`;
  return String(Math.round(n));
}

function drawLppTrend(canvas: HTMLCanvasElement, points: LppTrendPoint[], field: "heat" | "rank", label: string, setNote: (note: string) => void) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.clientWidth || 640;
  const h = canvas.clientHeight || 240;
  const ratio = window.devicePixelRatio || 1;
  canvas.width = w * ratio;
  canvas.height = h * ratio;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const theme = getComputedStyle(canvas);
  const ink = theme.getPropertyValue("--dj-ink-3").trim() || "#5e6b5d";
  const line = theme.getPropertyValue("--dj-rule").trim() || theme.getPropertyValue("--dj-line").trim() || "#dce2d6";
  const paper = theme.getPropertyValue("--dj-paper").trim() || "transparent";
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);
  const first = points[0]?.period ?? "";
  const last = points.at(-1)?.period ?? "";
  const stamps = points.map((point) => lppPeriodStamp(point.period));
  const timed = stamps.every((stamp) => stamp != null);
  const start = timed ? stamps[0]! : 0;
  const end = timed ? stamps.at(-1)! : Math.max(points.length - 1, 1);
  const left = field === "heat" ? 52 : 40;
  const right = w - 22;
  const top = 18;
  const bottom = h - 28;
  const xOf = (index: number) => {
    if (points.length === 1 || end === start) return (left + right) / 2;
    const pos = timed ? stamps[index]! : index;
    return left + (pos - start) / (end - start) * (right - left);
  };
  const labelX = (index: number, x: number) => {
    if (points.length < 2) return x;
    if (index === 0) return Math.min(right - 28, x + 22);
    if (index === points.length - 1) return Math.max(left + 28, x - 22);
    return x;
  };
  if (field === "rank") {
    setNote(`${label} · ${first} 至 ${last} · ${points.length} 期有名次 · 第 1 名在上`);
    const worst = Math.max(...points.map((point) => point.rank));
    const step = worst <= 10 ? 3 : worst <= 25 ? 8 : worst <= 50 ? 17 : 33;
    const yOf = (rank: number) => top + (rank - 1) / (step * 3) * (bottom - top);
    ctx.font = "12px Menlo,monospace";
    for (let i = 0; i < 4; i++) {
      const rank = 1 + i * step;
      ctx.fillStyle = ink;
      ctx.fillText("#" + rank, 0, yOf(rank) + 4);
      ctx.beginPath();
      ctx.moveTo(left, yOf(rank));
      ctx.lineTo(right, yOf(rank));
      ctx.strokeStyle = line;
      ctx.stroke();
    }
    for (let i = 1; i < points.length; i++) {
      if (!lppPeriodsTouch(points[i - 1]!.period, points[i]!.period)) continue;
      ctx.beginPath();
      ctx.moveTo(xOf(i - 1), yOf(points[i - 1]!.rank));
      ctx.lineTo(xOf(i), yOf(points[i]!.rank));
      ctx.strokeStyle = "#537534";
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
    points.forEach((point, index) => {
      ctx.beginPath();
      ctx.arc(xOf(index), yOf(point.rank), 3, 0, Math.PI * 2);
      ctx.fillStyle = "#496a30";
      ctx.fill();
    });
    ctx.textAlign = "center";
    ctx.fillStyle = ink;
    ctx.font = "12px Menlo,monospace";
    points.forEach((point, index) => {
      const y = yOf(point.rank);
      ctx.fillText(`#${point.rank}`, labelX(index, xOf(index)), y < top + 16 ? y + 16 : y - 8);
    });
    for (const index of [0, points.length - 1]) ctx.fillText(lppPeriodTick(points[index]!.period), xOf(index), h - 4);
    return;
  }
  const heats = points.flatMap((point) => point.heat != null ? [point.heat] : []);
  if (!heats.length) { setNote(`${label} · 暂无本期热度`); return; }
  setNote(`${label} · ${first} 至 ${last} · ${points.length} 个观测值`);
  const low = Math.min(...heats);
  const high = Math.max(...heats);
  const pad = Math.max((high - low) * 0.22, high * 0.04, 1);
  const min = Math.max(0, low - pad);
  const max = high + pad;
  const yOf = (value: number) => bottom - (value - min) / (max - min) * (bottom - top);
  ctx.font = "12px Menlo, monospace";
  ctx.fillStyle = ink;
  for (let i = 0; i < 4; i++) {
    const y = top + (bottom - top) * i / 3;
    ctx.strokeStyle = line;
    ctx.beginPath();
    ctx.moveTo(left, y);
    ctx.lineTo(right, y);
    ctx.stroke();
    ctx.fillText(lppAxisHeat(max - (max - min) * i / 3), 0, y + 4);
  }
  const xy = points.map((point, index) => [xOf(index), yOf(point.heat ?? min)] as const);
  const connected = points.every((point, index) => index === 0 || lppPeriodsTouch(points[index - 1]!.period, point.period));
  if (connected) {
    ctx.beginPath();
    xy.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
    ctx.lineTo(xy.at(-1)![0], bottom);
    ctx.lineTo(xy[0]![0], bottom);
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, top, 0, bottom);
    grad.addColorStop(0, "#9bb84b75");
    grad.addColorStop(1, "#bbcd8e14");
    ctx.fillStyle = grad;
    ctx.fill();
  }
  for (let i = 1; i < points.length; i++) {
    if (!lppPeriodsTouch(points[i - 1]!.period, points[i]!.period)) continue;
    ctx.beginPath();
    ctx.moveTo(xy[i - 1]![0], xy[i - 1]![1]);
    ctx.lineTo(xy[i]![0], xy[i]![1]);
    ctx.strokeStyle = "#547536";
    ctx.lineWidth = 2.5;
    ctx.stroke();
  }
  for (const [x, y] of xy) {
    ctx.beginPath();
    ctx.arc(x, y, 3, 0, Math.PI * 2);
    ctx.fillStyle = "#506e37";
    ctx.fill();
  }
  ctx.textAlign = "center";
  ctx.fillStyle = ink;
  ctx.font = "12px Menlo, monospace";
  points.forEach((point, index) => {
    const y = xy[index]![1];
    ctx.fillText(point.heatText || lppAxisHeat(point.heat ?? 0), labelX(index, xy[index]![0]), y < top + 16 ? y + 16 : y - 8);
  });
  for (const index of new Set([0, points.length - 1])) ctx.fillText(lppPeriodTick(points[index]!.period), xy[index]![0], h - 4);
}

function PartnerTrend({ data }: { data: Drama }) {
  const bingePoints = data.points.filter((point) => point.binge != null && point.date);
  const binge = bingePoints.at(-1);
  const likes = (data.chapters ?? []).filter((chapter) => chapter.likeNum != null);
  return (
    <>
      <div className="dj-brandline dj-sect dc-trend-head"><h2>历史趋势</h2></div>
      <p className="dc-trend-note">{bingePoints.length > 1 ? "历史从采集之后开始，这里不补过去的点。" : "目前只有这一期快照。历史从采集之后开始，这里不补过去的点。"}</p>
      {binge?.date ? (
        <div className="dc-trend-single">
          <strong>{binge.binge!.toLocaleString("zh-CN")}</strong>
          <span>追剧</span>
          <i aria-hidden="true" />
          <time dateTime={binge.date}>{trendTick(binge.date)}</time>
        </div>
      ) : (
        <div className="dc-trend-single">
          <strong>{data.followCount || data.playViewText || "—"}</strong>
          <span>{data.followCount ? "关注" : data.playViewText ? "热度" : "本期还没有可画成曲线的数字"}</span>
          {snapshotDateOf(data) ? <time dateTime={snapshotDateOf(data)!}>{trendTick(snapshotDateOf(data)!)}</time> : null}
        </div>
      )}
      {bingePoints.length > 1 ? (
        <ol className="mt-3 space-y-1 text-ui-caption text-ink-3">
          {bingePoints.map((point, index) => (
            <li key={`${point.date}-${index}`} className="flex justify-between gap-3">
              <time dateTime={point.date}>{trendTick(point.date!)}</time>
              <span>追剧 {point.binge!.toLocaleString("zh-CN")}</span>
            </li>
          ))}
        </ol>
      ) : null}
      {likes.length >= 2 ? <EpisodeLikeChart chapters={likes} /> : null}
    </>
  );
}

function snapshotDateOf(data: Drama): string | null {
  return data.date ?? data.meta.last_seen ?? null;
}

function EpisodeLikeChart({ chapters }: { chapters: Chapter[] }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const draw = () => {
      const ctx = node.getContext("2d");
      if (!ctx) return;
      const w = node.clientWidth || 640;
      const h = node.clientHeight || 240;
      const ratio = window.devicePixelRatio || 1;
      node.width = w * ratio;
      node.height = h * ratio;
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      const theme = getComputedStyle(node);
      const ink = theme.getPropertyValue("--dj-ink-3").trim() || "#5e6b5d";
      const line = theme.getPropertyValue("--dj-rule").trim() || "#dce2d6";
      ctx.clearRect(0, 0, w, h);
      const vals = chapters.map((chapter) => chapter.likeNum ?? 0);
      const max = Math.max(...vals, 1);
      const left = 48;
      const right = w - 12;
      const top = 16;
      const bottom = h - 24;
      ctx.font = "12px Menlo, monospace";
      ctx.fillStyle = ink;
      ctx.strokeStyle = line;
      for (let i = 0; i < 4; i++) {
        const y = top + (bottom - top) * i / 3;
        ctx.beginPath();
        ctx.moveTo(left, y);
        ctx.lineTo(right, y);
        ctx.stroke();
        ctx.fillText(String(Math.round(max - max * i / 3)), 0, y + 4);
      }
      const xy = chapters.map((chapter, index) => {
        const x = chapters.length === 1 ? (left + right) / 2 : left + (right - left) * index / (chapters.length - 1);
        const y = bottom - (chapter.likeNum ?? 0) / max * (bottom - top);
        return [x, y] as const;
      });
      ctx.beginPath();
      xy.forEach(([x, y], index) => index ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
      ctx.strokeStyle = "#547536";
      ctx.lineWidth = 2.5;
      ctx.stroke();
      for (const [x, y] of xy) {
        ctx.beginPath();
        ctx.arc(x, y, 2.6, 0, Math.PI * 2);
        ctx.fillStyle = "#506e37";
        ctx.fill();
      }
      ctx.textAlign = "center";
      ctx.fillStyle = ink;
      const marks = new Set([0, chapters.length - 1]);
      for (const index of marks) {
        const chapter = chapters[index];
        if (chapter) ctx.fillText(String(chapter.index), xy[index]![0], h - 4);
      }
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(node);
    return () => ro.disconnect();
  }, [chapters]);
  return (
    <div className="mt-4">
      <div className="dj-brandline"><h2>分集点赞</h2></div>
      <p className="dc-trend-note">横轴是集数，数字来自这一期详情，不是按日期补出来的历史。</p>
      <canvas role="img" aria-label="分集点赞" className="dj-chart" ref={ref} />
    </div>
  );
}

function trendTick(date: string): string {
  if (date.length <= 10) return date.slice(5);
  return date.slice(5, 16).replace("T", " ");
}

function TrendChart({ points, rankLabels }: { points: Point[]; rankLabels?: Record<string, string> }) {
  const labels = rankLabels ?? RANK_LABEL;
  const [field, setField] = useState<"heat" | "fav" | "rank">("heat");
  const [selectedBoard, setBoard] = useState("hot");
  const observed = points.filter((p) => p.date && Number.isFinite(Date.parse(p.date))).sort((a, b) => Date.parse(a.date!) - Date.parse(b.date!));
  const boardOptions = Object.entries(labels).filter(([k]) => observed.some((p) => Number.isFinite(p.ranks?.[k])));
  const board = boardOptions.some(([key]) => key === selectedBoard) ? selectedBoard : (boardOptions[0]?.[0] ?? "hot");
  const records = observed.filter((p) => Number.isFinite(field === "rank" ? p.ranks?.[board] : p[field]));
  const single = records.length === 1 ? records[0] : null;
  const singleMetric = single && field !== "rank" ? formatWan(single[field]) : null;
  const value = singleMetric ? `${singleMetric.value} ${singleMetric.unit}`.trim() : single ? `第 ${single.ranks?.[board]} 名` : null;
  return (
    <>
      <div className="dj-brandline dj-sect dc-trend-head">
        <h2>历史趋势</h2>
        <div className="dj-pills" role="group" aria-label="历史趋势指标">
          {(["heat", "fav", "rank"] as const).map((f) => (
            <button key={f} type="button" data-field={f} aria-pressed={field === f} onClick={() => setField(f)}>
              {f === "heat" ? "热度" : f === "fav" ? "收藏" : "名次"}
            </button>
          ))}
        </div>
      </div>
      {field === "rank" && boardOptions.length > 0 && (
        <div className="mb-2">
          <label className="text-ui-caption text-ink-3">
            查看榜单{" "}
            <select aria-label="名次趋势榜单" value={board} onChange={(e) => setBoard(e.target.value)}>
              {boardOptions.map(([key, label]) => <option key={key} value={key}>{label}</option>)}
            </select>
          </label>
        </div>
      )}
      {single ? (
        <>
          <p className="dc-trend-note">已收录 1 期，暂无法比较趋势。</p>
          <div className="dc-trend-single">
            <strong>{value}</strong><i aria-hidden="true" /><time dateTime={single.date}>{trendTick(single.date!)}</time>
          </div>
        </>
      ) : records.length ? (
        <ChartCanvas points={field === "rank" ? observed : records} field={field} board={board} boardLabel={labels[board] ?? board} initialNote={observationNote(records.map((point) => point.date))} />
      ) : (
        <p className="dc-trend-note">暂无可比较的{field === "heat" ? "热度" : field === "fav" ? "收藏" : "名次"}记录。</p>
      )}
    </>
  );
}

function ChartCanvas({ points, field, board, boardLabel, initialNote }: { points: Point[]; field: "heat" | "fav" | "rank"; board: string; boardLabel: string; initialNote: string }) {
  const [note, setNote] = useState(initialNote);
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const redraw = () => drawTrend(node, points, field, board, boardLabel, setNote);
    redraw();
    const ro = new ResizeObserver(redraw);
    ro.observe(node);
    return () => ro.disconnect();
  }, [points, field, board, boardLabel]);
  return (
    <>
      <canvas role="img" aria-label={`${field === "heat" ? "热度" : field === "fav" ? "收藏" : "名次"}历史趋势`} className="dj-chart" ref={ref} />
      <div className="dj-chartnote">{note}</div>
    </>
  );
}

function drawTrend(canvas: HTMLCanvasElement, points: Point[], field: "heat" | "fav" | "rank", board: string, boardLabel: string, setNote: (s: string) => void) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.clientWidth || 640, h = canvas.clientHeight || 240, ratio = window.devicePixelRatio || 1;
  canvas.width = w * ratio; canvas.height = h * ratio; ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  const theme = getComputedStyle(canvas);
  const ink = theme.getPropertyValue("--dj-ink-3").trim() || "#5e6b5d";
  const line = theme.getPropertyValue("--dj-rule").trim() || theme.getPropertyValue("--dj-line").trim() || "#dce2d6";
  const paper = theme.getPropertyValue("--dj-paper").trim() || "transparent";
  ctx.fillStyle = paper;
  ctx.fillRect(0, 0, w, h);
  if (field === "rank") {
    const records = points.filter((p) => Number.isFinite(p.ranks?.[board]) && p.date);
    if (!records.length) { setNote("暂无历史名次"); return; }
    setNote(`${boardLabel} · ${records.length} 期有名次 · 第 1 名在上，未上榜日期留空`);
    const first = Date.parse(points[0]?.date ?? records[0]!.date!);
    const last = Date.parse(points.at(-1)?.date ?? records.at(-1)!.date!);
    const left = 40, right = w - 22, top = 15, bottom = h - 25;
    const worst = Math.max(...records.map((p) => p.ranks![board]!));
    const step = worst <= 10 ? 3 : worst <= 25 ? 8 : worst <= 50 ? 17 : 33;
    const x = (p: Point) => last === first ? (left + right) / 2 : left + (Date.parse(p.date!) - first) / (last - first) * (right - left);
    const y = (rank: number) => top + (rank - 1) / (step * 3) * (bottom - top);
    ctx.font = "12px Menlo,monospace";
    for (let i = 0; i < 4; i++) {
      const rank = 1 + i * step;
      ctx.fillStyle = ink; ctx.fillText("#" + rank, 0, y(rank) + 4);
      ctx.beginPath(); ctx.moveTo(left, y(rank)); ctx.lineTo(right, y(rank)); ctx.strokeStyle = line; ctx.stroke();
    }
    let previous: Point | null = null;
    for (const p of records) {
      const px = x(p), py = y(p.ranks![board]!);
      if (previous && previous.date && Date.parse(p.date!) - Date.parse(previous.date) === 86400000) {
        ctx.beginPath(); ctx.moveTo(x(previous), y(previous.ranks![board]!)); ctx.lineTo(px, py); ctx.strokeStyle = "#537534"; ctx.lineWidth = 2.5; ctx.stroke();
      }
      ctx.beginPath(); ctx.arc(px, py, 3, 0, Math.PI * 2); ctx.fillStyle = "#496a30"; ctx.fill();
      previous = p;
    }
    ctx.textAlign = "center"; ctx.fillStyle = ink;
    for (const p of [points[0], points.at(-1)]) if (p?.date) ctx.fillText(trendTick(p.date), x(p), h - 3);
    return;
  }
  const pts = points.filter((p) => Number.isFinite(p[field]) && p.date);
  const label = field === "heat" ? "热度" : "收藏";
  if (!pts.length) { setNote("暂无" + label + "记录"); return; }
  setNote(`${pts[0]!.date} 至 ${pts.at(-1)!.date} · ${pts.length} 个观测值`);
  const vals = pts.map((p) => (p[field] as number) / 10000);
  const low = Math.min(...vals), high = Math.max(...vals);
  const pad = Math.max((high - low) * 0.16, high * 0.005, 0.1);
  const min = Math.max(0, low - pad), max = high + pad;
  const left = 54, right = w - 16, top = 13, bottom = h - 26;
  const a = Date.parse(pts[0]!.date!), b = Date.parse(pts.at(-1)!.date!);
  const xy = pts.map((p, i) => [b === a ? (left + right) / 2 : left + (right - left) * (Date.parse(p.date!) - a) / (b - a), bottom - (vals[i]! - min) * (bottom - top) / (max - min)] as const);
  ctx.font = "12px Menlo, monospace"; ctx.fillStyle = ink;
  for (let i = 0; i < 4; i++) {
    const y = top + (bottom - top) * i / 3;
    ctx.strokeStyle = line; ctx.beginPath(); ctx.moveTo(left, y); ctx.lineTo(right, y); ctx.stroke();
    ctx.fillText(Math.round(max - (max - min) * i / 3) + "万", 0, y + 4);
  }
  ctx.beginPath(); xy.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.lineTo(xy.at(-1)![0], bottom); ctx.lineTo(xy[0]![0], bottom); ctx.closePath();
  const grad = ctx.createLinearGradient(0, top, 0, bottom);
  grad.addColorStop(0, "#9bb84b75"); grad.addColorStop(1, "#bbcd8e14");
  ctx.fillStyle = grad; ctx.fill();
  ctx.beginPath(); xy.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.strokeStyle = "#547536"; ctx.lineWidth = 2.5; ctx.stroke();
  for (const [x, y] of xy) { ctx.beginPath(); ctx.arc(x, y, 2.8, 0, Math.PI * 2); ctx.fillStyle = "#506e37"; ctx.fill(); }
  ctx.textAlign = "center"; ctx.fillStyle = ink;
  for (const i of new Set([0, Math.floor((pts.length - 1) / 2), pts.length - 1])) ctx.fillText(trendTick(pts[i]!.date!), xy[i]![0], h - 4);
}

