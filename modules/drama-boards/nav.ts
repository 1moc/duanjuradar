// Navigation labels and addresses for the boards module. Icons are attached in web.tsx.
export const BOARDS_SECTION = "短剧榜单";
export const BOARDS_TAB_LABEL = "榜单";

export const BOARDS_NAV_ITEMS = [
  { to: "/boards", label: "榜单总览", end: true as const, file: "index.html" },
  { to: "/boards/journal", label: "红果榜单日报", file: "journal.html" },
  { to: "/boards/lists", label: "红果榜单", file: "boards.html" },
  { to: "/boards/actors", label: "演员榜", file: "actors.html" },
  { to: "/boards/movers", label: "飙升榜", file: "movers.html" },
  { to: "/boards/potential", label: "潜力新剧", file: "potential.html" },
  { to: "/boards/tags", label: "题材分布", file: "tags.html" },
  { to: "/boards/structure", label: "榜单结构", file: "structure.html" },
  { to: "/boards/library", label: "短剧库", file: "library.html" },
  { to: "/boards/downloads", label: "数据下载", file: "downloads.html" },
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
