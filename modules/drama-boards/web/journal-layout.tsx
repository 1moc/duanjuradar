import type { ReactNode } from "react";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import type { JournalKind, JournalIndexEntry } from "./journal-format.ts";
import { JournalArchive, JournalKindSwitch, JournalPhoneNav } from "./journal-nav.tsx";

/**
 * Journal pages sit beside their own archive column (desktop from `side`), flush against the site sidebar.
 * Phones get a bar with the kind switch and optional actions (分享海报); recent issues sit under it;
 * narrower desktops get the same above the paper. The paper is centred beside the archive, up to 1160px.
 */
export function JournalLayout({ kind, issues, current, today, actions, children }: {
  kind: JournalKind;
  issues: JournalIndexEntry[];
  current: string | null;
  today: string;
  actions?: ReactNode;
  children: ReactNode;
}) {
  if (kind === "day") {
    return (
      <div className="mx-auto w-full max-w-[1160px] min-w-0 pb-8">
        <PhoneBar center={<JournalKindSwitch kind={kind} issues={issues} phone />} actions={actions} />
        <div className="side:hidden"><JournalPhoneNav kind={kind} issues={issues} current={current} today={today} /></div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-card border border-line bg-surface p-2 lg:mt-0">
          <nav aria-label="切换日报栏目" className="flex flex-wrap gap-1 text-ui-caption-lg font-semibold">
            <span className="rounded-tile bg-accent-soft px-2.5 py-2 text-accent">红果榜单日报</span>
            <IntentLink to="/daily" className="rounded-tile px-2.5 py-2 text-ink-3 hover:bg-bg-sunk hover:text-ink">行业资讯日报</IntentLink>
          </nav>
          <div className="hidden lg:block"><JournalKindSwitch kind={kind} issues={issues} phone layoutId="journal-daily-compact" /></div>
        </div>
        {children}
      </div>
    );
  }
  return (
    <div className="report-shell lg:-mx-5 lg:-mb-[72px] lg:-mt-6 lg:flex lg:min-h-dvh wide:-mx-7">
      <JournalArchive kind={kind} issues={issues} current={current} />
      <div className="min-w-0 flex-1 pb-6 lg:flex lg:flex-col lg:items-center lg:px-10 lg:pb-16 lg:pt-9">
        <PhoneBar
          center={<JournalKindSwitch kind={kind} issues={issues} phone />}
          actions={actions}
        />
        <div className="hidden w-full max-w-[1160px] items-center justify-between gap-4 lg:flex side:hidden">
          <JournalKindSwitch kind={kind} issues={issues} phone layoutId="journal-kind-narrow" />
        </div>
        <JournalPhoneNav kind={kind} issues={issues} current={current} today={today} />
        <div className="w-full lg:max-w-[1160px]">{children}</div>
      </div>
    </div>
  );
}
