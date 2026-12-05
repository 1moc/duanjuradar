import { useState } from "react";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import { formatHeat } from "./format.ts";
import { BoardDateLine, DataNote, FailureState, VacantState, isFailure, type Failure } from "./ui.tsx";

export type DouyinBoardRow = {
  id: string;
  title: string;
  cover?: string | null;
  tags?: string[];
  play_vv?: number | null;
  fav?: number | null;
  heat?: number | null;
};

export type DouyinBoards =
  | {
      ok: true;
      fetchedAt: string;
      date: string | null;
      suggestion: DouyinBoardRow[];
      topics: Array<{ name: string; series: DouyinBoardRow[] }>;
    }
  | Failure;

function Poster({ src, title, eager }: { src?: string | null; title: string; eager: boolean }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  return src && failedSrc !== src
    ? <img src={src} alt={`${title}的海报`} width={80} height={120} loading={eager ? "eager" : "lazy"} decoding="async" referrerPolicy="no-referrer" onError={() => setFailedSrc(src)} />
    : <span className="dj-rank-placeholder">暂无海报</span>;
}

function DramaCard({ row, eager }: { row: DouyinBoardRow; eager: boolean }) {
  return (
    <li>
      <IntentLink to={`/boards/dramas/${encodeURIComponent(row.id)}`} className="dj-rank-card">
        <span className="dj-rank-cover">
          <Poster src={row.cover} title={row.title} eager={eager} />
        </span>
        <span className="dj-rank-content">
          <span className="dj-rank-meta">
            <span className="dj-rank-genre">{row.tags?.[0] ?? ""}</span>
          </span>
          <span className="dj-rank-title">{row.title}</span>
          <span className="dj-rank-metrics">
            {row.play_vv != null && <span><small>播放</small><strong>{formatHeat(row.play_vv)}</strong></span>}
            {row.fav != null && <span><small>收藏</small><b>{formatHeat(row.fav)}</b></span>}
            {row.heat != null && <span><small>热度</small><b>{formatHeat(row.heat)}</b></span>}
          </span>
        </span>
        <span className="dj-rank-next" aria-hidden="true">›</span>
      </IntentLink>
    </li>
  );
}

function DramaGrid({ label, rows }: { label: string; rows: DouyinBoardRow[] }) {
  if (rows.length === 0) return <VacantState title={`${label}没有可展示的剧目`}>这份抖音快照里没有这一名单。</VacantState>;
  return (
    <ul className="dj-rank-grid" aria-label={label}>
      {rows.map((row, index) => <DramaCard key={`${row.id}-${index}`} row={row} eager={index < 4} />)}
    </ul>
  );
}

/** Current Douyin suggestion and topic cards. Not part of the Hongguo journal issue. */
export function DouyinJournalBoards({ data }: { data: DouyinBoards }) {
  return (
    <section className="mt-10 border-t border-line pt-8" aria-label="抖音推荐榜与专题榜">
      <p className="dj-kicker">Douyin / 抖音短剧</p>
      <p className="mt-2 text-ui-label leading-relaxed text-ink-3">当前公开快照，随抖音主榜更新。不是上面这一期红果日报的历史内容。</p>
      {isFailure(data) ? <FailureState data={data} title="暂时读不到抖音推荐榜" /> : (
        <>
          <BoardDateLine date={data.date} fetchedAt={data.fetchedAt} />
          <div className="mt-6">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="douyin-suggestion" className="text-ui-body font-bold text-ink">推荐榜</h2>
              <p className="text-ui-caption text-ink-4">{data.suggestion.length} 部 · 官方为你推荐</p>
            </div>
            <div className="dj-stats"><span>按接口返回顺序，不编排名</span></div>
            <DramaGrid label="推荐榜" rows={data.suggestion} />
          </div>
          <div className="mt-8">
            <h2 id="douyin-topics" className="text-ui-body font-bold text-ink">专题榜</h2>
            {data.topics.length === 0 ? <VacantState title="专题榜没有可展示的剧目">这份抖音快照里没有专题。</VacantState> : data.topics.map((topic, index) => (
              <section key={`${topic.name}-${index}`} aria-labelledby={topic.name ? `douyin-topic-${index}` : undefined} className="mt-4">
                {topic.name ? (
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 id={`douyin-topic-${index}`} className="text-ui-body font-bold text-ink">{topic.name}</h3>
                    <p className="text-ui-caption text-ink-4">{topic.series.length} 部</p>
                  </div>
                ) : null}
                <DramaGrid label={topic.name || "专题"} rows={topic.series} />
              </section>
            ))}
          </div>
          <DataNote douyin />
        </>
      )}
    </section>
  );
}
