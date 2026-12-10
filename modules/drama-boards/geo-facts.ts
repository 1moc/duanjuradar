// Fact lines for public board pages. Dates, titles and ranks come from the caller.
// Missing numbers stay missing: this file does not fill them with 0 or with another day's snapshot.
import { beijingDate } from "@aihot/contracts/time";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

const HONG_LABELS: Record<string, string> = {
  hot: "综合热播榜",
  real: "真人剧榜",
  ai: "AI 剧榜",
  comic: "漫剧榜",
};

const DOUYIN_LABELS: Record<string, string> = {
  hot: "热剧榜",
  newest: "新剧榜",
};

const HONG_ORDER = ["hot", "real", "ai", "comic"];
const DOUYIN_ORDER = ["hot", "newest"];

export type PlatformId = "hongguo" | "douyin" | "hema" | "xifan";

export function boardJournalDayPath(date: string | null | undefined): string | null {
  if (!date || !DAY.test(date)) return null;
  return `/boards/journal/day-${date}`;
}

export function aboutPlatformHref(platform: PlatformId | "lppdj"): string {
  return `/boards/about#${platform}`;
}

export function latestSnapshotLabel(date: string | null | undefined): string {
  return date && DAY.test(date) ? `最近成功快照：${date}` : "最近成功快照：未公布";
}

export function snapshotDay(value: string | null | undefined): string | null {
  if (!value) return null;
  if (DAY.test(value)) return value;
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return null;
  const day = beijingDate(value);
  return DAY.test(day) ? day : null;
}

