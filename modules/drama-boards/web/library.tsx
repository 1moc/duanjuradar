import { Form, useLoaderData, useLocation } from "react-router";
import { useState } from "react";
import { SEO_KEYWORDS, SITE } from "@aihot/site";
import { apiGet, cachedPage, pageHeaders, pagePathname } from "@aihot/web/lib/api.server";
import { pageReuse } from "@aihot/web/lib/page-reuse";
import { breadcrumbLd, pageMeta, webPageLd } from "@aihot/web/lib/seo";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import type { Screen } from "@aihot/web/components/shell/screens";
import { LIBRARY_PLATFORMS } from "../nav.ts";
import { DataNote, FailureState, VacantState, errorPayload, isFailure, useChipScroll, type Failure } from "./ui.tsx";
import { formatHeat } from "./format.ts";
import "./catalog-edition.css";

export const handle: Screen = { tab: "/boards", name: "短剧库" };
export { pageHeaders as headers };
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

type Platform = "hongguo" | "douyin" | "hema" | "xifan" | "lppdj";
type Item = {
  id: string; title: string; tags: string[]; last_seen?: string; heat?: number; cover?: string | null; play_vv?: number | null;
  follow?: string | null; heatText?: string | null; binge?: number | null; provider?: string | null; externalId?: string | null; episodes?: number | null;
};
type LibraryOk = {
  ok: true; platform?: Platform; q: string; page: number; pages: number; total: number; items: Item[];
  category?: string; categories?: Array<{ name: string; count: number }>;
};
type Library = LibraryOk | Failure;

function platformFromPath(pathname: string): Platform {
  const path = pathname.replace(/\/+$/, "");
  if (path.endsWith("/library/douyin")) return "douyin";
  if (path.endsWith("/library/hema")) return "hema";
  if (path.endsWith("/library/xifan")) return "xifan";
  if (path.endsWith("/library/lppdj")) return "lppdj";
  return "hongguo";
}

export async function loader({ request }: { request: Request }) {
  const url = new URL(request.url);
  const q = url.searchParams.get("q") || "";
  const page = url.searchParams.get("page") || "1";
  const cat = url.searchParams.get("cat") || "";
  const platform = platformFromPath(pagePathname(request));
  const data = await apiGet<Library>(`/api/drama-boards/library?platform=${platform}&q=${encodeURIComponent(q)}&cat=${encodeURIComponent(cat)}&page=${encodeURIComponent(page)}`, { signal: request.signal }).catch(errorPayload);
  return cachedPage(60, data);
}

export function meta({ loaderData, location }: { loaderData?: Library; location: { pathname: string } }) {
  const platform = loaderData && !isFailure(loaderData) && loaderData.platform ? loaderData.platform : platformFromPath(location.pathname);
  const lpp = platform === "lppdj";
  const total = loaderData && !isFailure(loaderData) ? loaderData.total : 0;
  const path = lpp ? "/boards/library/lppdj" : "/boards/library";
  const title = lpp ? "绿泡泡短剧库 · 短剧榜单" : "短剧库 · 短剧榜单";
  const description = lpp
    ? (total ? `绿泡泡短剧库收录公开剧目 ${total} 部。最高热度是剧库指标，不是榜期热度。` : "绿泡泡短剧库收录 catalog 里的全部短剧。")
    : (total ? `公开快照中的短剧剧目目录，共 ${total} 部。不是实时更新。` : "公开快照中的短剧剧目目录。不是实时更新。");
  return pageMeta({
    title,
    description,
    path,
    keywords: SEO_KEYWORDS.library,
    jsonLd: [
      webPageLd({ path, name: title, description, keywords: SEO_KEYWORDS.library, type: "CollectionPage" }),
      breadcrumbLd([{ name: SITE.name, path: "/" }, { name: "短剧榜单", path: "/boards" }, { name: lpp ? "绿泡泡短剧库" : "短剧库", path }]),
    ],
  });
}

function libraryBase(platform: Platform) {
  return LIBRARY_PLATFORMS.find((item) => item.id === platform)?.to ?? "/boards/library";
}

function libraryHref(platform: Platform, q: string, page = 1, cat = "") {
  const query = new URLSearchParams();
  if (cat) query.set("cat", cat);
  if (q) query.set("q", q);
  if (page > 1) query.set("page", String(page));
  const base = libraryBase(platform);
  return `${base}${query.size ? `?${query}` : ""}`;
}

