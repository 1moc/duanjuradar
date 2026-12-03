import { Form, useLoaderData } from "react-router";
import { useState } from "react";
import { SEO_KEYWORDS, SITE } from "@aihot/site";
import { apiGet, cachedPage, pageHeaders } from "@aihot/web/lib/api.server";
import { pageReuse } from "@aihot/web/lib/page-reuse";
import { breadcrumbLd, pageMeta, webPageLd } from "@aihot/web/lib/seo";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import type { Screen } from "@aihot/web/components/shell/screens";
import { DataNote, FailureState, Subnav, VacantState, errorPayload, isFailure, type Failure } from "./ui.tsx";
import { formatHeat } from "./format.ts";
import "./catalog-edition.css";

export const handle: Screen = { tab: "/boards", name: "短剧库" };
export { pageHeaders as headers };
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

type Item = { id: string; title: string; tags: string[]; last_seen?: string; heat?: number; cover?: string | null };
type LibraryOk = { ok: true; q: string; page: number; pages: number; total: number; items: Item[] };
type Library = LibraryOk | Failure;

export async function loader({ request }: { request: Request }) {
  const url = new URL(request.url);
  const q = url.searchParams.get("q") || "";
  const page = url.searchParams.get("page") || "1";
  const data = await apiGet<Library>(`/api/drama-boards/library?q=${encodeURIComponent(q)}&page=${encodeURIComponent(page)}`, { signal: request.signal }).catch(errorPayload);
  return cachedPage(60, data);
}

export function meta({ loaderData }: { loaderData?: Library }) {
  const total = loaderData && !isFailure(loaderData) ? loaderData.total : 0;
  return pageMeta({
    title: "短剧库 · 短剧榜单",
    description: total ? `公开快照中的短剧剧目目录，共 ${total} 部。不是实时更新。` : "公开快照中的短剧剧目目录。不是实时更新。",
    path: "/boards/library",
    keywords: SEO_KEYWORDS.library,
    jsonLd: [
      webPageLd({ path: "/boards/library", name: "短剧库 · 短剧榜单", description: total ? `公开快照中的短剧剧目目录，共 ${total} 部。不是实时更新。` : "公开快照中的短剧剧目目录。不是实时更新。", keywords: SEO_KEYWORDS.library, type: "CollectionPage" }),
      breadcrumbLd([{ name: SITE.name, path: "/" }, { name: "短剧榜单", path: "/boards" }, { name: "短剧库", path: "/boards/library" }]),
    ],
  });
}

function libraryHref(q: string, page = 1) {
  const query = new URLSearchParams();
  if (q) query.set("q", q);
  if (page > 1) query.set("page", String(page));
  return `/boards/library${query.size ? `?${query}` : ""}`;
}

function dramaHref(id: string) {
  return `/boards/dramas/${encodeURIComponent(id)}`;
}

function CatalogPoster({ item, index }: { item: Item; index: number }) {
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
          <div><span>热度 <strong>{formatHeat(item.heat)}</strong></span>{item.last_seen ? <time dateTime={item.last_seen}>{item.last_seen.slice(5)}</time> : null}</div>
        </div>
      </IntentLink>
    </li>
  );
}

export default function BoardsLibraryPage() {
  const data = useLoaderData<typeof loader>();
  const q = data.ok ? data.q : "";
  const tags = data.ok ? Array.from(new Set(data.items.flatMap((item) => item.tags))).slice(0, 5) : [];
  const pageNumbers = data.ok && data.page <= data.pages
    ? [...new Set([1, data.page - 1, data.page, data.page + 1, data.pages].filter((p) => p >= 1 && p <= data.pages))].sort((a, b) => a - b)
    : [];
  return (
    <div className="dc-catalog pb-10">
      <PhoneBar back={{ to: "/boards", label: "短剧榜单" }} title="短剧库" />
      <header className="pt-3 lg:pt-1">
        <div className="dc-catalog-head">
          <div>
            <p className="dc-kicker">CATALOG / 查剧目</p>
            <h1 data-page-title="" className="text-ui-heading-lg font-semibold leading-[1.3] text-ink">短剧库</h1>
            <p className="mt-1.5 text-ui-label leading-relaxed text-ink-3">从公开快照找剧，查看热度、上榜记录和观看入口。</p>
          </div>
          {data.ok ? <span className="dc-count">共 {data.total.toLocaleString("zh-CN")} 部</span> : null}
        </div>
        <Subnav current="/boards/library" />
        <div className="dc-catalog-tools">
          <Form key={q} method="get" action="/boards/library" className="dc-catalog-form" role="search">
            <label className="sr-only" htmlFor="library-q">搜索剧名或题材</label>
            <input id="library-q" name="q" defaultValue={q} maxLength={80} placeholder="输入剧名或题材" />
            <button type="submit">搜索</button>
          </Form>
          <nav className="dc-tag-links" aria-label="本页题材快捷入口">
            <IntentLink to="/boards/library" aria-current={!q ? "true" : undefined}>全部</IntentLink>
            {tags.map((tag) => <IntentLink key={tag} to={libraryHref(tag)} aria-current={tag === q ? "true" : undefined}>{tag}</IntentLink>)}
          </nav>
        </div>
      </header>
      {isFailure(data) ? <FailureState data={data} /> : (
        <>
          <div className="dc-list-head">
            <h2>{q ? `“${q}”的搜索结果` : "快照收录"}</h2>
            {data.items.length ? <span>第 {data.page} / {data.pages} 页</span> : null}
          </div>
          {data.items.length === 0 ? <VacantState title="没有符合条件的剧目">试试别的关键词，或<IntentLink to="/boards/library" className="text-accent">查看全部剧目</IntentLink>。</VacantState> : (
            <>
              <ul className="dc-cover-grid">
                {data.items.slice(0, 5).map((item, index) => <CatalogPoster key={item.id} item={item} index={index} />)}
              </ul>
              {data.items.length > 5 ? (
                <section aria-labelledby="catalog-more">
                  <div className="dc-list-head"><h2 id="catalog-more">继续浏览</h2><span>同页其余剧目</span></div>
                  <ul className="dc-browse-list">
                    {data.items.slice(5).map((item) => (
                      <li key={item.id}>
                        <IntentLink to={dramaHref(item.id)}>
                          <div><h3>{item.title}</h3>{item.last_seen ? <span>最近见到 <time dateTime={item.last_seen}>{item.last_seen}</time></span> : null}</div>
                          <strong className="dc-browse-heat">{formatHeat(item.heat)}</strong>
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
              {data.page > 1 ? <IntentLink to={libraryHref(q, Math.min(data.page - 1, data.pages))}>上一页</IntentLink> : null}
              {pageNumbers.map((p, index) => (
                <span className="dc-page-numeral" key={p}>
                  {index > 0 && p - pageNumbers[index - 1]! > 1 ? <span aria-hidden="true">…</span> : null}
                  <IntentLink to={libraryHref(q, p)} aria-label={`第 ${p} 页`} aria-current={p === data.page ? "page" : undefined}>{p}</IntentLink>
                </span>
              ))}
              {data.page < data.pages ? <IntentLink to={libraryHref(q, data.page + 1)}>下一页</IntentLink> : null}
            </nav>
          ) : null}
        </>
      )}
      <DataNote />
    </div>
  );
}
