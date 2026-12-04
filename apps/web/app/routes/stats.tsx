import { useLoaderData } from "react-router";
import { beijingDate } from "@aihot/contracts/time";
import { SITE } from "@aihot/site";
import { apiGet, cachedPage, pageHeaders } from "../lib/api.server";
import { pageReuse } from "../lib/page-reuse";
import { pageMeta } from "../lib/seo";
import { PhoneBar } from "../components/shell/PhoneBar";
import { IntentLink } from "../components/ui/IntentLink";
import { formatVisitorCount } from "../lib/visitor-label";
import type { Screen } from "../components/shell/screens";

export const handle: Screen = { name: "访客" };
export { pageHeaders as headers };
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

type Visitors = {
  timezone: string;
  visitors: number | null;
  days: Array<{ day: string; visitors: number }>;
  visitorMetricsStartedAt: string | null;
};

export async function loader({ request }: { request: Request }) {
  const url = new URL(request.url);
  const today = beijingDate(Date.now());
  const requested = url.searchParams.get("month") || today.slice(0, 7);
  const month = /^\d{4}-\d{2}$/.test(requested) ? requested : today.slice(0, 7);
  const data = await apiGet<Visitors>("/api/site/visitors", { signal: request.signal }).catch(() => ({
    timezone: "Asia/Shanghai", visitors: null, days: [], visitorMetricsStartedAt: null,
  }));
  return cachedPage(60, { ...data, month, today });
}

export function meta() {
  return pageMeta({
    title: "访客",
    description: "按日查看本站第一方独立访客。没有读到的日期不填写。",
    path: "/stats",
    noindex: true,
  });
}

function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split("-").map(Number);
  const date = new Date(Date.UTC(y!, m! - 1 + by, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default function VisitorStatsPage() {
  const data = useLoaderData<typeof loader>();
  const counts = new Map(data.days.map((row) => [row.day, row.visitors]));
  const [year, month] = data.month.split("-").map(Number);
  const first = new Date(Date.UTC(year!, month! - 1, 1));
  const startWeekday = (first.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year!, month!, 0)).getUTCDate();
  const cells: Array<{ day: string | null; visitors: number | null }> = [];
  for (let i = 0; i < startWeekday; i++) cells.push({ day: null, visitors: null });
  for (let d = 1; d <= daysInMonth; d++) {
    const day = `${data.month}-${String(d).padStart(2, "0")}`;
    cells.push({ day, visitors: counts.has(day) ? counts.get(day)! : null });
  }
  const total = data.visitors != null ? formatVisitorCount(data.visitors) : "";
  return (
    <div className="pb-10">
      <PhoneBar title="访客" />
      <header className="pb-4 pt-3 lg:pt-1">
        <h1 data-page-title="" className="text-ui-heading-lg font-semibold leading-[1.3] text-ink">访客</h1>
        <p className="mt-1.5 text-ui-label leading-relaxed text-ink-3">
          按日的第一方独立访客。悬停某一天可看当日 UV。没有读到的日期留空。
          {total ? <> 仍保留记录里的去重合计是 <span className="num">{total}</span>。</> : null}
        </p>
      </header>
      <div className="mb-3 flex items-center justify-between gap-3">
        <IntentLink to={`/stats?month=${shiftMonth(data.month, -1)}`} className="text-ui-label font-medium text-accent">上个月</IntentLink>
        <h2 className="num text-ui-body font-bold text-ink">{data.month}</h2>
        <IntentLink to={`/stats?month=${shiftMonth(data.month, 1)}`} className="text-ui-label font-medium text-accent">下个月</IntentLink>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-ui-caption text-ink-4">
        {["一", "二", "三", "四", "五", "六", "日"].map((label) => <div key={label} className="py-1">{label}</div>)}
      </div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {cells.map((cell, index) => cell.day ? (
          <div
            key={cell.day}
            title={cell.visitors != null ? `${cell.day} 独立访客 ${formatVisitorCount(cell.visitors)}` : `${cell.day} 无 UV 记录`}
            className={`flex min-h-14 flex-col items-center justify-center rounded-tile border px-1 py-1.5 ${cell.day === data.today ? "border-accent" : "border-line"} ${cell.visitors != null ? "bg-surface" : "bg-transparent"}`}
          >
            <span className="num text-ui-caption text-ink-3">{Number(cell.day.slice(-2))}</span>
            {cell.visitors != null ? <span className="num mt-1 text-ui-caption-lg font-semibold text-ink">{formatVisitorCount(cell.visitors)}</span> : null}
          </div>
        ) : <div key={`pad-${index}`} />)}
      </div>
      <p className="mt-6 text-ui-caption leading-relaxed text-ink-4">
        数据获取方式：{SITE.name}的第一方访问统计，不接入 Google Analytics 等第三方统计。读者打开公开页面时，浏览器向本站报送该页路径。UV 是匿名浏览器访客，不是登录人数，也不使用设备指纹：通过第一方 Cookie「dj_pv」（约 31 天、HttpOnly、SameSite=Lax）的单向哈希去重，不把 Cookie 原值写入统计表。服务端会忽略后台、接口、静态文件、健康检查，以及可识别的搜索引擎蜘蛛、机器人和预取请求；同一路径在短时间内的重复打开会合并进 PV。UV 哈希约保留 31 天。采集启用前的日期不会补造，也不会用 0 填写。近 7 日、近 30 日在后台是窗口内去重，不是把每日数字相加。本页只展示仍能读到的分日记录。
      </p>
    </div>
  );
}
