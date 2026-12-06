import {
  Form, isRouteErrorResponse, Link, Links, Meta, Outlet, Scripts, ScrollRestoration, useLoaderData, useLocation, useNavigation, useRouteError, useRouteLoaderData,
  type ShouldRevalidateFunction,
} from "react-router";
import type { SiteMeta } from "@aihot/contracts/site";
import { SITE } from "@aihot/site";
import { RingMark } from "@aihot/site/brand/Logo.tsx";
import { useEffect, useState, type ReactNode } from "react";
import type { Route } from "./+types/root";
import "./app.css";
import { Sidebar, useChangelogDot } from "./components/shell/Sidebar";
import { LegalFooter } from "./components/shell/LegalFooter";
import { TabBar } from "./components/shell/TabBar";
import { PullToRefresh } from "./components/shell/PullToRefresh";
import { usePageTransition } from "./components/shell/transitions";
import { SearchOverlay } from "./features/search/SearchOverlay";
import { BackToTop, NavigationProgress } from "./components/shell/Chrome";
import { buttonClass } from "./components/ui/Controls";
import { rememberPage, APPEARANCE_BOOT_SCRIPT, useAppearanceSync } from "./lib/local-state";
import { apiGet } from "./lib/api.server";
import { beijingDate } from "@aihot/contracts/time";
import { useHydratedFlag } from "./lib/hydration";
import { titled } from "./lib/seo";
import { webModules } from "./site-modules";
import { PageViewTracker } from "./components/PageViewTracker";
import { ga4Head } from "./lib/ga4";
import { IconSearch, IconUser } from "./components/icons";
import { workspaceTab } from "./components/shell/nav";

export const links: Route.LinksFunction = () => [
  { rel: "icon", href: "/logo.svg", type: "image/svg+xml" },
  { rel: "icon", href: "/favicon.ico", sizes: "any" },
  { rel: "icon", type: "image/png", href: "/icon.png" },
  { rel: "apple-touch-icon", href: "/apple-icon.png" },
  { rel: "manifest", href: "/manifest.webmanifest" },
  { rel: "alternate", type: "application/rss+xml", title: `${SITE.name} — 精选`, href: "/feed.xml" },
];

/** The release rendering this document: once a newer one is deployed, a render error reloads the page (entry.client). */
export async function loader({ request }: Route.LoaderArgs) {
  const release = process.env.AIHOT_RELEASE ?? null;
  const today = beijingDate(Date.now());
  let visitors: number | null = null;
  try {
    const visit = await apiGet<{ visitors: number | null }>("/api/site/visitors", { signal: request.signal });
    visitors = typeof visit.visitors === "number" ? visit.visitors : null;
  } catch {
    visitors = null;
  }
  try {
    const meta = await apiGet<SiteMeta>("/api/site/meta", {
      headers: Object.assign({}, ...webModules().map((m) => m.root?.documentHeaders?.(request) ?? {})),
      signal: request.signal,
    });
    return { ...meta, release, visitors, today };
  } catch {
    return { changelogVersion: null, release, siteVerification: SITE.siteVerification, adsense: null, ga4: null, visitors, today };
  }
}

export const shouldRevalidate: ShouldRevalidateFunction = () => false;

