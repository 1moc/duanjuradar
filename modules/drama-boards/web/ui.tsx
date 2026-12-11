import { useEffect, useRef, useState, type ReactNode } from "react";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import { Badge } from "@aihot/web/components/ui/Badge";
import { EmptyState } from "@aihot/web/components/ui/Page";
import { aboutPlatformHref } from "../geo-facts.ts";
import { badgeLabel, formatBeijingStamp, formatDelta, formatHeat } from "./format.ts";
import { BOARDS_NAV_ITEMS, PLATFORM_BOARDS } from "../nav.ts";

export type Failure = {
  ok: false;
  reason?: string;
  message?: string;
  fetchedAt?: string;
  sourceUrl?: string;
};

export function isFailure(v: { ok: boolean } | Failure): v is Failure {
  return v.ok === false;
}

const RANK_COLOR = ["text-rank-1", "text-rank-2", "text-rank-3"];
export const rankColor = (rank: number) => RANK_COLOR[rank - 1] ?? "text-rank-rest";
export const padRank = (rank: number) => String(rank).padStart(2, "0");

/** Keeps the selected chip inside a horizontal scroller without moving the page. */
export function useChipScroll<T extends HTMLElement>(key: string) {
  const ref = useRef<T>(null);
  useEffect(() => {
    const nav = ref.current;
    const node = nav?.querySelector<HTMLElement>("[aria-current='page']");
    if (!nav || !node) return;
    const delta = node.getBoundingClientRect().left - nav.getBoundingClientRect().left;
    const left = nav.scrollLeft + delta - (nav.clientWidth - node.clientWidth) / 2;
    nav.scrollTo({ left: Math.max(0, left) });
  }, [key]);
  return ref;
}

export function PlatformSwitch({ current }: { current: string }) {
  const ref = useChipScroll<HTMLElement>(current);
  return (
    <nav ref={ref} aria-label="短剧榜单" className="mt-4 flex gap-1 overflow-x-auto pb-1 text-ui-caption-lg font-semibold lg:flex-wrap lg:overflow-visible">
      {PLATFORM_BOARDS.map((item) => {
        const active = current === item.id;
        return (
          <IntentLink
            key={item.id}
            to={item.to}
            aria-current={active ? "page" : undefined}
            className={`shrink-0 whitespace-nowrap rounded-tile px-2.5 py-2 ${active ? "bg-accent-soft text-accent" : "text-ink-3 hover:bg-bg-sunk hover:text-ink"}`}
          >
            {item.label}
          </IntentLink>
        );
      })}
    </nav>
  );
}

export function Subnav({ current }: { current: string }) {
  return (
    <nav aria-label="短剧榜单栏目" className="mt-4 flex gap-1 overflow-x-auto pb-1 lg:flex-wrap lg:overflow-visible">
      {BOARDS_NAV_ITEMS.map((item) => {
        const exact = "end" in item && item.end;
        const active = exact ? current === item.to : current === item.to || (item.to !== "/boards" && current.startsWith(item.to + "/"));
        return (
          <IntentLink
            key={item.to}
            to={item.to}
            className={`shrink-0 rounded-full px-3 py-1.5 text-ui-caption-lg font-medium transition-colors ${active ? "bg-accent-soft text-accent" : "text-ink-3 hover:bg-bg-sunk hover:text-ink"}`}
          >
            {item.label}
          </IntentLink>
        );
      })}
    </nav>
  );
}

/** Compact source note. Full license and snapshot details live at /boards/about. */
export function DataNote({ date, stale, douyin = false, partner }: { date?: string | null; stale?: boolean; douyin?: boolean; partner?: "hema" | "xifan" | "lppdj" | null }) {
  const about = aboutPlatformHref(partner === "hema" ? "hema" : partner === "xifan" ? "xifan" : partner === "lppdj" ? "lppdj" : douyin ? "douyin" : "hongguo");
  const link = <IntentLink to={about} className="ml-1 text-ink-3 underline-offset-2 hover:underline">数据说明</IntentLink>;
  if (partner === "lppdj") {
    return (
      <p className="mt-1.5 text-ui-caption leading-relaxed text-ink-4">
        绿泡泡分榜有热榜、口碑榜、漫剧榜、总榜、新剧榜、热搜榜，每种取已采集的最新一期第 1–30 名。只有热榜再分日榜、周榜、月榜和全部、真人、AI。有上一期的分榜写明比较的两个榜期，并区分上升、下降、首次上榜、回榜和落榜；没有上一期的不写升降。有本期热度原文时标成本期热度；本期为空时改展示 catalog 的历史最高热度。0 和空值都不当成热度。不是实时榜。
        {link}
      </p>
    );
  }
  if (partner === "hema") {
    return (
      <p className="mt-1.5 text-ui-caption leading-relaxed text-ink-4">
        河马栏目来自 kuaikaw.cn 首页公开栏目，顺序与来源一致。关注是来源展示文本。没有播放量、评分或官方名次，这里不补。
        {link}
      </p>
    );
  }
  if (partner === "xifan") {
    return (
      <p className="mt-1.5 text-ui-caption leading-relaxed text-ink-4">
        西饭按来源叶子题材排列，热度是展示文本，追剧是来源数字。同名剧用 source 和剧目编号区分。没有官方名次，这里不编。
        {link}
      </p>
    );
  }
  if (douyin) {
    return (
      <p className="mt-1.5 text-ui-caption leading-relaxed text-ink-4">
        抖音数据来自官方「抖音短剧榜」H5 游客接口的公开快照（最热 7 部、最新 4 部，推荐与专题只取首屏），不是全平台剧库，也不是实时榜。没有的指标不填写。
        {link}
      </p>
    );
  }
  return (
    <p className="mt-1.5 text-ui-caption leading-relaxed text-ink-4">
      {date ? <>数据截至 {date} 的公开快照</> : "公开快照数据"}
      {stale ? "，上游已标记可能过期" : ""}
      ，不是实时排行。
      {link}
    </p>
  );
}

