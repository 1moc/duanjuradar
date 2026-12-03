import { useEffect } from "react";
import { Link, redirect, useLoaderData, useNavigation, useSearchParams } from "react-router";
import type { Route } from "./+types/all";
import type { FeedItemSummary, PoolResponse } from "@aihot/contracts/site";
import { CATEGORY_LABELS } from "@aihot/contracts/taxonomy";
import { SEO_KEYWORDS, SEO_TITLES, SITE, subjectAfter } from "@aihot/site";
import { beijingDate, beijingTime } from "@aihot/contracts/time";
import { cachedPage, loadOr404 } from "../lib/api.server";
import { pageReuse } from "../lib/page-reuse";
import { filterParams, hasFeedFilters, itemListLd, listPath, pageMeta, readFilters } from "../lib/seo";
import { ActiveFilters, CategoryTabs, FeedBar, SearchField } from "../features/feed/Filters";
import { PillTabs } from "../components/ui/Tabs";
import { DayList, Pagination } from "../features/feed/DayList";
import { AsideCard, EmptyState } from "../components/ui/Page";
import { IconSearch } from "../components/icons";
import { PhoneBar } from "../components/shell/PhoneBar";
import { isPhone, type Screen } from "../components/shell/screens";
import { openSearch } from "../features/search/SearchOverlay";
import { addRecentSearch, markRead, useReadSet } from "../lib/local-state";
import { byBeijingDay } from "../lib/format";
import { IntentLink } from "../components/ui/IntentLink";
import { SourceLine, StarButton } from "../features/feed/parts";
import { rememberPreview } from "../features/item/preview";

export const handle: Screen = { tab: "featured", name: "资讯总览" };
export { pageHeaders as headers } from "../lib/api.server";
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

const ALL_TITLE = "资讯总览";

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const q = url.searchParams.get("q")?.trim().slice(0, 200) || null;
  const tab = url.searchParams.get("tab") === "relevance" ? "relevance" : null;
  // Older deep-paging parameters (deep, anchorAt) still open a normal page.
  const page = Math.min(Math.max(Number.parseInt(url.searchParams.get("page") ?? "1", 10) || 1, 1), 50);
  const data = await loadOr404<PoolResponse>(
    listPath("/api/site/pool", { ...filterParams(readFilters(url.searchParams)), q, tab, page: page > 1 ? page : null }),
    // The busy page keeps the search, so it can be tried again as it was.
    { signal: request.signal, busyRedirect: `/all/search-busy${url.search}` },
  );
  // Past the last page of what there is: the last page, with the same search and filters.
  if (data.total > 0 && data.page > data.pageCount) throw redirect(pageHref(url.searchParams, data.pageCount));
  return cachedPage(60, { data });
}

export function meta({ loaderData }: Route.MetaArgs) {
  const f = loaderData?.data.filters;
  const q = f?.q;
  const page = loaderData?.data.page ?? 1;
  const path = listPath("/all", { ...(f && filterParams(f)), q, tab: q && f?.tab === "relevance" ? "relevance" : null, page: page > 1 ? page : null });
  const filtered = !!q || hasFeedFilters(f);
  const title = `${q ? `搜索：${q}` : filtered ? ALL_TITLE : SEO_TITLES.all}${page > 1 ? ` · 第 ${page} 页` : ""}`;
  // The first page stands in search for the whole list; later pages only shift its reports along, and
  // their links stay followed so every report is still reached.
  const noindex = filtered || page > 1;
  return pageMeta({
    title,
    description: `${SITE.name} 收录的全部短剧资讯与短剧新闻，可按频道、类别与标签筛选，支持中英文搜索。`,
    path,
    keywords: noindex ? undefined : SEO_KEYWORDS.news,
    noindex,
    jsonLd: noindex ? undefined : itemListLd(path, title, loaderData?.data.items.map((i) => i.title) ?? []),
  });
}

function pageHref(params: URLSearchParams, page: number) {
  const sp = new URLSearchParams(params);
  sp.delete("deep");
  sp.delete("anchorAt");
  sp.delete("search");
  if (page <= 1) sp.delete("page");
  else sp.set("page", String(page));
  const s = sp.toString();
  return s ? `/all?${s}` : "/all";
}

