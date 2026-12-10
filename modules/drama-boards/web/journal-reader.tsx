import type { ReactNode } from "react";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import { DataNote } from "./ui.tsx";
import { EDITION_LABEL as KIND_LABEL, periodLabel, type JournalIndexEntry } from "./journal-format.ts";

export const EDITION_LABEL: Record<string, string> = { ...KIND_LABEL, other: "期刊" };
export const CHANNEL_LABEL: Record<string, string> = { day: "单剧细读", week: "一周对读", month: "月度长线观察", other: "本期观察" };

export type JournalPick = {
  id: string; title: string; heading?: string | null; episodes?: number | null; tags: string[];
  plot: string; highlight: string; reason: string; verdict: string; synopsis?: string | null;
};
export type JournalBody = {
  slug: string; title: string; date: string | null; kind: string; excerpt: string;
  headline?: string | null; deck?: string | null; start?: string | null; end?: string | null;
  expected?: number; days?: number; markdown: string; download?: string; poster?: string | null;
  period_label?: string; picks?: JournalPick[]; sections?: Array<[string, string]>;
  audience?: string | null; comparison?: string | null; focus?: string | null; metric?: string | null;
  ranking?: Array<[string, string, string]>; genres?: Array<[string, number]>; titles?: number | null;
  prev_slug?: string | null; next_slug?: string | null;
  dayFacts?: { heading: string; lead: string; boards?: Array<{ label: string; text: string }> } | null;
};
export type JournalIndexItem = JournalIndexEntry;

