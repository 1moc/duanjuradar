import { beijingDate, beijingTime } from "@aihot/contracts/time";
/** Display helpers for published chart numbers. Not copied from upstream source. */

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

export const EDITION_ATTRIBUTION = {
  project: "drama-radar",
  repo: "https://github.com/SentDz/drama-radar",
  pages: "https://sentdz.github.io/drama-radar/",
  baseline: "083b319b1eb7689cd546d31e45a53a0b7a6602f1",
  edition: "operator-upload-20261123",
  latestDate: "2026-11-20",
  license: "上游仓库未附带 LICENSE，GitHub 亦未标注许可证。本栏目转载运营者上传的已发布公开快照，未把采集脚本接入本站，也不在本站对红果短剧做采集。",
  dataUse: "捆绑数据截至 2026-11-20，生成于 2026-11-21 14:48:14（北京时间）。原始榜单来自红果短剧官网公开页面。上游说明数据仅用于研究和内部分析，转载或商用前请自行确认平台条款。本栏目供参考，不是实时榜，也不保证官方当天已刷新。",
};
