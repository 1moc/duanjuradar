// Moving between 短剧观察 issues: the archive column on wide desktops; on phones the kind switch
// in the bar (JournalLayout) and recent-issue chips under it, which narrower desktops show above the paper.
import { useEffect, useState } from "react";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import { PillTabs } from "@aihot/web/components/ui/Tabs";
import { IconChevronRight } from "@aihot/web/components/icons";
import {
  EDITION_LABEL,
  JOURNAL_KINDS,
  type JournalKind,
  type JournalIndexEntry,
  journalArchiveGroups,
  journalArchiveMark,
  journalChipLabel,
  kindHref,
  listTitle,
  issuePath,
  issuesOfKind,
  type JournalArchiveGroup,
} from "./journal-format.ts";

/**
 * 日报 / 周报 / 月报 as the site's pill switch. Every place keeps its own layoutId: all of them
 * stay mounted, hidden by width. A kind with no published issue opens the empty-kind address,
 * not an invented period.
 */
export function JournalKindSwitch({
  kind, issues, phone = false, layoutId = phone ? "journal-kind-phone" : "journal-kind",
}: {
  kind: JournalKind;
  issues: JournalIndexEntry[];
  phone?: boolean;
  layoutId?: string;
}) {
  return (
    <PillTabs
      fill={!phone}
      size={phone ? "sm" : "md"}
      layoutId={layoutId}
      label="切换日报、周报、月报"
      active={kind}
      items={JOURNAL_KINDS.map((k) => ({
        key: k,
        label: EDITION_LABEL[k],
        to: kindHref(issues, k),
        resetScroll: phone,
        prefetchOnPress: true,
      }))}
    />
  );
}

/** Wide desktop archive column: every published issue of this kind, grouped, the current one highlighted. */
export function JournalArchive({ kind, issues, current }: { kind: JournalKind; issues: JournalIndexEntry[]; current: string | null }) {
  const groups = journalArchiveGroups(kind, issues);
  const openId = groups.find((g) => g.entries.some((e) => e.slug === current))?.id ?? groups[0]?.id;
  return (
    <aside className="sticky top-0 hidden h-dvh w-[280px] shrink-0 flex-col border-r border-line bg-[color-mix(in_srgb,var(--sidebar)_50%,var(--surface))] pl-5 pr-3 side:flex dark:bg-[color-mix(in_srgb,var(--sidebar)_50%,var(--bg))]">
      <div className="pb-4 pt-8">
        <JournalKindSwitch kind={kind} issues={issues} />
      </div>
      <div className="border-b border-line-strong pb-2 pl-1 text-ui-caption-md font-semibold tracking-[0.3em] text-ink">往期</div>
      <nav aria-label={`${EDITION_LABEL[kind]}历史`} className="scrollbar-thin -mr-3 flex-1 overflow-y-auto pb-6 pr-3">
        {groups.length === 0 ? (
          <p className="px-1 pt-4 text-ui-label text-ink-4">还没有已发布的{EDITION_LABEL[kind]}。</p>
        ) : groups.map((g) => (
          <ArchiveGroup key={g.id} g={g} kind={kind} issues={issues} current={current} initiallyOpen={g.id === openId} />
        ))}
      </nav>
    </aside>
  );
}

function ArchiveGroup({ g, kind, issues, current, initiallyOpen }: {
  g: JournalArchiveGroup; kind: JournalKind; issues: JournalIndexEntry[]; current: string | null; initiallyOpen: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  useEffect(() => setOpen(initiallyOpen), [initiallyOpen]);
  return (
    <details open={open} onToggle={(event) => setOpen(event.currentTarget.open)} className="disclosure group/month border-b border-line">
      <summary className="flex h-11 items-center gap-1.5 pl-1 pr-1.5 text-ui-label text-ink transition-colors hover:text-accent">
        <IconChevronRight size={14} className="text-ink-4 transition-transform duration-200 group-open/month:rotate-90" />
        <span className="flex-1 font-semibold">{g.label}</span>
        <span className="num text-ui-caption-md text-ink-4">{g.entries.length}</span>
      </summary>
      <ul className="space-y-0.5 pb-3">
        {g.entries.map((e) => {
          const on = e.slug === current;
          const mark = journalArchiveMark(kind, e, issues);
          return (
            <li key={e.slug}>
              <IntentLink
                to={issuePath(e.slug)}
                aria-current={on ? "page" : undefined}
                title={listTitle(e)}
                className={`group flex gap-3 rounded-tile py-2.5 pl-2.5 pr-2 transition-colors ${on ? "bg-accent-soft" : "hover:bg-bg-sunk"}`}
              >
                <span className="flex w-8 shrink-0 flex-col items-center">
                  <span className={`num text-ui-heading-md font-black leading-none tracking-[-0.03em] ${on ? "text-accent" : "text-ink"}`}>{mark.big}</span>
                  {mark.small && <span className="mt-1 whitespace-nowrap text-ui-micro-7 leading-none text-ink-4">{mark.small}</span>}
                </span>
                <span className={`line-clamp-2 min-w-0 text-ui-caption-lg leading-[18px] transition-colors ${on ? "font-semibold text-ink" : "text-ink-2 group-hover:text-ink"}`}>{listTitle(e)}</span>
              </IntentLink>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

/** Phones under the bar, narrow desktops above the paper: the three latest issues and a way further back. */
export function JournalPhoneNav({ kind, issues, current, today }: { kind: JournalKind; issues: JournalIndexEntry[]; current: string | null; today: string }) {
  const index = issuesOfKind(issues, kind);
  const recent = index.slice(0, 3);
  const chip = "inline-flex h-11 shrink-0 items-center rounded-full border px-4 text-ui-label transition-colors";
  if (recent.length === 0) return null;
  return (
    <nav aria-label={`最近的${EDITION_LABEL[kind]}`} className="scrollbar-none bleed flex gap-2 overflow-x-auto pb-1 pt-1.5 lg:mx-0 lg:w-full lg:max-w-[1160px] lg:px-0 lg:pb-4 lg:pt-3 side:hidden">
      {recent.map((e) => {
        const on = e.slug === current;
        return (
          <IntentLink key={e.slug} to={issuePath(e.slug)} aria-current={on ? "page" : undefined} className={`${chip} ${on ? "border-ink bg-ink font-semibold text-bg" : "border-line-strong bg-surface text-ink-2 active:bg-bg-sunk"}`}>
            {journalChipLabel(kind, e, issues, today)}
          </IntentLink>
        );
      })}
      {index.length > 3 && (
        <IntentLink to="#archive" className={`${chip} border-line-strong bg-surface text-ink-2 active:bg-bg-sunk`}>
          更早
        </IntentLink>
      )}
    </nav>
  );
}
