// Navigation labels and addresses for the boards module. Icons are attached in web.tsx.
export const BOARDS_SECTION = "短剧榜单";
export const BOARDS_TAB_LABEL = "榜单";

export const BOARDS_NAV_ITEMS = [
  { to: "/boards", label: "榜单总览", end: true as const, file: "index.html" },
  { to: "/boards/lists/hot", label: "热播榜", end: true as const, file: "boards.html" },
  { to: "/boards/lists/real", label: "真人剧热播榜", end: true as const, file: "boards.html" },
  { to: "/boards/lists/ai", label: "AI剧热播榜", end: true as const, file: "boards.html" },
  { to: "/boards/lists/comic", label: "漫剧热播榜", end: true as const, file: "boards.html" },
  { to: "/boards/lists", label: "红果榜单", end: true as const, file: "boards.html" },
  { to: "/boards/actors", label: "演员榜", file: "actors.html" },
  { to: "/boards/movers", label: "飙升榜", file: "movers.html" },
  { to: "/boards/potential", label: "潜力新剧", file: "potential.html" },
  { to: "/boards/tags", label: "题材分布", file: "tags.html" },
  { to: "/boards/structure", label: "榜单结构", file: "structure.html" },
] as const;

/** Sidebar category under 短剧榜单. Hongguo keeps the original boards page. */
export const PLATFORM_BOARDS = [
  { id: "hongguo", to: "/boards", label: "红果短剧榜" },
  { id: "douyin", to: "/boards/lists/douyin", label: "抖音短剧榜" },
  { id: "hema", to: "/boards/lists/hema", label: "河马短剧榜" },
  { id: "xifan", to: "/boards/lists/xifan", label: "西饭短剧榜" },
  { id: "lppdj", to: "/boards/lists/lppdj", label: "绿泡泡短剧榜" },
] as const;

/** Siblings of the existing 红果剧库 / 抖音剧库 switch. */
export const LIBRARY_PLATFORMS = [
  { id: "hongguo", to: "/boards/library", label: "红果剧库" },
  { id: "douyin", to: "/boards/library/douyin", label: "抖音剧库" },
  { id: "hema", to: "/boards/library/hema", label: "河马剧库" },
  { id: "xifan", to: "/boards/library/xifan", label: "西饭剧库" },
  { id: "lppdj", to: "/boards/library/lppdj", label: "绿泡泡短剧库" },
] as const;

export const BOARDS_TAB = {
  key: "/boards",
  to: "/boards",
  label: BOARDS_TAB_LABEL,
  covers: ["/boards"],
} as const;

/** Public path of the operator-uploaded prebuilt workspace, served by the web process. */
export const BOARDS_APP_BASE = "/boards-app";

export function boardsAppSrc(file: string): string {
  const name = file.replace(/^\/+/, "");
  return `${BOARDS_APP_BASE}/${name}?embed=1&v=20261123b`;
}

export function editionPageForPath(pathname: string): (typeof BOARDS_NAV_ITEMS)[number] {
  const clean = pathname.replace(/\/+$/, "") || "/boards";
  const exact = BOARDS_NAV_ITEMS.find((item) => item.to === clean);
  return exact ?? BOARDS_NAV_ITEMS[0]!;
}

export function iframeSrcForPath(pathname: string): string {
  return boardsAppSrc(editionPageForPath(pathname).file);
}
