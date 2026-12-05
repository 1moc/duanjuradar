import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { IntentLink } from "../ui/IntentLink";
import { useContainedScroll } from "../ui/Page";
import { SITE } from "@aihot/site";
import { RingMark, Wordmark } from "@aihot/site/brand/Logo.tsx";
import { useChangelogSeen } from "../../lib/local-state";
import { IconChevronDown } from "../icons";
import { activeSidebarItem, rail, railIsActive, sidebar, type NavItem } from "./nav";
import { accumulationDays, formatVisitorCount } from "../../lib/visitor-label";
import { useScreen } from "./screens";
import { ThemeSwitch } from "./ThemeSwitch";
import { Filings } from "./Filings";
import { LegalFooter } from "./LegalFooter";
import { IconGithub } from "../icons";
import { webModules } from "../../site-modules";

/** True while the changelog has an entry newer than the one this reader last opened. */
export function useChangelogDot(latestVersion: string | null): boolean {
  const seen = useChangelogSeen();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || !latestVersion) return false;
  return !seen || seen < latestVersion;
}

function SideLink({ item, dot, active, nested = false }: { item: NavItem; dot: boolean; active: boolean; nested?: boolean }) {
  const Icon = item.icon;
  return (
    <IntentLink
      to={item.to}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-2.5 rounded-control text-ui-body-sm transition-colors duration-150 ${
        nested ? "h-9 px-2.5 pl-8 touch:h-11" : "h-10 px-2.5 touch:h-11"
      } ${active ? "bg-accent/10 font-semibold text-ink dark:bg-accent-soft" : "font-medium text-ink-3 hover:bg-bg-sunk hover:text-ink"}`}
    >
      {nested ? null : (
        <span className={`flex w-[22px] shrink-0 justify-center ${active ? "text-accent" : ""}`}>
          <Icon size={17} />
        </span>
      )}
      <span className="min-w-0 truncate">{item.label}</span>
      {dot && item.changelog && <span className="ml-auto size-1.5 shrink-0 rounded-full bg-hot" aria-label="有新的更新" />}
    </IntentLink>
  );
}

function SideGroup({ item, pathname }: { item: NavItem; pathname: string }) {
  const children = item.children ?? [];
  const lit = activeSidebarItem(children, pathname);
  const [open, setOpen] = useState(true);
  const Icon = item.icon;
  const label = item.sidebarLabel ?? item.label;
  return (
    <div>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={`nav-group${item.to.replace(/\//g, "-")}`}
        onClick={() => setOpen((value) => !value)}
        className="flex h-10 w-full items-center gap-2.5 rounded-control px-2.5 text-left text-ui-body-sm font-medium text-ink-3 transition-colors duration-150 hover:bg-bg-sunk hover:text-ink touch:h-11"
      >
        <span className="flex w-[22px] shrink-0 justify-center">
          <Icon size={17} />
        </span>
        <span className="min-w-0 flex-1 truncate">{label}</span>
        <IconChevronDown size={14} className={`shrink-0 text-ink-4 transition-transform duration-200 ${open ? "" : "-rotate-90"}`} />
      </button>
      {open ? (
        <div id={`nav-group${item.to.replace(/\//g, "-")}`} className="mt-0.5 flex flex-col gap-0.5">
          {children.map((child) => (
            <SideLink key={child.to} item={child} dot={false} active={child.to === lit?.to} nested />
          ))}
        </div>
      ) : null}
    </div>
  );
}

/**
 * Narrow desktops (lg up to wide: an unfolded foldable, a tablet upright, a phone on its side) leave the
 * page too little room beside the full sidebar, so the phone's tabs stand down the left side instead and
 * the rest of the sidebar sits under 我的, as on phones.
 */
function Rail({ dot }: { dot: boolean }) {
  const { pathname } = useLocation();
  const { tab, home } = useScreen();
  const [railRef, railOverscroll] = useContainedScroll<HTMLElement>();
  return (
    <aside ref={railRef} className={`scrollbar-thin sticky top-0 hidden h-dvh w-16 shrink-0 flex-col items-center border-r border-line bg-sidebar px-1.5 pb-[max(14px,env(safe-area-inset-bottom))] pt-5 lg:flex wide:hidden short:overflow-y-auto short:pt-3 ${railOverscroll}`}>
      <Link to="/" className="mb-3 flex size-11 shrink-0 items-center justify-center text-accent short:mb-1" aria-label={`${SITE.name} 首页`}>
        <RingMark className="size-7" />
      </Link>
      <nav className="flex w-full flex-col gap-1" aria-label="主导航">
        {rail().map((t) => {
          const on = railIsActive(t, pathname, tab ?? home);
          const Icon = t.icon;
          return (
            <IntentLink
              key={t.key}
              to={t.to}
              aria-current={on ? "page" : undefined}
              className={`relative flex h-14 shrink-0 flex-col items-center justify-center gap-[3px] rounded-control text-ui-caption-sm transition-colors duration-150 short:h-12 ${
                on ? "bg-accent/10 font-semibold text-ink dark:bg-accent-soft" : "font-medium text-ink-3 hover:bg-bg-sunk hover:text-ink"
              }`}
            >
              <span className={on ? "text-accent" : ""}>
                <Icon size={20} />
              </span>
              <span className="max-w-full truncate">{t.label}</span>
              {dot && t.changelog && <span className="absolute right-2 top-2 size-1.5 rounded-full bg-hot" aria-label="有新的更新" />}
            </IntentLink>
          );
        })}
      </nav>
    </aside>
  );
}

export function Sidebar({ changelogVersion, visitors, today }: { changelogVersion: string | null; visitors: number | null; today: string }) {
  const dot = useChangelogDot(changelogVersion);
  const { pathname } = useLocation();
  const [columnRef, columnOverscroll] = useContainedScroll<HTMLElement>();
  const [navRef, navOverscroll] = useContainedScroll<HTMLElement>();
  const Account = webModules().find((m) => m.account)?.account;
  // The links scroll between the wordmark and the footer; in a short window the footer would leave them
  // only a few rows, so the whole column scrolls instead.
  return (
    <>
      <Rail dot={dot} />
      <aside ref={columnRef} className={`scrollbar-thin sticky top-0 hidden h-dvh w-[206px] shrink-0 flex-col border-r border-line bg-sidebar px-3 pb-[max(14px,env(safe-area-inset-bottom))] pt-6 wide:flex short:overflow-y-auto ${columnOverscroll}`}>
        <Link to="/" className="mb-4 flex min-h-[57px] shrink-0 flex-col items-start justify-center gap-1 px-2 text-ink" aria-label={`${SITE.name} 首页`}>
          <Wordmark size={26} />
          <span className="pl-1 text-ui-caption text-ink-4">短剧行业工作台</span>
        </Link>
        <nav ref={navRef} className={`scrollbar-thin -mx-1 flex-1 overflow-y-auto px-1 short:flex-none short:overflow-visible ${navOverscroll}`} aria-label="主导航">
          {sidebar().map((section) => {
            // Only the most specific entry of a section is lit, so a detail page does not light the list above it too.
            const lit = activeSidebarItem(section.items, pathname);
            return (
              <div key={section.title}>
                <div className="px-2.5 pb-1 pt-3.5 text-ui-caption-sm text-ink-4">{section.title}</div>
                <div className="flex flex-col gap-1">
                  {section.items.map((item) => item.children?.length ? (
                    <SideGroup key={item.to} item={item} pathname={pathname} />
                  ) : (
                    <SideLink key={item.to} item={item} dot={dot} active={item.to === lit?.to} />
                  ))}
                </div>
              </div>
            );
          })}
        </nav>
        <div className="mt-2 space-y-2.5 px-1 pt-1">
          {Account && <Account place="sidebar" />}
          {/* GitHub shrinks to its mark beside the theme switch, so the foot is two rows rather than three stacked pills. */}
          <div className="mx-1 flex items-center gap-2">
            {SITE.github && (
              <a
                href={SITE.github}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="GitHub 开源"
                title="GitHub 开源"
                className="flex size-[34px] shrink-0 items-center justify-center rounded-full border border-line text-ink-3 transition-colors hover:bg-bg-sunk hover:text-ink touch:size-11"
              >
                <IconGithub size={15} />
              </a>
            )}
            <ThemeSwitch className="min-w-0 flex-1 touch:h-11" />
          </div>
          <div className="flex items-baseline justify-between gap-3 px-1 text-ui-caption-sm text-ink-4">
            <IntentLink to="/boards/journal/archive" className="min-w-0 hover:text-ink-2">
              数据积累 <span className="num text-ink-3">{accumulationDays(today)}</span> 天
            </IntentLink>
            <IntentLink to="/stats" className="shrink-0 hover:text-ink-2">
              访客{visitors != null && formatVisitorCount(visitors) ? <> <span className="num text-ink-3">{formatVisitorCount(visitors)}</span></> : null}
            </IntentLink>
          </div>
          {/* Centred under the buttons; the full width keeps the longer public-security number on one line. */}
          <div className="-mx-1 flex flex-col items-center gap-1.5">
            <LegalFooter compact className="w-full text-ui-micro-6 leading-[1.5] text-ink-4" />
            {SITE.poweredBy && (
              <a href={SITE.poweredBy.url} target="_blank" rel="noopener" className="whitespace-nowrap text-ui-micro-6 leading-[1.3] text-ink-4 hover:text-ink-3">
                由 {SITE.poweredBy.name} 驱动
              </a>
            )}
            <Filings className="whitespace-nowrap text-ui-micro-6 leading-[1.3] text-ink-4 hover:text-ink-3" badgeSize={10} />
          </div>
        </div>
      </aside>
    </>
  );
}