function adjacentDays(a: string, b: string): boolean {
  return Math.abs(Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`)) === 86_400_000;
}

function finiteRank(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

function deltaPhrase(delta: number): string {
  if (delta > 0) return `上升 ${delta} 位`;
  if (delta < 0) return `下降 ${Math.abs(delta)} 位`;
  return "持平（名次差为 0）";
}

export function observationNote(dates: Array<string | null | undefined>): string {
  const days = [...new Set(dates.map((value) => snapshotDay(value)).filter((day): day is string => !!day))].sort();
  if (!days.length) return "暂无记录";
  if (days.length === 1) return `已收录 1 期（${days[0]}），暂无法比较趋势。`;
  return `${days[0]} 至 ${days[days.length - 1]} · ${days.length} 个观测值`;
}

export type RankPoint = { date?: string | null; ranks?: Record<string, number | null> | null };

export type DramaRankInput = {
  platform: PlatformId | null;
  episodes?: number | null;
  launchedOn?: string | null;
  snapshotDate?: string | null;
  ranks?: Record<string, number | null> | null;
  points?: RankPoint[] | null;
  deltas?: Record<string, number | null> | null;
  hotRank?: number | null;
  newRank?: number | null;
};

function platformName(platform: PlatformId | null): string | null {
  if (platform === "hongguo") return "红果短剧";
  if (platform === "douyin") return "抖音";
  if (platform === "hema") return "河马";
  if (platform === "xifan") return "西饭";
  return null;
}

function boardLabel(platform: PlatformId | null, key: string): string {
  if (platform === "douyin") return DOUYIN_LABELS[key] ?? key;
  if (platform === "hongguo") return HONG_LABELS[key] ?? key;
  return key;
}

function orderedKeys(platform: PlatformId | null, keys: string[]): string[] {
  const order = platform === "douyin" ? DOUYIN_ORDER : HONG_ORDER;
  return [...keys].sort((a, b) => {
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
}

function observations(points: RankPoint[] | null | undefined, key: string): Array<{ day: string; rank: number }> {
  const out: Array<{ day: string; rank: number }> = [];
  for (const point of points ?? []) {
    const day = snapshotDay(point.date);
    const rank = finiteRank(point.ranks?.[key]);
    if (!day || rank == null) continue;
    const same = out.findIndex((item) => item.day === day);
    if (same >= 0) out[same] = { day, rank };
    else out.push({ day, rank });
  }
  out.sort((a, b) => a.day < b.day ? -1 : a.day > b.day ? 1 : 0);
  return out;
}

export function dramaProfileText(input: DramaRankInput): { profile: string; movement: string } {
  const ranks: Record<string, number | null> = { ...(input.ranks ?? {}) };
  if (input.platform === "douyin") {
    if (finiteRank(ranks.hot) == null && finiteRank(input.hotRank) != null) ranks.hot = input.hotRank ?? null;
    if (finiteRank(ranks.newest) == null && finiteRank(input.newRank) != null) ranks.newest = input.newRank ?? null;
  }
  const keys = orderedKeys(input.platform, [...new Set([
    ...Object.keys(ranks),
    ...(input.points ?? []).flatMap((point) => Object.keys(point.ranks ?? {})),
  ])]);
  const bits: string[] = [];
  if (typeof input.episodes === "number" && Number.isFinite(input.episodes) && input.episodes > 0) bits.push(`${input.episodes} 集`);
  if (input.launchedOn && DAY.test(input.launchedOn)) bits.push(`${input.launchedOn} 上线`);
  const currentRanks = keys.flatMap((key) => {
    const rank = finiteRank(ranks[key]);
    return rank == null ? [] : [`${boardLabel(input.platform, key)}第 ${rank} 名`];
  });
  const profile: string[] = [];
  if (bits.length) profile.push(`${bits.join("，")}。`);
  const name = platformName(input.platform);
  if (name) profile.push(`当期平台${name}。`);
  if (currentRanks.length) profile.push(`${currentRanks.join("，")}。`);
  else if (input.platform === "hema" || input.platform === "xifan") profile.push("没有官方名次，不编排名。");
  else if (input.platform) profile.push("当期快照没有名次。");

  const movement: string[] = [];
  if (input.platform === "hema" || input.platform === "xifan") {
    movement.push("没有官方名次，不推算涨幅。");
  } else {
    for (const key of keys) {
      const label = boardLabel(input.platform, key);
      const current = finiteRank(ranks[key]);
      const series = observations(input.points, key);
      const delta = input.deltas && Object.prototype.hasOwnProperty.call(input.deltas, key) ? input.deltas[key] : undefined;
      const given = typeof delta === "number" && Number.isFinite(delta) ? delta : null;
      if (series.length >= 2) {
        const older = series[series.length - 2]!;
        const newer = series[series.length - 1]!;
        const continuous = adjacentDays(older.day, newer.day);
        let line = `${label}${continuous ? "有连续可比快照" : "有两期快照，但日期不相邻"}：${older.day} 第 ${older.rank} 名，${newer.day} 第 ${newer.rank} 名。`;
        if (!continuous) line += "不相邻的两期不说成连续一日变化。";
        if (given != null && continuous && older.rank - newer.rank === given) {
          line += `快照给出的名次差为${deltaPhrase(given)}，与这两期名次之差一致。`;
        } else if (given != null) {
          line += continuous
            ? `当期另给出名次差${deltaPhrase(given)}，与这两期名次之差不一致，这里不改写名次。`
            : `当期另给出名次差${deltaPhrase(given)}，来源是本期差值，不把它当成这两期间的连续变化。`;
        }
        if (current != null && current !== newer.rank) {
          line += `当期榜单字段是第 ${current} 名，与最近历史点不同，两边都保留，不互相覆盖。`;
        }
        movement.push(line);
        continue;
      }
      if (series.length === 1) {
        const only = series[0]!;
        let line = `${label}只有 ${only.day} 第 ${only.rank} 名。`;
        line += given != null
          ? `当期快照给出的名次差为${deltaPhrase(given)}，来源是本期差值，没有上一期名次，不反推。`
          : "没有上一期名次，也不推算涨幅。";
        if (current != null && current !== only.rank) line += `当期榜单字段是第 ${current} 名，与这一历史点不同，两边都保留。`;
        movement.push(line);
        continue;
      }
      if (current != null) {
        const when = snapshotDay(input.snapshotDate);
        let line = `${label}当期第 ${current} 名${when ? `（${when}）` : ""}。没有历史点，也不推算涨幅。`;
        if (given != null) line += `当期快照给出的名次差为${deltaPhrase(given)}，来源是本期差值，没有上一期名次，不反推。`;
        movement.push(line);
      }
    }
  }
  return { profile: profile.join(""), movement: movement.join("") };
}

export type BriefRow = { title: string; rank: number; delta: number | null; badge: string | null };
export type BriefBoard = { id: string; label: string; date: string | null; prev_date: string | null; rows: BriefRow[] };
export type BriefSnapshot = { date: string | null; prev_date: string | null; boards: BriefBoard[] };

export type DayBoardNote = { label: string; text: string };
export type DayFacts = { heading: string; lead: string; boards: DayBoardNote[] };
export type PublishedDay = {
  date: string;
  headline?: string | null;
  deck?: string | null;
  sections?: Array<[string, string]>;
};

function retainedRows(rows: BriefRow[]): BriefRow[] {
  return rows.filter((row) =>
    row.badge !== "new" && row.badge !== "back" && row.badge !== "return"
    && typeof row.delta === "number" && Number.isFinite(row.delta)
    && row.title.trim()
    && finiteRank(row.rank) != null);
}

function boardNote(board: BriefBoard): string {
  const top = board.rows.find((row) => row.rank === 1 && row.title.trim());
  const parts = [top ? `榜首是《${top.title.trim()}》，第 1 名。` : "没有第 1 名条目，不写榜首。"];
  const retained = retainedRows(board.rows);
  if (!retained.length) {
    parts.push("没有可比较的留榜条目。留榜只计仍在榜、不是新上榜或回榜、且当期快照给出了名次差的剧。");
    return parts.join("");
  }
  const ranks = retained.map((row) => row.rank);
  const min = Math.min(...ranks);
  const max = Math.max(...ranks);
  const span = min === max ? `本期名次为第 ${min} 名` : `本期名次从第 ${min} 名到第 ${max} 名`;
  parts.push(`留榜 ${retained.length} 部，${span}。留榜只计仍在榜、不是新上榜或回榜、且当期快照给出了名次差的剧。`);
  const climber = retained.reduce((best, row) => (row.delta ?? 0) > (best.delta ?? 0) ? row : best);
  const delta = climber.delta ?? 0;
  if (delta > 0) {
    parts.push(`留榜名次差最大的是《${climber.title.trim()}》，本期第 ${climber.rank} 名，当期快照给出的名次差为上升 ${delta} 位。来源是该行的名次差，这里不换算上一期名次。`);
  } else if (delta < 0) {
    parts.push("留榜条目的名次差都没有上升。");
  } else {
    parts.push("留榜名次差最大为 0，没有上升。");
  }
  return parts.join("");
}

const PUBLISHED_BOARD_NAMES = ["真人剧热播榜", "AI剧热播榜", "漫剧热播榜", "综合榜", "热播榜", "真人剧榜", "AI剧榜", "漫剧榜"];

function namesInPublished(text: string): string[] {
  let rest = text;
  const found: string[] = [];
  for (const name of PUBLISHED_BOARD_NAMES) {
    if (!rest.includes(name)) continue;
    found.push(name);
    rest = rest.split(name).join("");
  }
  return found;
}

function publishedDayFacts(issue: PublishedDay): DayFacts | null {
  const headline = issue.headline?.trim() ?? "";
  const deck = issue.deck?.trim() ?? "";
  if (!headline && !deck) return null;
  const body = [headline, deck, ...(issue.sections ?? []).flat().map((part) => part.trim())].filter(Boolean).join("\n");
  const names = namesInPublished(body);
  const summary = deck || headline;
  const lead = summary.includes("红果") ? summary : `数据日期 ${issue.date}，平台红果短剧。${summary}`;
  return {
    heading: `${issue.date} 红果短剧${names.length ? names.join("、") : "榜单"}日报`,
    lead,
    boards: [],
  };
}

export function hongguoDayPage(snapshot: BriefSnapshot | null, issueDate: string | null, published?: PublishedDay | null): DayFacts | null {
  if (!issueDate || !DAY.test(issueDate)) return null;
  const matched = snapshot && snapshotDay(snapshot.date) === issueDate ? snapshot : null;
  if (matched) {
    const boards = matched.boards.filter((board) => board.label.trim() && (!board.date || snapshotDay(board.date) === issueDate));
    if (!boards.length) {
      const archived = published ? publishedDayFacts({ ...published, date: issueDate }) : null;
      if (archived) return archived;
      return {
        heading: `${issueDate} 红果短剧榜单日报`,
        lead: `数据日期 ${issueDate}，平台红果短剧。这一期快照没有可展示的榜单条目，不写榜首和异动。`,
        boards: [],
      };
    }
    const ordered = [...boards].sort((a, b) => {
      const ia = HONG_ORDER.indexOf(a.id);
      const ib = HONG_ORDER.indexOf(b.id);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
    });
    const labels = ordered.map((board) => board.label.trim());
    const prevs = [...new Set(ordered.flatMap((board) => {
      const day = snapshotDay(board.prev_date);
      return day ? [day] : [];
    }))];
    const packPrev = snapshotDay(matched.prev_date);
    let compare: string;
    if (prevs.length === 1 && (!packPrev || packPrev === prevs[0])) compare = `比较日期为 ${prevs[0]} 与 ${issueDate}。`;
    else if (!prevs.length && packPrev) compare = `比较日期为 ${packPrev} 与 ${issueDate}。`;
    else if (!prevs.length && !packPrev) compare = "这一期快照没有给出上一期日期，不做跨期比较。";
    else compare = "各榜给出的上一期日期不一致，不合并成同一个比较日期。";
    const primary = ordered.find((board) => board.id === "hot") ?? ordered[0]!;
    const top = primary.rows.find((row) => row.rank === 1 && row.title.trim());
    const lead = [
      `数据日期 ${issueDate}，平台红果短剧，榜种为${labels.join("、")}。`,
      compare,
      top ? `${primary.label.trim()}榜首是《${top.title.trim()}》，第 1 名。` : `${primary.label.trim()}没有第 1 名条目，不写榜首。`,
    ];
    const climber = retainedRows(primary.rows).reduce<BriefRow | null>((best, row) => !best || (row.delta ?? 0) > (best.delta ?? 0) ? row : best, null);
    if (climber && (climber.delta ?? 0) > 0) {
      lead.push(`${primary.label.trim()}留榜名次差最大的是《${climber.title.trim()}》，本期第 ${climber.rank} 名，当期快照给出的名次差为上升 ${climber.delta} 位。来源是该行的名次差，这里不换算上一期名次。`);
    }
    return {
      heading: `${issueDate} 红果短剧${labels.join("、")}日报`,
      lead: lead.join(""),
      boards: ordered.map((board) => ({ label: board.label.trim(), text: boardNote(board) })),
    };
  }
  const archived = published ? publishedDayFacts({ ...published, date: issueDate }) : null;
  if (archived) return archived;
  return {
    heading: `${issueDate} 红果短剧榜单日报`,
    lead: `数据日期 ${issueDate}，平台红果短剧。这一期没有归档快照，也没有已发布的标题或摘要，不引用其他日期的榜首和名次。`,
    boards: [],
  };
}

export type PlatformFact = {
  id: PlatformId;
  name: string;
  source: string;
  coverage: string;
  metrics: string;
  latestDate: string | null;
  fetchedAt: string | null;
  tracked: string | null;
};

export type AboutFacts = {
  baseline: { date: string; generatedAt: string | null; historyDays: number; label: "初始基准" } | null;
  platforms: PlatformFact[];
};

export type AboutBoardStamp = { label: string; count?: number | null; labelDate?: string | null };

function dated(value: string | null | undefined): string | null {
  const day = snapshotDay(value);
  return day;
}

export function describePlatforms(input: {
  baseline: { date: string; generatedAt: string | null; historyDays: number } | null;
  hongguo: { date: string | null; fetchedAt: string | null; historyDays?: number | null; boards: AboutBoardStamp[] } | null;
  douyin: { date: string | null; fetchedAt: string | null } | null;
  hema: { date: string | null; fetchedAt: string | null; columns: number | null; titles: number | null } | null;
  xifan: { date: string | null; fetchedAt: string | null; genres: number | null; titles: number | null } | null;
}): AboutFacts {
  const baseline = input.baseline && dated(input.baseline.date)
    ? { date: dated(input.baseline.date)!, generatedAt: input.baseline.generatedAt, historyDays: input.baseline.historyDays, label: "初始基准" as const }
    : null;
  const hongguoBoards = input.hongguo?.boards.filter((board) => board.label.trim()) ?? [];
  const hongguoCoverage = !input.hongguo
    ? "还没有读到红果最近成功快照，覆盖范围不补。"
    : hongguoBoards.length
      ? `最近成功快照列出${hongguoBoards.map((board) => {
          const count = typeof board.count === "number" && Number.isFinite(board.count) ? `${board.count} 部` : "";
          const when = dated(board.labelDate);
          const extra = [count, when ? `榜单日期 ${when}` : ""].filter(Boolean).join("，");
          return extra ? `${board.label.trim()}（${extra}）` : board.label.trim();
        }).join("、")}。`
      : "最近成功快照没有列出榜单，覆盖范围不补。";
  const hemaCoverage = !dated(input.hema?.date)
    ? "还没有读到河马快照，覆盖范围不补。"
    : input.hema?.columns != null && input.hema.titles != null
      ? `来源栏目 ${input.hema.columns} 个，已收录剧目 ${input.hema.titles} 部。顺序与来源一致。`
      : "河马栏目来自 kuaikaw.cn 首页公开栏目，顺序与来源一致。说明页不逐部点数。";
  const xifanCoverage = !dated(input.xifan?.date)
    ? "还没有读到西饭快照，覆盖范围不补。"
    : input.xifan?.genres != null && input.xifan.titles != null
      ? `叶子题材 ${input.xifan.genres} 个，已收录剧目 ${input.xifan.titles} 部。`
      : "西饭按来源叶子题材排列。说明页不逐部点数。";
  const tracked = input.hongguo && typeof input.hongguo.historyDays === "number" && input.hongguo.historyDays > 0
    ? `最近成功快照已追踪 ${input.hongguo.historyDays} 天。`
    : null;
  const platforms: PlatformFact[] = [
    {
      id: "hongguo",
      name: "红果短剧",
      source: "原始榜单来自红果短剧官网公开页面。本栏目读取已发布快照，打开页面时不重新抓取。",
      coverage: hongguoCoverage,
      metrics: "名次、热度、收藏、点赞、评分只展示快照里已有的数字。名次差只在快照给出时展示；没有上一期名次就不反推，缺值也不写成 0。",
      latestDate: dated(input.hongguo?.date),
      fetchedAt: input.hongguo?.fetchedAt ?? null,
      tracked,
    },
    {
      id: "douyin",
      name: "抖音",
      source: "数据来自官方「抖音短剧榜」H5 游客接口的公开快照。",
      coverage: "最热 7 部、最新 4 部，推荐与专题只取首屏。不是全平台剧库。",
      metrics: "热剧榜和新剧榜保留官方名次。推荐榜和专题榜按官方顺序，不编排名。没有的指标不填写。",
      latestDate: dated(input.douyin?.date),
      fetchedAt: input.douyin?.fetchedAt ?? null,
      tracked: null,
    },
    {
      id: "hema",
      name: "河马",
      source: "河马栏目来自 kuaikaw.cn 首页公开栏目。",
      coverage: hemaCoverage,
      metrics: "关注是来源展示文本。没有播放量、评分或官方名次，这里不补。",
      latestDate: dated(input.hema?.date),
      fetchedAt: input.hema?.fetchedAt ?? null,
      tracked: null,
    },
    {
      id: "xifan",
      name: "西饭",
      source: "西饭读取游客 JSON 的题材和聚合列表；官网链接只核对 youlishipin.com。",
      coverage: xifanCoverage,
      metrics: "按来源叶子题材排列。热度是展示文本，追剧是来源数字。同名剧用 source 和剧目编号区分。没有官方名次，这里不编。",
      latestDate: dated(input.xifan?.date),
      fetchedAt: input.xifan?.fetchedAt ?? null,
      tracked: null,
    },
  ];
  return { baseline, platforms };
}