/** The unsearched archive is a scanner; search still uses full cards for useful result context. */
function NewsRows({ items, todayCount, tagTopics }: {
  items: FeedItemSummary[];
  todayCount: number;
  tagTopics?: Record<string, string>;
}) {
  const readSet = useReadSet();
  const today = beijingDate(Date.now());
  const days = byBeijingDay(items, (item) => item.timelineAt);
  return (
    <div className="min-w-0 space-y-4">
      {days.map(({ day, entries }) => (
        <section key={day} aria-label={day} className="card overflow-hidden">
          <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-line bg-bg-sunk/45 px-3.5 py-2.5 lg:px-4">
            <h2 className="text-ui-body-sm font-semibold text-ink"><time dateTime={day}>{day}</time></h2>
            <span className="text-ui-caption text-ink-4">{day === today ? `当天 ${todayCount} 条` : `本页 ${entries.length} 条`} · 按收录时间分组</span>
          </header>
          <ol className="divide-y divide-line-soft">
            {entries.map((item) => {
              const at = item.publishedAt ?? item.timelineAt;
              const published = !!item.publishedAt;
              return (
                <li key={item.id} data-item-id={item.id} className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-start gap-2 px-3 py-2.5 lg:gap-3 lg:px-4">
                  <div className="mono mt-1.5 min-w-[39px] whitespace-nowrap text-ui-caption text-ink-3 lg:min-w-[50px]">
                    <time className="block" dateTime={at} title={`${published ? "发布" : "收录"}：${beijingDate(at)} ${beijingTime(at)}`}>
                      {beijingDate(at) === day ? "" : <span className="block">{beijingDate(at).slice(5)}</span>}
                      {beijingTime(at)}
                    </time>
                    <span className="text-ink-4">{published ? "发布" : "收录"}</span>
                  </div>
                  <div className="min-w-0">
                    <h3 className={`break-words text-ui-body-sm font-semibold leading-snug ${readSet.has(item.id) ? "text-ink-3" : "text-ink"}`}>
                      <IntentLink viewTransition to={`/items/${item.id}`} onClick={() => { rememberPreview(item); markRead(item.id); }} className="hover:text-accent">
                        {item.title}
                      </IntentLink>
                    </h3>
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-ui-caption text-ink-4">
                      <SourceLine item={item} className="text-ink-3" />
                      {item.category && <Link to={listPath("/all", { category: item.category })} rel="nofollow" className="rounded-control bg-bg-sunk px-1.5 py-0.5 hover:text-accent">{CATEGORY_LABELS[item.category]}</Link>}
                    </div>
                    {(item.summary || item.tags.length > 0 || item.sameEvent) && (
                      <details className="mt-1 text-ui-caption text-ink-3">
                        <summary className="w-fit cursor-pointer hover:text-accent">摘要与标签</summary>
                        {item.summary && <p className="mt-1.5 whitespace-pre-line text-ui-label leading-relaxed text-ink-3">{item.summary}</p>}
                        {item.sameEvent && <p className="mt-1.5">同一件事：<IntentLink to={`/items/${item.sameEvent.id}`} className="underline hover:text-accent">{item.sameEvent.title}</IntentLink></p>}
                        {item.tags.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {item.tags.slice(0, 4).map((tag) => {
                              const topic = tagTopics?.[tag];
                              return <Link key={tag} to={topic ? `/topics/${topic}` : listPath("/all", { tag })} rel={topic ? undefined : "nofollow"} className="chip">#{tag}</Link>;
                            })}
                          </div>
                        )}
                      </details>
                    )}
                  </div>
                  <StarButton item={item} className="size-9 lg:size-8" />
                </li>
              );
            })}
          </ol>
        </section>
      ))}
    </div>
  );
}

function NewsDeskLinks() {
  return (
    <aside aria-label="阅读快捷入口" className="hidden self-start space-y-3 xl:block">
      <AsideCard title="想快速了解行业重点？">
        <p className="text-ui-label leading-relaxed text-ink-3">集中看政策、平台与制作发行的要闻。</p>
        <Link to="/daily" className="mt-2 inline-block text-ui-label font-semibold text-accent hover:underline">读行业资讯日报 →</Link>
      </AsideCard>
      <AsideCard title="按专题阅读">
        <p className="text-ui-label leading-relaxed text-ink-3">按现有专题跟踪同一条行业线索。</p>
        <Link to="/topics" className="mt-2 inline-block text-ui-label font-semibold text-accent hover:underline">浏览主题 →</Link>
      </AsideCard>
      <AsideCard title="查看红果榜单">
        <p className="text-ui-label leading-relaxed text-ink-3">按分榜查剧目、热度与名次变化。</p>
        <Link to="/boards/lists" className="mt-2 inline-block text-ui-label font-semibold text-accent hover:underline">前往红果榜单 →</Link>
      </AsideCard>
    </aside>
  );
}

