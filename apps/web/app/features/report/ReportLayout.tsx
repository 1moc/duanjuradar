import { useState, type ReactNode } from "react";
import type { ReportNavigationEntry, ReportKind } from "@aihot/contracts/site";
import { BarButton, PhoneBar, type BackTarget } from "../../components/shell/PhoneBar";
import { OutlineSheet, type OutlineEntry } from "../../components/ui/OutlineSheet";
import { IconList } from "../../components/icons";
import { IntentLink } from "../../components/ui/IntentLink";
import { KindSwitch, ReportArchive, ReportPhoneNav } from "./ReportNav";
import { DailyColumnSwitch } from "./DailyColumnSwitch";

/**
 * Report pages sit beside their own archive column (desktop from `side`), flush against the site sidebar.
 * Phones get a bar with the kind switch and the issue's outline (本期目录), the recent issues under it;
 * narrower desktops get the same above the paper; a page below the reports (the archive) gets a bar
 * leading back instead. The paper is centred beside the archive, on a faintly toned paper in the light
 * theme, up to 1160px.
 */
export function ReportLayout({ kind, index, current, today, outline = [], back, title, children }: {
  kind: ReportKind;
  index: ReportNavigationEntry[];
  current: string | null;
  today: string;
  /** The issue's pages (reportOutline). */
  outline?: OutlineEntry[];
  /** Below the reports: where the phone bar leads back, and the page's name. */
  back?: BackTarget;
  title?: string;
  children: ReactNode;
}) {
  const [outlineOpen, setOutlineOpen] = useState(false);
  if (kind === "daily" && !back) {
    const recent = current ? [index.find((entry) => entry.key === current), ...index.filter((entry) => entry.key !== current)] : index;
    return (
      <div className="pb-10">
        <PhoneBar center={<KindSwitch kind={kind} phone />} actions={outline.length > 0 && (
          <BarButton label="本期目录" onClick={() => setOutlineOpen(true)}><IconList size={21} /></BarButton>
        )} />
        <div className="side:hidden"><ReportPhoneNav kind={kind} index={index} current={current} today={today} /></div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-card border border-line bg-surface p-2 lg:mt-0">
          <DailyColumnSwitch active="news" />
          <div className="hidden lg:block"><KindSwitch kind={kind} phone layoutId="report-daily-compact" /></div>
        </div>
        {outline.length > 0 && <OutlineSheet title="本期目录" open={outlineOpen} onClose={() => setOutlineOpen(false)} outline={outline} />}
        <div className="mx-auto grid w-full max-w-[1160px] min-w-0 gap-4 pt-4 lg:grid-cols-[minmax(0,1fr)_240px] lg:pt-0 xl:grid-cols-[minmax(0,1fr)_270px]">
          <div className="min-w-0">{children}</div>
          <aside aria-label="往期行业资讯日报" className="h-fit overflow-hidden rounded-card border border-line bg-surface">
            <div className="border-b border-line px-4 py-3.5">
              <h2 className="text-ui-body font-bold text-ink">往期日报</h2>
              <p className="mt-1 text-ui-caption text-ink-3">按期阅读，各期保留自己的地址。</p>
            </div>
            <ul className="divide-y divide-line-soft">
              {recent.filter((it): it is ReportNavigationEntry => !!it).slice(0, 5).map((entry) => (
                <li key={entry.key}>
                  <IntentLink to={`/daily/${entry.key}`} aria-current={entry.key === current ? "page" : undefined}
                    className={`block px-4 py-3 text-ui-label hover:bg-bg-sunk ${entry.key === current ? "bg-accent-soft" : ""}`}>
                    <time dateTime={entry.key} className="num text-ui-caption font-semibold text-accent">{entry.key}</time>
                    {entry.key === current && <span className="ml-2 text-ui-caption text-ink-3">当前</span>}
                    <span className="mt-1 block text-ink">{entry.title ?? `第 ${entry.issueNumber} 期`}</span>
                  </IntentLink>
                </li>
              ))}
            </ul>
            <IntentLink to="/daily/archive" className="block border-t border-line px-4 py-3 text-ui-label font-semibold text-accent hover:underline">完整归档 →</IntentLink>
          </aside>
        </div>
      </div>
    );
  }
  return (
    <div className="report-shell lg:-mx-5 lg:-mb-[72px] lg:-mt-6 lg:flex lg:min-h-dvh wide:-mx-7">
      <ReportArchive kind={kind} index={index} current={current} />
      <div className="min-w-0 flex-1 pb-6 lg:flex lg:flex-col lg:items-center lg:px-10 lg:pb-16 lg:pt-9">
        {back ? (
          <PhoneBar back={back} title={title} />
        ) : (
          <>
            <PhoneBar
              center={<KindSwitch kind={kind} phone />}
              actions={
                outline.length > 0 && (
                  <BarButton label="本期目录" onClick={() => setOutlineOpen(true)}>
                    <IconList size={21} />
                  </BarButton>
                )
              }
            />
            <div className="hidden w-full max-w-[1160px] items-center justify-between gap-4 lg:flex side:hidden">
              <KindSwitch kind={kind} phone layoutId="report-kind-narrow" />
              {outline.length > 0 && (
                <button type="button" onClick={() => setOutlineOpen(true)} className="inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-ui-label font-medium text-ink-3 transition-colors hover:bg-bg-sunk hover:text-ink">
                  <IconList size={16} /> 本期目录
                </button>
              )}
            </div>
            <ReportPhoneNav kind={kind} index={index} current={current} today={today} />
            {outline.length > 0 && <OutlineSheet title="本期目录" open={outlineOpen} onClose={() => setOutlineOpen(false)} outline={outline} />}
          </>
        )}
        <div className="w-full lg:max-w-[1160px]">{children}</div>
      </div>
    </div>
  );
}
