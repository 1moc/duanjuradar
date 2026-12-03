import { SITE } from "@aihot/site";
import type { Route } from "./+types/stats";
import { adminGet } from "../../lib/admin.server";
import { bj } from "../../features/admin/format";
import { AdminPage, Card, DataTable } from "../../features/admin/ui";

type VisitorWindow = {
  visitors: number | null;
  ips: number | null;
  daysCovered: number;
  expectedDays: number;
  complete: boolean;
  since: string | null;
};

type Stats = {
  metric: "pv";
  timezone: string;
  collectionStartedAt: string | null;
  visitorMetricsStartedAt: string | null;
  today: { day: string; views: number; visitors: number | null; ips: number | null };
  days: Array<{ day: string; views: number }>;
  last7: number;
  last30: number;
  last7Visitors: VisitorWindow;
  last30Visitors: VisitorWindow;
  pages: Array<{ path: string; today: number; last7: number; last30: number }>;
};

export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<Stats>(request, "/api/admin/page-views");
}

export const meta: Route.MetaFunction = () => [
  { title: `访问统计 · ${SITE.name} 后台` },
  { name: "robots", content: "noindex, nofollow" },
];

export default function AdminStats({ loaderData }: Route.ComponentProps) {
  const data = loaderData;
  return (
    <AdminPage
      title="访问统计"
      subtitle="本站自建的第一方统计：PV 是页面浏览次数，UV 是匿名浏览器访客（不是登录人数），独立 IP 是去重后的网络地址标识。三者都排除可识别的搜索引擎蜘蛛和机器人。近 7 日、近 30 日的 UV / IP 是整个窗口内的独立数，不是把每日数加总。"
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <PeriodCard
          label="今日"
          hint={data.today.day}
          views={data.today.views}
          visitors={data.today.visitors}
          ips={data.today.ips}
          coverage={data.visitorMetricsStartedAt ? { daysCovered: 1, expectedDays: 1, complete: true, since: data.visitorMetricsStartedAt } : null}
        />
        <PeriodCard label="近 7 日" views={data.last7} window={data.last7Visitors} timezone={data.timezone} />
        <PeriodCard label="近 30 日" views={data.last30} window={data.last30Visitors} timezone={data.timezone} />
      </div>
      <p className="mt-3 text-ui-caption text-ink-4">
        PV 采集起点：{data.collectionStartedAt ? `${bj(data.collectionStartedAt, true)}（${data.timezone}）` : "尚未写入，将在首次成功记录时确定"}
        。UV / 独立 IP 采集起点：{data.visitorMetricsStartedAt ? `${bj(data.visitorMetricsStartedAt, true)}（${data.timezone}）` : "尚未启用，启用前的天数不是 0，而是未采集"}
        。时区按 {data.timezone} 计日。不统计后台、接口、静态文件、健康检查和常见机器人，并做短时去重与限流。
        匿名访客标识存在第一方 Cookie（dj_pv，约 31 天），只把其单向哈希写入统计；独立 IP 只保存不可逆 HMAC 标识，后台和公开页面都不展示原始 IP。不能保证识别所有伪装成普通浏览器的机器人。既有 PV 历史保留；UV / IP 不能从旧 PV 反推。
      </p>
      <Card className="mt-6" pad={false}>
        <div className="px-4 py-3 text-ui-label font-medium text-ink">近 30 日趋势（PV）</div>
        <DataTable
          rows={data.days}
          rowKey={(r) => r.day}
          empty="采集开始后才会出现日期。此前的天数不会被补造。"
          columns={[
            { key: "d", label: "日期", render: (r) => <span className="num">{r.day}</span> },
            { key: "v", label: "PV", render: (r) => <span className="num">{r.views}</span> },
          ]}
        />
      </Card>
      <Card className="mt-6" pad={false}>
        <div className="px-4 py-3 text-ui-label font-medium text-ink">页面排行（近 30 日 PV）</div>
        <DataTable
          rows={data.pages}
          rowKey={(r) => r.path}
          empty="还没有已记录的页面。"
          columns={[
            { key: "p", label: "页面", render: (r) => <span className="font-mono text-ui-caption-lg">{r.path}</span> },
            { key: "t", label: "今日", render: (r) => <span className="num">{r.today}</span> },
            { key: "w", label: "7 日", render: (r) => <span className="num">{r.last7}</span> },
            { key: "m", label: "30 日", render: (r) => <span className="num">{r.last30}</span> },
          ]}
        />
      </Card>
    </AdminPage>
  );
}

function metricText(value: number | null | undefined, uncollected: boolean): string {
  if (uncollected || value == null) return "未采集";
  return String(value);
}

function PeriodCard({
  label, hint, views, visitors, ips, window, coverage, timezone,
}: {
  label: string;
  hint?: string;
  views: number;
  visitors?: number | null;
  ips?: number | null;
  window?: VisitorWindow;
  coverage?: { daysCovered: number; expectedDays: number; complete: boolean; since: string } | null;
  timezone?: string;
}) {
  const uv = window ? window.visitors : visitors;
  const ip = window ? window.ips : ips;
  const uncollected = window ? !window.since : coverage == null && uv == null;
  const complete = window ? window.complete : coverage?.complete ?? true;
  const since = window?.since ?? coverage?.since ?? null;
  const covered = window ? `${window.daysCovered}/${window.expectedDays} 天` : coverage ? `${coverage.daysCovered}/${coverage.expectedDays} 天` : null;
  return (
    <Card>
      <div className="text-ui-caption text-ink-4">{label}</div>
      <dl className="mt-2 grid gap-1.5 text-ui-body text-ink">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-ui-caption text-ink-3">PV</dt>
          <dd className="num font-semibold text-ui-heading">{views}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-ui-caption text-ink-3">UV</dt>
          <dd className="num font-semibold text-ui-heading">{metricText(uv, uncollected)}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3">
          <dt className="text-ui-caption text-ink-3">独立 IP</dt>
          <dd className="num font-semibold text-ui-heading">{metricText(ip, uncollected)}</dd>
        </div>
      </dl>
      {hint ? <div className="mt-2 text-ui-caption text-ink-4">{hint}</div> : null}
      {since && !complete ? (
        <div className="mt-2 text-ui-caption text-ink-4">
          UV / IP 自 {bj(since, true)}{timezone ? `（${timezone}）` : ""} 起，目前覆盖 {covered}，不是完整窗口，也不是把每日数加总。
        </div>
      ) : null}
    </Card>
  );
}