export default function AllPage() {
  const { data } = useLoaderData<typeof loader>();
  const [params] = useSearchParams();
  const navigation = useNavigation();
  const f = data.filters;
  const busy = navigation.state === "loading" && navigation.location?.pathname === "/all";
  const { channel, category } = filterParams(f);
  const keep = { channel, category };
  const searchTabHref = (tab: "time" | "relevance") => {
    const sp = new URLSearchParams(params);
    sp.delete("page");
    if (tab === "relevance") sp.set("tab", "relevance");
    else sp.delete("tab");
    return `/all?${sp}`;
  };
  const title = f.q ? `搜索“${f.q}”` : f.tag ? `#${f.tag}` : null;
  const updated = beijingTime(data.freshness);
  // Searches are remembered in this browser for the phone search (listed in the privacy notice).
  useEffect(() => {
    if (f.q) addRecentSearch(f.q);
  }, [f.q]);
  // Older phone links (/all?search=1) opened the search field; they open the search now.
  useEffect(() => {
    if (params.get("search") === "1" && isPhone()) openSearch(f.q ?? "");
  }, []);

  return (
    <div className="pb-6">
      {/* Phones: the feed bar, or for a search the query (tap to change it) and back to 全部. */}
      {f.q ? (
        <PhoneBar
          back={{ to: "/all", label: "资讯总览" }}
          center={
            <button type="button" onClick={(event) => openSearch(f.q ?? "", event.currentTarget)} className="flex h-11 min-w-0 max-w-full items-center gap-2 rounded-full bg-well px-3.5 text-ui-body text-ink ring-1 ring-inset ring-line-soft">
              <IconSearch size={16} className="shrink-0 text-ink-4" />
              <span className="truncate">{f.q}</span>
            </button>
          }
        />
      ) : (
        <FeedBar base="/all" category={f.category} channel={f.channel} />
      )}
      <ActiveFilters base="/all" category={f.category} channel={f.channel} tag={f.tag} />

      {/* Desktop, as on 精选: the title, then one filter row with the search field aligned on the right. */}
      <header className="mb-1">
        {!f.q && <p className="hidden text-ui-caption font-semibold tracking-wide text-accent lg:block">行业资讯 · 按时间追踪</p>}
        <h1 className="sr-only lg:not-sr-only lg:mt-1 lg:text-ui-heading-lg lg:font-semibold lg:leading-[1.3] lg:text-ink">{title ?? ALL_TITLE}</h1>
        {!f.q && <p className="mt-1 hidden text-ui-label text-ink-3 lg:block">先扫标题、来源和时间，有需要再展开摘要。</p>}
      </header>
      <div className="mb-5 mt-4 hidden items-center justify-between gap-4 lg:flex">
        <CategoryTabs base="/all" category={f.category} channel={f.channel} layoutId="all-cat-desk" className="min-w-0" />
        {(f.q || hasFeedFilters(f)) && <SearchField defaultValue={f.q ?? ""} keep={keep} />}
      </div>

      {f.q && (
        <div className="mb-3 mt-1 flex flex-wrap items-center justify-between gap-2 lg:mt-0">
          <PillTabs
            size="xs"
            layoutId="all-search-sort"
            label="搜索排序"
            active={f.tab}
            items={(["time", "relevance"] as const).map((t) => ({ key: t, label: t === "time" ? "按时间（搜标题和摘要）" : "按相关度（含正文）", to: searchTabHref(t) }))}
          />
          <span className="text-ui-caption text-ink-4">
            找到 <span className="num">{data.total >= 2000 ? "2000+" : data.total}</span> 条 · 更新于 <span className="num">{updated}</span>
          </span>
        </div>
      )}

      <div className={`transition-opacity duration-200 ${busy ? "opacity-50" : ""}`}>
        {data.items.length === 0 ? (
          <div className="mt-2 lg:card">
            <EmptyState
              title="没有找到相关内容"
              action={
                f.q && f.tab === "time" ? (
                  <Link to={searchTabHref("relevance")} className="text-ui-label font-medium text-accent hover:underline">
                    试试“按相关度”，连正文一起搜
                  </Link>
                ) : undefined
              }
            >
              {f.q ? "换个说法，或者去掉筛选再试。" : "这个筛选下暂时没有内容。"}
            </EmptyState>
          </div>
        ) : f.q ? (
          <DayList items={data.items} tagTopics={data.tagTopics} />
        ) : (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_240px]">
            <NewsRows items={data.items} todayCount={data.todayCount} tagTopics={data.tagTopics} />
            <NewsDeskLinks />
          </div>
        )}
      </div>
      <Pagination page={data.page} pageCount={data.pageCount} href={(p) => pageHref(params, p)} />
      {data.page >= 50 && <p className="mt-4 text-center text-ui-caption text-ink-4">最多提供 50 页，更早的内容请使用搜索或主题页。</p>}
    </div>
  );
}