export function JournalReader({ issue, issues, total, share, afterArticle }: { issue: JournalBody; issues: JournalIndexItem[]; total?: number; share?: ReactNode; afterArticle?: ReactNode }) {
  const kind = issue.kind || "day";
  const same = issues.filter((i) => i.kind === kind);
  const label = EDITION_LABEL[kind] ?? "期刊";
  const period = issue.period_label ?? periodLabel(issue);
  const coverage = issue.start && issue.end && issue.start !== issue.end ? `${issue.start} 至 ${issue.end}` : (issue.start ?? issue.date ?? "");
  const days = issue.days, expected = issue.expected;
  const archiveCount = total ?? same.length;
  const day = kind === "day";
  const sections = issue.sections ?? [];
  return (
    <div className="journal-body">
      <div className="dj-journal-head">
        <div>
          <p className="dj-kicker">{day ? "RANKING BRIEF / 短剧观察" : "DRAMA JOURNAL"}</p>
          <h1 data-page-title="" className="dj-title dj-journal-heading">{day ? (issue.dayFacts?.heading || (issue.date ? `${issue.date} 红果短剧榜单日报` : "红果榜单日报")) : "短剧观察"}</h1>
        </div>
        <div className="flex items-end gap-4">
          {share ? <div className="hidden lg:block">{share}</div> : null}
          <a className={day ? "dj-archive-jump whitespace-nowrap" : "dj-archive-jump side:hidden"} href="#archive">往期归档 · {archiveCount} 期</a>
        </div>
      </div>
      {day && issue.dayFacts?.lead ? <p className="mt-3 text-ui-body leading-relaxed text-ink-2" data-snapshot-lead="">{issue.dayFacts.lead}</p> : null}
      {day && issue.dayFacts?.boards?.length ? (
        <div className="mt-4 space-y-3">
          {issue.dayFacts.boards.map((board) => (
            <section key={board.label} className="rounded-card border border-line bg-surface px-4 py-3" data-board-note={board.label}>
              <h2 className="text-ui-body font-bold text-ink">{board.label}</h2>
              <p className="mt-1 text-ui-label leading-relaxed text-ink-2">{board.text}</p>
            </section>
          ))}
        </div>
      ) : null}
      {day ? <p className="mt-1 text-ui-label text-ink-3">一起看名次、题材和收藏的关键变化。</p> : null}
      {day ? (
        <article className="rounded-card border border-line border-t-2 border-t-accent bg-surface px-4 py-5 sm:px-5">
          <div className="flex flex-wrap items-center gap-2 text-ui-caption text-ink-3">
            <span className="rounded-tile bg-accent-soft px-2 py-1 font-semibold text-accent">本期观察</span>
            <span>数据日期 · <time dateTime={issue.date ?? undefined}>{period}</time></span>
            <span>公开快照 · 非实时</span>
          </div>
          <h2 className="mt-2 text-ui-heading-md font-bold leading-snug text-ink [text-wrap:balance] sm:text-ui-heading-lg">{issue.headline || issue.title}</h2>
          {issue.deck ? <p className="mt-2 text-ui-body leading-relaxed text-ink-2">{issue.deck}</p> : null}
        </article>
      ) : (
        <article className={`dj-journal-cover ${issue.poster ? "has-image" : ""}`}>
          {issue.poster ? <img src={issue.poster} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} /> : null}
          <div className="folio">{label}　/　{period}</div>
          <h2>{issue.headline || issue.title}</h2>
          {issue.deck ? <p>{issue.deck}</p> : null}
        </article>
      )}
      <div className="dj-issue-nav">
        <span>
          {days != null && expected != null ? <>实收 {days}/{expected} 天　·　</> : null}
          {coverage}
          {days != null && expected != null && days < expected ? "　·　阶段刊" : null}
        </span>
        <div>
          {issue.prev_slug ? <IntentLink to={`/boards/journal/${encodeURIComponent(issue.prev_slug)}`}>上一期</IntentLink> : null}
          {issue.next_slug ? <IntentLink to={`/boards/journal/${encodeURIComponent(issue.next_slug)}`}>下一期</IntentLink> : null}
          {issue.download ? <a href={issue.download} download>保存本期全文</a> : null}
        </div>
      </div>
      {day && (sections.length > 0 || !!issue.genres?.length) && (
        <div className="my-4 grid min-w-0 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_245px]">
          {sections.length > 0 && (
            <section className="min-w-0 overflow-hidden rounded-card border border-line bg-surface">
              <div className="border-b border-line px-4 py-3">
                <h2 className="text-ui-body font-bold text-ink">本期关键变化</h2>
                <p className="mt-1 text-ui-caption text-ink-3">按这期已发布的快照解读展示。</p>
              </div>
              <ol className="divide-y divide-line-soft px-4">
                {sections.map(([label, text], i) => (
                  <li key={`${label}-${i}`} className="flex items-start gap-3 py-3">
                    <span className="num shrink-0 rounded-tile bg-accent-soft px-1.5 py-0.5 text-ui-caption font-semibold text-accent" aria-hidden="true">{String(i + 1).padStart(2, "0")}</span>
                    <div className="min-w-0">
                      <h3 className="text-ui-label font-bold text-ink">{label}</h3>
                      <p className="mt-1 text-ui-label leading-relaxed text-ink-3">{text}</p>
                    </div>
                  </li>
                ))}
              </ol>
              {issue.audience ? <p className="border-t border-line px-4 py-3 text-ui-label leading-relaxed text-ink-3"><strong className="mr-2 text-ink">平台评分</strong>{issue.audience}</p> : null}
            </section>
          )}
          {!!issue.genres?.length && (
            <aside aria-label="题材风向" className="min-w-0 rounded-card border border-line bg-surface px-4 py-3">
              <h2 className="text-ui-body font-bold text-ink">题材风向</h2>
              <ul className="mt-2 divide-y divide-line-soft">
                {issue.genres.map(([name, share]) => (
                  <li key={name} className="flex items-baseline justify-between gap-2 py-2 text-ui-label text-ink-3">
                    <span>{name}</span><span className="num font-bold text-accent">{share.toFixed(1)}%</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-ui-caption text-ink-4">按日等权平均，可重复计入多个题材。</p>
            </aside>
          )}
        </div>
      )}
      <section className="dj-reading">
        <h2>{CHANNEL_LABEL[kind] ?? "本期观察"}</h2>
        {(issue.picks ?? []).map((card) => (
          <article className="dj-pick" key={card.id}>
            <div className="dj-pick-heading">
              <h3><IntentLink to={`/boards/dramas/${encodeURIComponent(card.id)}`}>《{card.title}》</IntentLink></h3>
              <small>{[card.episodes != null ? `${card.episodes} 集` : null, card.tags.slice(0, 3).join(" · ")].filter(Boolean).join("　/　")}</small>
            </div>
            <dl>
              <dt>剧情</dt><dd>{card.plot}</dd>
              <dt>看点</dt><dd>{card.highlight}</dd>
              <dt>为什么选它</dt><dd>{card.reason}</dd>
            </dl>
            <div className="dj-verdict"><b>一句话短评</b><p>{card.verdict}</p></div>
            {card.synopsis ? (
              <details>
                <summary>对照原始简介</summary>
                <p>{card.synopsis}</p>
              </details>
            ) : null}
          </article>
        ))}
        {issue.comparison ? <p className="mt-4 text-ui-body text-ink-2">{issue.comparison}</p> : null}
      </section>
      {!day && sections.length > 0 && (
        <section className="mb-6">
          <h2 className="text-ui-body font-bold text-ink mb-2">本期数据解读</h2>
          {sections.map(([h, s]) => (
            <div className="dj-analysis-row" key={h}><b>{h}</b><p>{s}</p></div>
          ))}
          {issue.audience ? <div className="dj-analysis-row"><b>平台评分</b><p>{issue.audience}</p></div> : null}
        </section>
      )}
      <div className="dj-dossier">
        {issue.ranking && issue.ranking.length > 0 && (
          <section className="dj-panel">
            <h2>{issue.focus || "本期作品"}</h2>
            <table className="dj-rank-record mt-2">
              <thead><tr><th>作品</th><th>{issue.metric || "名次"}</th></tr></thead>
              <tbody>
                {issue.ranking.map(([name, value, id]) => (
                  <tr key={id || name}>
                    <td>{id ? <IntentLink to={`/boards/dramas/${encodeURIComponent(id)}`}>{name}</IntentLink> : name}</td>
                    <td>{value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        )}
        {!day && issue.genres && issue.genres.length > 0 && (
          <section className="dj-panel">
            <h2>题材热度份额</h2>
            <ul className="mt-2 space-y-1 text-ui-label">
              {issue.genres.map(([name, share]) => (
                <li key={name}>{name}　{share.toFixed(1)}%</li>
              ))}
            </ul>
            <p className="mt-2 text-ui-caption text-ink-4">按日等权平均，可重复计入多个题材</p>
          </section>
        )}
      </div>
      {afterArticle}
      <div id="archive" className={day ? "mt-8" : "mt-8 side:hidden"}>
        <h2 className="text-ui-body font-bold text-ink">{label}归档</h2>
        <p className="text-ui-caption text-ink-4 mb-2">共 {same.length} 期，按自然周期倒序排列</p>
        <ArchiveGrid items={same} current={issue.slug} />
      </div>
      <DataNote date={issue.date} />
    </div>
  );
}

function ArchiveGrid({ items, current }: { items: JournalIndexItem[]; current: string }) {
  const groups = new Map<string, JournalIndexItem[]>();
  for (const q of items) {
    const key = (q.start ?? q.date ?? q.slug).slice(0, 7);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(q);
  }
  return (
    <div>
      {[...groups].map(([key, list]) => (
        <div key={key}>
          <h3 className="dj-yearmonth">{key}</h3>
          <div className="dj-archivegrid">
            {list.map((q) => (
              <IntentLink key={q.slug} to={`/boards/journal/${encodeURIComponent(q.slug)}`} {...(q.slug === current ? { "aria-current": "date" as const } : {})}>
                {q.start && q.end && q.start !== q.end ? `${q.start} 至 ${q.end}` : (q.start ?? q.date ?? q.slug)}
              </IntentLink>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