export function BoardDateLine({ date, stale, generatedAt, fetchedAt, historyDays }: {
  date?: string | null;
  stale?: boolean;
  generatedAt?: string | null;
  fetchedAt?: string | null;
  historyDays?: number;
}) {
  return (
    <p className="mt-1.5 text-ui-label leading-relaxed text-ink-3">
      {date ? <>数据日期 {date}</> : "数据日期未公布"}
      {generatedAt ? <> · 生成于 {formatBeijingStamp(generatedAt)}</> : null}
      {fetchedAt ? <> · 本站读取 {formatBeijingStamp(fetchedAt)}</> : null}
      {historyDays ? <> · 已追踪 {historyDays} 天</> : null}
    </p>
  );
}

export function FailureState({ data, title = "暂时读不到榜单数据" }: { data: Failure; title?: string }) {
  return (
    <EmptyState
      title={title}
      action={
        <IntentLink to="/boards/about" className="text-ui-label font-medium text-accent">查看数据说明</IntentLink>
      }
    >
      {data.message || "公开快照暂时无法读取，本栏目没有编造排名。"}
    </EmptyState>
  );
}

export function VacantState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <EmptyState title={title}>
      {children ?? "这一期没有可展示的条目。这是真实空态，不是示例榜单。"}
    </EmptyState>
  );
}

export function HeatDelta({ heat, delta }: { heat?: number | null; delta?: number | null }) {
  const d = formatDelta(delta);
  const dirClass = d.dir === "up" ? "text-ok" : d.dir === "down" ? "text-hot" : "text-ink-4";
  return (
    <span className="flex flex-wrap items-baseline gap-x-2 text-ui-caption-lg text-ink-4">
      <span>热度 {formatHeat(heat)}</span>
      {d.dir !== "none" && <span className={dirClass}>{d.text}</span>}
    </span>
  );
}

export function RowBadges({ badge, isNew, tags }: { badge?: string | null; isNew?: boolean; tags?: string[] }) {
  const label = badgeLabel(badge);
  return (
    <span className="mt-0.5 flex flex-wrap items-center gap-1">
      {label && <Badge tone={badge === "new" || isNew ? "accent" : "amber"}>{label}</Badge>}
      {(tags ?? []).slice(0, 3).map((tag) => (
        <Badge key={tag} tone="neutral">{tag}</Badge>
      ))}
    </span>
  );
}

export function RankRow(props: {
  id: string;
  rank?: number | null;
  title: string;
  heat?: number | null;
  delta?: number | null;
  badge?: string | null;
  isNew?: boolean;
  tags?: string[];
  extra?: ReactNode;
  href?: string;
  cover?: string | null;
}) {
  const href = props.href ?? `/boards/dramas/${encodeURIComponent(props.id)}`;
  return (
    <li className="flex items-start gap-3 py-3 pl-3 pr-3">
      {props.rank != null && (
        <span className={`w-8 shrink-0 pt-0.5 text-ui-body font-bold num ${rankColor(props.rank)}`}>{padRank(props.rank)}</span>
      )}
      <IntentLink to={href} className="dj-row-poster" aria-hidden={!props.cover}>
        <Poster src={props.cover} title={props.title} />
      </IntentLink>
      <span className="min-w-0 flex-1">
        <IntentLink to={href} className="block text-ui-body-plus font-semibold text-ink hover:text-accent">
          {props.title}
        </IntentLink>
        <RowBadges badge={props.badge} isNew={props.isNew} tags={props.tags} />
        <span className="mt-1 block">
          <HeatDelta heat={props.heat} delta={props.delta} />
        </span>
        {props.extra}
      </span>
    </li>
  );
}

export function Switcher({ items, current, href }: {
  items: Array<{ id: string; label: string; count?: number }>;
  current: string;
  href: (id: string) => string;
}) {
  return (
    <nav aria-label="切换榜单" className="mt-3 flex flex-wrap gap-1">
      {items.map((item) => {
        const active = item.id === current;
        return (
          <IntentLink
            key={item.id}
            to={href(item.id)}
            className={`rounded-full px-3 py-1.5 text-ui-caption-lg font-medium ${active ? "bg-accent-soft text-accent" : "text-ink-3 hover:bg-bg-sunk hover:text-ink"}`}
          >
            {item.label}
            {item.count != null ? <span className="ml-1 text-ink-4">{item.count}</span> : null}
          </IntentLink>
        );
      })}
    </nav>
  );
}

