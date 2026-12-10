// Site navigation in one place: the desktop sidebar's sections and the phone tab bar's tabs, the engine's
// and the site's modules'.
import type { ReactNode } from "react";
import { NAV } from "@aihot/site";
import { PLATFORM_BOARDS } from "../../../../../modules/drama-boards/nav.ts";
import { webModules } from "../../site-modules";
import {
  IconBolt, IconBookmark, IconDoc, IconDownload, IconFlame, IconGrid, IconHistory, IconUser,
} from "../icons";

export interface NavItem {
  to: string;
  label: string;
  icon: (p: { size?: number }) => ReactNode;
  /** Category title in the desktop sidebar when it differs from the phone tab. */
  sidebarLabel?: string;
  /** Nested entries. The phone tab still uses this item; the sidebar lists the children. */
  children?: NavItem[];
  /** Match the path exactly (the home page). */
  end?: boolean;
  /** Other pages the entry stands for: they and the pages under them light it too. */
  covers?: string[];
  /** Shows the unread dot while the changelog has news. */
  changelog?: boolean;
}

const HONGUO_COVERS = [
  "/boards/lists", "/boards/actors", "/boards/movers", "/boards/potential", "/boards/tags", "/boards/structure",
];

const PRIMARY: NavItem[] = [
  { to: "/", label: "资讯", icon: IconBolt, covers: ["/all", "/items", "/story", "/hot", "/topics"] },
  { to: "/boards/journal", label: "日报", icon: IconDoc, covers: ["/daily", "/weekly", "/monthly"] },
  {
    to: "/boards",
    label: "榜单",
    sidebarLabel: "短剧榜单",
    icon: IconFlame,
    covers: HONGUO_COVERS,
    children: PLATFORM_BOARDS.map((item) => ({
      to: item.to,
      label: item.label,
      icon: IconFlame,
      end: item.id === "hongguo",
      covers: item.id === "hongguo" ? HONGUO_COVERS : item.id === "lppdj" ? ["/boards/lists/lppdj"] : undefined,
    })),
  },
  { to: "/boards/library", label: "剧库", icon: IconGrid, covers: ["/boards/dramas", "/boards/library/douyin", "/boards/library/hema", "/boards/library/xifan", "/boards/library/lppdj"] },
];

const DOWNLOADS: NavItem = { to: "/boards/downloads", label: "数据下载", icon: IconDownload };

const SECONDARY: NavItem[] = [
  { to: "/starred", label: "我的收藏", icon: IconBookmark },
  { to: "/changelog", label: "更新日志", icon: IconHistory, changelog: true },
  { to: "/more", label: "更多与设置", icon: IconUser },
];

/** Whether an engine page is a way in from the navigation (site.ts NAV.hidden); a hidden page still opens. */
const inNav = (to: string) => !(NAV.hidden as readonly string[]).includes(to);
export const topicsInNav = inNav("/topics");
export const hotInNav = inNav("/hot");

const UP = {
  "/hot": { name: "热点榜", back: "热点", tab: "hot" },
  "/topics": { name: "资讯分类", back: "全部主题", tab: "me" },
} as const;

/**
 * Where pages under a navigation entry lead back up to: the entry, or 精选 in its place while the site hides
 * it. `name` is for breadcrumbs and desktop back links (热点榜), `back` for the phone bar (热点), `tab` the
 * phone tab it sits under, `crumbs` its breadcrumb after the site's home.
 */
export function navUp(entry: keyof typeof UP): { to: string; name: string; back: string; tab: TabKey; crumbs: Array<{ name: string; path: string }> } {
  if (!inNav(entry)) return { to: "/", name: "资讯精选", back: "资讯精选", tab: "featured", crumbs: [] };
  return { to: entry, ...UP[entry], crumbs: [{ name: UP[entry].name, path: entry }] };
}

/** Board-specific tools live inside the board section instead of repeating in the global navigation. */
export function sidebar(): Array<{ key: string; title: string; items: NavItem[] }> {
  const libraryAt = PRIMARY.findIndex((item) => item.to === "/boards/library");
  const reading = libraryAt < 0 ? [...PRIMARY, DOWNLOADS] : [...PRIMARY.slice(0, libraryAt + 1), DOWNLOADS, ...PRIMARY.slice(libraryAt + 1)];
  const sections = [
    { key: "workspace", title: "阅读与查数", items: reading },
    { key: "more", title: "我的与站点", items: SECONDARY },
  ];
  for (const m of webModules()) {
    if (!m.sidebar || m.name === "drama-boards") continue;
    sections.splice(-1, 0, { key: m.sidebar.sectionKey ?? m.sidebar.section, title: m.sidebar.section, items: [...m.sidebar.items] });
  }
  return sections;
}