export function Layout({ children }: { children: React.ReactNode }) {
  const site = useRouteLoaderData<typeof loader>("root");
  const [documentRelease] = useState(site?.release ?? null);
  const { pathname } = useLocation();
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
  const adsense = site?.adsense;
  const publisherId = adsense?.publisherId && /^pub-\d{16}$/.test(adsense.publisherId) ? adsense.publisherId : null;
  const ga4 = ga4Head({ pathname, measurementId: site?.ga4?.measurementId });
  return (
    <html lang={SITE.locale} suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        {documentRelease && <meta name="aihot-release" content={documentRelease} />}
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        <meta name="theme-color" media="(prefers-color-scheme: light)" content="#faf9f6" />
        <meta name="theme-color" media="(prefers-color-scheme: dark)" content="#13191c" />
        <meta name="apple-mobile-web-app-title" content={SITE.name} />
        {Object.entries(site?.siteVerification ?? {}).map(([name, content]) => (
          name && content ? <meta key={name} name={name} content={content} /> : null
        ))}
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_BOOT_SCRIPT }} />
        {webModules().map((m) => m.root?.bootScript && <script key={m.name} dangerouslySetInnerHTML={{ __html: m.root.bootScript }} />)}
        {!isAdmin && publisherId && adsense?.autoAds && (
          <script async src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-${publisherId}`} crossOrigin="anonymous" />
        )}
        {ga4 && (
          <>
            <script async src={ga4.src} />
            <script dangerouslySetInnerHTML={{ __html: ga4.inline }} />
          </>
        )}
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <ScrollRestoration getKey={(location) => location.key} />
        <Scripts />
      </body>
    </html>
  );
}

/** Only a page nobody matched falls back to this; every page names itself. */
export function meta({ error }: Route.MetaArgs) {
  if (!error) return [];
  const notFound = isRouteErrorResponse(error) && error.status === 404;
  return [{ title: titled(notFound ? "页面不存在" : "暂时无法加载") }, { name: "robots", content: "noindex" }];
}

function DesktopWorkbar({ changelogVersion }: { changelogVersion: string | null }) {
  const { pathname, search } = useLocation();
  const initial = pathname.startsWith("/boards/library") || pathname.startsWith("/boards/dramas/") ? "drama" : "news";
  const [scope, setScope] = useState<"news" | "drama">(initial);
  const q = new URLSearchParams(search).get("q") ?? "";
  const tab = workspaceTab(pathname, undefined);
  const title = pathname.startsWith("/daily") ? "资讯日报" : tab === "daily" ? "日报" : tab === "/boards" ? "榜单" : tab === "library" ? "剧库" : pathname.startsWith("/boards/downloads") ? "数据下载" : tab === "featured" ? "资讯" : "站点";
  const dot = useChangelogDot(changelogVersion);
  return (
    <div className="mb-5 hidden items-center justify-between gap-3 border-b border-line pb-3 lg:flex">
      <div className="min-w-0 truncate text-ui-label font-semibold text-ink-3">工作台 <span aria-hidden="true">／</span> {title}</div>
      <div className="flex min-w-0 items-center gap-2.5">
        <Form method="get" action={scope === "drama" ? "/boards/library" : "/all"} role="search" aria-label="全站搜索" className="flex h-10 min-w-0 items-center gap-2 rounded-control border border-line bg-surface px-3">
          <IconSearch size={15} className="shrink-0 text-ink-3" />
          <label className="sr-only" htmlFor="workspace-q">搜索关键词</label>
          <input id="workspace-q" type="search" name="q" maxLength={200} defaultValue={q} placeholder={scope === "drama" ? "搜索剧名或题材" : "搜索标题、摘要"} className="min-w-0 w-[clamp(90px,17vw,215px)] bg-transparent text-ui-label text-ink" />
          <label className="sr-only" htmlFor="workspace-scope">搜索范围</label>
          <select id="workspace-scope" value={scope} onChange={(event) => setScope(event.target.value === "drama" ? "drama" : "news")} className="rounded-control bg-well px-1.5 py-1 text-ui-caption-lg font-medium text-ink-2">
            <option value="news">搜资讯</option><option value="drama">查剧目</option>
          </select>
          <button type="submit" className="shrink-0 font-semibold text-ui-caption-lg text-accent">搜索</button>
        </Form>
        <Link to="/more" aria-label="我的与设置" title="我的与设置" className="relative grid size-10 shrink-0 place-items-center rounded-control border border-line bg-surface text-ink-2 hover:text-accent">
          <IconUser size={17} />
          {dot && <span className="absolute right-1.5 top-1.5 size-1.5 rounded-full bg-hot" aria-label="有新的更新" />}
        </Link>
      </div>
    </div>
  );
}

/** Sidebar, main column and phone tab bar around a page (or an error). */
function SiteShell({ changelogVersion, visitors, today, children }: { changelogVersion: string | null; visitors: number | null; today: string; children: ReactNode }) {
  const navigation = useNavigation();
  const { pathname, search } = useLocation();
  // The phone search and pull-to-refresh are client-side, mounted once the page is interactive.
  const [interactive, setInteractive] = useState(false);
  useEffect(() => setInteractive(true), []);
  return (
    // The desktop shell also opens on large phones held sideways, where the notch takes a side: the whole
    // shell keeps clear of it (the phone shell does so through its gutters).
    <div className="flex min-h-dvh lg:pl-[env(safe-area-inset-left)] lg:pr-[env(safe-area-inset-right)]">
      <NavigationProgress active={navigation.state === "loading"} />
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[70] focus:rounded-control focus:bg-surface focus:px-3 focus:py-2">
        跳到正文
      </a>
      <Sidebar changelogVersion={changelogVersion} visitors={visitors} today={today} />
      {/* Phone shell (≤ 699px): each page's top bar (PhoneBar), one centred column, the tab bar below.
          Desktop: the page fills the main area up to the list width (--page-max-wide), centred beyond it. */}
      <main id="main" className="min-w-0 flex-1 pb-[calc(72px+env(safe-area-inset-bottom))] lg:px-5 lg:pb-[72px] lg:pt-6 wide:px-7">
        <div className="mx-auto w-full max-w-[640px] pl-[var(--gutter-l)] pr-[var(--gutter-r)] lg:max-w-[var(--page-max-wide)] lg:px-0">
          <DesktopWorkbar key={pathname + search} changelogVersion={changelogVersion} />
          {webModules().map((m) => m.root?.Top && <m.root.Top key={m.name} />)}
          {children}
          <LegalFooter className="mt-10 border-t border-line pb-2 pt-5 text-ui-caption leading-[2] text-ink-4" />
        </div>
      </main>
      <TabBar changelogVersion={changelogVersion} />
      {interactive && <SearchOverlay />}
      {interactive && <PullToRefresh />}
      <BackToTop />
    </div>
  );
}

export default function App() {
  const meta = useLoaderData<typeof loader>();
  useHydratedFlag();
  useAppearanceSync();
  const { pathname, search } = useLocation();
  useEffect(() => rememberPage(pathname + search), [pathname, search]);
  usePageTransition();
  // iOS Safari only shows :active (pressed) styles once the document listens for touches.
  useEffect(() => {
    const noop = () => {};
    document.addEventListener("touchstart", noop, { passive: true });
    return () => document.removeEventListener("touchstart", noop);
  }, []);
  // The admin pages, the engine's and the modules', have their own chrome.
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return <Outlet />;
  return (
    <>
      <SiteShell changelogVersion={meta.changelogVersion} visitors={meta.visitors} today={meta.today}>
        <Outlet />
      </SiteShell>
      <PageViewTracker />
      {webModules().map((m) => m.root?.Bottom && <m.root.Bottom key={m.name} />)}
    </>
  );
}

export function ErrorBoundary() {
  useAppearanceSync();
  const error = useRouteError();
  const site = useRouteLoaderData<typeof loader>("root");
  const { pathname, search, hash } = useLocation();
  const status = isRouteErrorResponse(error) ? error.status : 500;
  const notFound = status === 404;
  const body = (
    <div className="flex min-h-[70vh] items-center justify-center px-2 py-16">
      <div className="max-w-sm text-center">
        <RingMark className="mx-auto mb-5 size-10 text-accent" />
        <div className="mono text-ui-caption text-ink-4">{status}</div>
        <h1 className="mt-1.5 text-ui-heading font-bold text-ink">{notFound ? "找不到这个页面" : "暂时无法加载"}</h1>
        <p className="mt-2 text-ui-label-lg leading-relaxed text-ink-3">
          {notFound ? "链接可能有误，或者这条内容已经下架。" : "页面暂时无法显示，请重新加载后再试。"}
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2.5">
          {!notFound && <Link reloadDocument to={pathname + search + hash} className={buttonClass("primary")}>
            重新加载
          </Link>}
          <Link reloadDocument to="/" className={buttonClass(notFound ? "primary" : "secondary")}>
            回到精选
          </Link>
          <Link reloadDocument to="/all" className={buttonClass("secondary")}>
            浏览全部动态
          </Link>
        </div>
      </div>
    </div>
  );
  // Admin errors stay out of the site's shell too.
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return body;
  // The modules' parts after the page stay: a gray page's 404 is where someone on the preview list signs in.
  return (
    <>
      <SiteShell changelogVersion={site?.changelogVersion ?? null} visitors={site?.visitors ?? null} today={site?.today ?? ""}>{body}</SiteShell>
      {webModules().map((m) => m.root?.Bottom && <m.root.Bottom key={m.name} />)}
    </>
  );
}