export function errorPayload(): Failure {
  return {
    ok: false,
    reason: "upstream_unavailable",
    message: "本站暂时读不到榜单接口",
    fetchedAt: new Date().toISOString(),
  };
}

export function EditionHead({
  crumb,
  date,
  eyebrow,
  title,
  actions,
}: {
  crumb: ReactNode;
  date?: ReactNode;
  eyebrow?: string;
  title: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="pb-1 pt-3 lg:pt-1">
      <div className="dj-crumb">
        <div>{crumb}</div>
        {date ? <div>{date}</div> : null}
      </div>
      {eyebrow ? <p className="dj-kicker">{eyebrow}</p> : null}
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
        <h1 data-page-title="" className="dj-title">{title}</h1>
        {actions ? <div className="shrink-0 pb-1">{actions}</div> : null}
      </div>
    </header>
  );
}


export type FilmCardItem = {
  id: string;
  title: string;
  cover?: string | null;
  rank?: number | null;
  heat?: number | null;
  delta?: number | null;
  tags?: string[];
  badge?: string | null;
  isNew?: boolean;
  meta?: string | null;
  highlightRank?: boolean;
};

export function Poster({ src, title }: { src?: string | null; title?: string }) {
  if (src) return <img className="dj-poster" src={src} alt={title ? `${title}的海报` : ""} referrerPolicy="no-referrer" />;
  return <div className="dj-poster-ph" aria-hidden="true">暂无海报</div>;
}

export function DramaPosterCard(item: FilmCardItem) {
  const delta = item.delta != null ? formatDelta(item.delta) : null;
  const badge = badgeLabel(item.badge);
  return (
    <IntentLink to={`/boards/dramas/${encodeURIComponent(item.id)}`} className="dj-film-card">
      <Poster src={item.cover} title={item.title} />
      <div className="dj-film-body">
        {item.rank != null ? <span className={item.highlightRank ? "dj-rank is-top" : "dj-rank"}>#{item.rank}</span> : null}
        <b>{item.title}</b>
        <p className="dj-film-meta">
          {item.heat != null ? <strong>{formatHeat(item.heat)}</strong> : null}
          {delta && delta.dir !== "none" ? ` · ${delta.text}` : null}
          {item.isNew ? " · 新上榜" : null}
          {badge ? ` · ${badge}` : null}
        </p>
        {item.meta ? <p className="dj-film-meta">{item.meta}</p> : null}
        {item.tags && item.tags.length > 0 ? <p className="dj-film-tags">{item.tags.slice(0, 3).join(" · ")}</p> : null}
      </div>
    </IntentLink>
  );
}

export function FilmGrid({ items, initial = 24 }: { items: FilmCardItem[]; initial?: number }) {
  const [shown, setShown] = useState(initial);
  const visible = items.slice(0, shown);
  return (
    <>
      <div className="dj-film-grid">
        {visible.map((item) => <DramaPosterCard key={item.id} {...item} />)}
      </div>
      {shown < items.length ? (
        <button type="button" className="dj-more" onClick={() => setShown((n) => n + initial)}>
          再显示 {Math.min(initial, items.length - shown)} 部（还剩 {items.length - shown}）
        </button>
      ) : null}
    </>
  );
}

export function HighlightSpots({
  cards,
  method,
  source,
}: {
  cards: Array<{ kind: string; title: string; text: string; drama_id?: string; cover?: string | null }>;
  method?: string;
  source?: string;
}) {
  if (!cards.length) return null;
  return (
    <section className="pt-8" aria-labelledby="boards-insights">
      <h2 id="boards-insights" className="text-ui-body font-bold text-ink">本期看点</h2>
      <div className="dj-spots">
        {cards.map((card) => {
          const inner = (
            <>
              {card.cover || card.drama_id ? <Poster src={card.cover} title="" /> : <div className="dj-poster-ph" aria-hidden="true" />}
              <div>
                <p className="dj-spot-kicker">{card.title}</p>
                <p>{card.text}</p>
              </div>
            </>
          );
          return card.drama_id ? (
            <IntentLink key={card.kind + card.text} className="dj-spot" to={`/boards/dramas/${encodeURIComponent(card.drama_id)}`}>{inner}</IntentLink>
          ) : (
            <div key={card.kind + card.text} className="dj-spot">{inner}</div>
          );
        })}
      </div>
      <p className="dj-spot-note">
        {method === "model" ? "根据本期快照要点改写，未编写快照中没有的情节或因果。" : "根据本期快照要点整理，未调用模型，也未编写快照中没有的情节或因果。"}
        {source ? ` 来源：${source}` : null}
      </p>
    </section>
  );
}