/** A sidebar entry is lit on its pages and the ones it covers (日报 also covers weekly and monthly reports). */
export function sidebarIsActive(item: Pick<NavItem, "to" | "end" | "covers">, pathname: string): boolean {
  const hit = (to: string, exact: boolean) => exact ? pathname === to : pathname === to || (to !== "/" && pathname.startsWith(`${to}/`));
  if (hit(item.to, Boolean(item.end))) return true;
  return (item.covers ?? []).some((to) => hit(to, false));
}

/**
 * The deepest entry a path belongs to: a page can sit under more than one entry of its section (a module's
 * list and a detail page under it), and only the most specific one is lit.
 */
function sidebarEntries(items: readonly NavItem[]): NavItem[] {
  return items.flatMap((item) => item.children?.length ? [item, ...item.children] : [item]);
}

export function activeSidebarItem(items: readonly NavItem[], pathname: string): NavItem | null {
  let lit: NavItem | null = null;
  for (const item of sidebarEntries(items)) {
    if (!sidebarIsActive(item, pathname)) continue;
    if (!lit || matchDepth(item, pathname) > matchDepth(lit, pathname)) lit = item;
  }
  return lit;
}

/** The phone tab that owns a path, including a path that lands on a sidebar child. */
function primaryTabItem(pathname: string): NavItem | undefined {
  let best: NavItem | undefined;
  let depth = -1;
  for (const item of PRIMARY) {
    const depths = [item, ...(item.children ?? [])]
      .filter((entry) => sidebarIsActive(entry, pathname))
      .map((entry) => matchDepth(entry, pathname));
    const next = depths.length ? Math.max(...depths) : -1;
    if (next > depth) {
      depth = next;
      best = item;
    }
  }
  return best;
}

function matchDepth(item: NavItem, pathname: string) {
  return Math.max(...[item.to, ...(item.covers ?? [])].filter((to) => pathname === to || (to !== "/" && pathname.startsWith(`${to}/`))).map((to) => to.length));
}
/**
 * The phone tab bar: 全部 lives beside 精选 as a switch, 热点 and 日报 are tabs, and "我的" at /more holds
 * 收藏, 外观, the tools and the site's own pages. Which tab a page sits under is declared by the page
 * itself (components/shell/screens.ts).
 */
export type TabKey =
  | "featured"
  | "hot"
  | "daily"
  | "me"
  // A module's tab.
  | (string & {});

export interface Tab {
  key: TabKey;
  to: string;
  label: string;
  icon: (p: { size?: number }) => ReactNode;
  /** As NavItem.covers. */
  covers?: string[];
  changelog?: boolean;
}

const WORKSPACE_TABS: Tab[] = PRIMARY.map((entry, index) => ({
  ...entry, key: ["featured", "daily", "/boards", "library"][index]!,
}));

export function workspaceTab(pathname: string, requested: TabKey | undefined): TabKey | undefined {
  const found = primaryTabItem(pathname);
  return found ? WORKSPACE_TABS.find((t) => t.to === found.to)?.key : requested === "hot" ? "featured" : requested;
}

/** Phones expose just the four primary destinations; the account link lives in the top bar. */
export function tabs(): Tab[] { return WORKSPACE_TABS; }

/** The narrow desktop rail retains the account entry and marks it for updates. */
export function rail(): Tab[] {
  const download: Tab = { key: "downloads", to: "/boards/downloads", label: "数据下载", icon: IconDownload };
  return [...WORKSPACE_TABS, download, { key: "me", to: "/more", label: "我的", icon: IconUser, changelog: true }];
}

export function railIsActive(tab: Tab, pathname: string, screenTab: TabKey | undefined): boolean {
  const onDownloads = pathname === "/boards/downloads" || pathname.startsWith("/boards/downloads/");
  if (onDownloads) return tab.key === "downloads";
  if (tab.key === "downloads") return false;
  return tab.key === workspaceTab(pathname, screenTab);
}
