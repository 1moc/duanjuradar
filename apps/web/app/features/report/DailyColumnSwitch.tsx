import { IntentLink } from "../../components/ui/IntentLink";

/** Same column switch as the 红果榜单日报 pages: 红果榜单日报, then 行业资讯日报. */
export function DailyColumnSwitch({ active }: { active: "boards" | "news" }) {
  const on = "rounded-tile bg-accent-soft px-2.5 py-2 text-accent";
  const off = "rounded-tile px-2.5 py-2 text-ink-3 hover:bg-bg-sunk hover:text-ink";
  return (
    <nav aria-label="切换日报栏目" className="flex flex-wrap gap-1 text-ui-caption-lg font-semibold">
      {active === "boards" ? <span className={on}>红果榜单日报</span> : <IntentLink to="/boards/journal" className={off}>红果榜单日报</IntentLink>}
      {active === "news" ? <span className={on}>行业资讯日报</span> : <IntentLink to="/daily" className={off}>行业资讯日报</IntentLink>}
    </nav>
  );
}