function dramaHref(id: string) {
  return `/boards/dramas/${encodeURIComponent(id)}`;
}

function CatalogPoster({ item, index, heatLabel = "热度", showEpisodes = false }: { item: Item; index: number; heatLabel?: string; showEpisodes?: boolean }) {
  const [coverFailed, setCoverFailed] = useState(false);
  return (
    <li>
      <IntentLink to={dramaHref(item.id)} className="dc-cover-tile">
        <div className="dc-cover-image">
          {item.cover && !coverFailed ? (
            <img src={item.cover} width={400} height={534} alt={`${item.title}的海报`} loading={index < 2 ? "eager" : "lazy"} decoding="async" referrerPolicy="no-referrer" onError={() => setCoverFailed(true)} />
          ) : (
            <span className="dc-cover-placeholder" aria-hidden="true">暂无海报</span>
          )}
          {item.tags[0] ? <span className="dc-cover-tag">{item.tags[0]}</span> : null}
        </div>
        <div className="dc-cover-copy">
          <h3>{item.title}</h3>
          <div>
            {item.play_vv != null ? <span>播放 <strong>{formatHeat(item.play_vv)}</strong></span> : item.follow ? <span>关注 <strong>{item.follow}</strong></span> : item.heatText ? <span>{heatLabel} <strong>{item.heatText}</strong></span> : item.heat != null ? <span>热度 <strong>{formatHeat(item.heat)}</strong></span> : null}
            {showEpisodes && item.episodes != null ? <span>{item.episodes} 集</span> : null}
            {item.binge != null ? <span>追剧 <strong>{item.binge.toLocaleString("zh-CN")}</strong></span> : null}
            {item.provider ? <span>{item.provider} · {item.externalId}</span> : null}
            {item.last_seen ? <time dateTime={item.last_seen}>{item.last_seen.slice(5)}</time> : null}
          </div>
        </div>
      </IntentLink>
    </li>
  );
}

