import { beijingDate, beijingTime } from "@aihot/contracts/time";
export function formatHeat(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  if (Math.abs(n) >= 100_000_000) {
    const v = n / 100_000_000;
    return `${trimFixed(v, 2)}亿`;
  }
  if (Math.abs(n) >= 10_000) {
    const v = n / 10_000;
    return `${trimFixed(v, 1)}万`;
  }
  return Math.round(n).toLocaleString("zh-CN");
}

export function formatDelta(delta: number | null | undefined): { text: string; dir: "up" | "down" | "flat" | "none" } {
  if (delta == null || !Number.isFinite(delta)) return { text: "—", dir: "none" };
  if (delta > 0) return { text: `↑${delta}`, dir: "up" };
  if (delta < 0) return { text: `↓${Math.abs(delta)}`, dir: "down" };
  return { text: "0", dir: "flat" };
}

export function badgeLabel(badge: string | null | undefined): string | null {
  if (badge === "new") return "NEW";
  if (badge === "back" || badge === "return") return "回榜";
  return badge ? badge : null;
}

export function trimFixed(n: number, digits: number): string {
  return n.toFixed(digits).replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
}

export function formatShare(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${(n * 100).toFixed(1)}%`;
}

export function formatBeijingStamp(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${beijingDate(d)} ${beijingTime(d)} CST（Asia/Shanghai）`;
}

export const ATTRIBUTION = {
  project: "drama-radar",
  repo: "https://github.com/SentDz/drama-radar",
  pages: "https://sentdz.github.io/drama-radar/",
  baseline: "1afa4a7034ec",
  license: "该仓库未附带 LICENSE，GitHub 亦未标注许可证；本站未复制其采集器、解析器或看板前端。",
  dataUse: "数据来自该项目已公开发布的分析 JSON，原始榜单来自红果短剧官网公开页面。上游说明数据仅用于研究和内部分析，转载或商用前请自行确认平台条款。本栏目供参考，不是实时榜，也不保证官方当天已刷新。",
};

/** Snapshot KPIs in 万, matching the uploaded project; missing values are an em dash with no unit. */
export function formatWan(n: number | null | undefined): { value: string; unit: string } {
  if (n == null || !Number.isFinite(n)) return { value: "—", unit: "" };
  return {
    value: (n / 10_000).toLocaleString("zh-CN", { minimumFractionDigits: 1, maximumFractionDigits: 1 }),
    unit: "万",
  };
}

export function snapshotPoster(id: string, cover?: string | null): string | null {
  if (cover) return cover;
  if (!id) return null;
  return `/boards-app/assets/${encodeURIComponent(id)}.jpg`;
}

export const BOARD_NAMES: Record<string, string> = {
  hot: "综合热播榜",
  real: "真人剧榜",
  ai: "AI 剧榜",
  comic: "漫剧榜",
};

export const KIND_LABEL: Record<string, string> = { real: "真人剧", ai: "AI 剧", comic: "漫剧" };