export default function BoardsLibraryPage() {
  const data = useLoaderData<typeof loader>();
  const { pathname } = useLocation();
  const platform = data.ok && data.platform ? data.platform : platformFromPath(pathname);
  const douyin = platform === "douyin";
  const lpp = platform === "lppdj";
  const partner = platform === "hema" || platform === "xifan" ? platform : null;
  const q = data.ok ? data.q : "";
  const category = data.ok ? data.category ?? "" : "";
  const title = LIBRARY_PLATFORMS.find((item) => item.id === platform)?.label ?? "红果剧库";
  const libraryNav = useChipScroll<HTMLElement>(platform);
  const tags = data.ok && !partner && !lpp ? Array.from(new Set(data.items.flatMap((item) => item.tags))).slice(0, 5) : [];
  const categories = data.ok && (partner || lpp) ? data.categories ?? [] : [];
  const pageNumbers = data.ok && data.page <= data.pages
    ? [...new Set([1, data.page - 1, data.page, data.page + 1, data.pages].filter((p) => p >= 1 && p <= data.pages))].sort((a, b) => a - b)
    : [];
  return (
    <div className="dc-catalog pb-10">
      <PhoneBar back={{ to: "/boards", label: "短剧榜单" }} title={title} />
      <header className="pt-3 lg:pt-1">
        <div className="dc-catalog-head">
          <div>
            <p className="dc-kicker">CATALOG / 查剧目</p>
            <h1 data-page-title="" className="text-ui-heading-lg font-semibold leading-[1.3] text-ink">{title}</h1>
            <p className="mt-1.5 text-ui-label leading-relaxed text-ink-3">{douyin ? "官方抖音短剧榜游客接口公开快照里的剧目。推荐和专题只收了首屏，不是全平台剧库。" : partner === "hema" ? "已抓取的河马剧目，按来源题材归类。关注是展示文本，没有官方热度名次。" : partner === "xifan" ? "已抓取的西饭剧目，按叶子题材归类。同名剧保留 source 和剧目编号。" : lpp ? "公开资料里的全部绿泡泡短剧。最高热度是剧库指标，和榜单上的当期热度不是同一个数。" : "从公开快照找剧，查看热度、上榜记录和观看入口。"}</p>
          </div>
          {data.ok ? <span className="dc-count">共 {data.total.toLocaleString("zh-CN")} 部</span> : null}
        </div>
        <nav ref={libraryNav} aria-label="剧库" className="mt-4 flex gap-1 overflow-x-auto text-ui-caption-lg font-semibold">
          {LIBRARY_PLATFORMS.map((item) => {
            const active = item.id === platform;
            return <IntentLink key={item.id} to={item.to} aria-current={active ? "page" : undefined} className={`shrink-0 whitespace-nowrap rounded-tile px-2.5 py-2 ${active ? "bg-accent-soft text-accent" : "text-ink-3 hover:bg-bg-sunk hover:text-ink"}`}>{item.label}</IntentLink>;
          })}
        </nav>
        <div className="dc-catalog-tools">
          <Form key={`${platform}:${q}:${category}`} method="get" action={libraryBase(platform)} className="dc-catalog-form" role="search">
            {category ? <input type="hidden" name="cat" value={category} /> : null}
            <label className="sr-only" htmlFor="library-q">搜索剧名或题材</label>
            <input id="library-q" name="q" defaultValue={q} maxLength={80} placeholder="输入剧名或题材" />
            <button type="submit">搜索</button>
          </Form>
          <nav className="dc-tag-links" aria-label={partner || lpp ? "题材分类" : "本页题材快捷入口"}>
            <IntentLink to={libraryHref(platform, "", 1, "")} aria-current={!category && !q ? "true" : undefined}>全部</IntentLink>
            {categories.map((item) => <IntentLink key={item.name} to={libraryHref(platform, "", 1, item.name)} aria-current={item.name === category ? "true" : undefined}>{item.name}</IntentLink>)}
            {tags.map((tag) => <IntentLink key={tag} to={libraryHref(platform, tag)} aria-current={tag === q ? "true" : undefined}>{tag}</IntentLink>)}
          </nav>
        </div>
      </header>
      {isFailure(data) ? <FailureState data={data} /> : (
        <>
          <div className="dc-list-head">
            <h2>{q ? `“${q}”的搜索结果` : lpp ? "全部剧目" : "快照收录"}</h2>
            {data.items.length ? <span>第 {data.page} / {data.pages} 页</span> : null}
          </div>
          {data.items.length === 0 ? <VacantState title="没有符合条件的剧目">试试别的关键词，或<IntentLink to={libraryBase(platform)} className="text-accent">查看全部剧目</IntentLink>。</VacantState> : (
            <>
              <ul className="dc-cover-grid">
                {data.items.slice(0, 5).map((item, index) => <CatalogPoster key={item.id} item={item} index={index} heatLabel={lpp ? "最高热度" : "热度"} showEpisodes={lpp} />)}
              </ul>
              {data.items.length > 5 ? (
                <section aria-labelledby="catalog-more">
                  <div className="dc-list-head"><h2 id="catalog-more">继续浏览</h2><span>同页其余剧目</span></div>
                  <ul className="dc-browse-list">
                    {data.items.slice(5).map((item) => (
                      <li key={item.id}>
                        <IntentLink to={dramaHref(item.id)}>
                          <div><h3>{item.title}</h3>{item.last_seen ? <span>最近见到 <time dateTime={item.last_seen}>{item.last_seen}</time></span> : lpp && item.episodes != null ? <span>{item.episodes} 集</span> : null}</div>
                          <strong className="dc-browse-heat">{item.follow ?? item.heatText ?? (item.binge != null ? String(item.binge) : formatHeat(item.play_vv ?? item.heat))}</strong>
                        </IntentLink>
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </>
          )}
          {data.pages > 1 ? (
            <nav className="dc-pagination" aria-label="短剧库分页">
              {data.page > 1 ? <IntentLink to={libraryHref(platform, q, Math.min(data.page - 1, data.pages), category)}>上一页</IntentLink> : null}
              {pageNumbers.map((p, index) => (
                <span className="dc-page-numeral" key={p}>
                  {index > 0 && p - pageNumbers[index - 1]! > 1 ? <span aria-hidden="true">…</span> : null}
                  <IntentLink to={libraryHref(platform, q, p, category)} aria-label={`第 ${p} 页`} aria-current={p === data.page ? "page" : undefined}>{p}</IntentLink>
                </span>
              ))}
              {data.page < data.pages ? <IntentLink to={libraryHref(platform, q, data.page + 1, category)}>下一页</IntentLink> : null}
            </nav>
          ) : null}
        </>
      )}
      <DataNote douyin={douyin} partner={lpp ? "lppdj" : partner} />
    </div>
  );
}
