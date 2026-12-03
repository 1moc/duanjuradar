import { useLoaderData } from "react-router";
import type { Route } from "./+types/report-latest";
import { REPORT_NAMES, reportDateLabel, type ReportLatestPage } from "@aihot/contracts/site";
import { REPORTS, reportSeoKeywords, SITE, subjectAfter, withSubject } from "@aihot/site";
import { cachedPage, loadOr404, pagePathname } from "../lib/api.server";
import { pageReuse } from "../lib/page-reuse";
import { breadcrumbLd, itemListLd, pageMeta } from "../lib/seo";
import { beijingDate } from "@aihot/contracts/time";
import { EmptyState } from "../components/ui/Page";
import { IntentLink } from "../components/ui/IntentLink";
import { ReportLayout } from "../features/report/ReportLayout";
import { KIND_PATH, feedLink, kindFromPath } from "../features/report/format";
import type { Screen } from "../components/shell/screens";

export const handle: Screen = { tab: "daily", name: "资讯日报" };
export { pageHeaders as headers } from "../lib/api.server";
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

export async function loader({ request }: Route.LoaderArgs) {
  const kind = kindFromPath(pagePathname(request));
  const { index, report } = await loadOr404<ReportLatestPage>(`/api/site/reports/${kind}/latest-page`, { signal: request.signal });
  return cachedPage(600, { kind, report, index, today: beijingDate(Date.now()) });
}

export function meta({ loaderData }: Route.MetaArgs) {
  const kind = loaderData?.kind ?? "daily";
  const report = loaderData?.report;
  const index = loaderData?.index ?? [];
  const path = KIND_PATH[kind];
  const empty = !report;
  const column = withSubject(REPORT_NAMES[kind]);
  const title = empty ? column : `${column}目录`;
  const latestLabel = report ? reportDateLabel(kind, report.key) : null;
  const description = empty
    ? `${REPORTS.descriptions[kind]}。`
    : `${SITE.name}已发布的${REPORT_NAMES[kind]}目录，最新一期为 ${latestLabel}。按期阅读，各期有自己的固定地址。`;
  return [...pageMeta({
    title,
    description,
    path,
    keywords: reportSeoKeywords(kind),
    image: `/og/pages/${kind}.png`,
    noindex: empty,
    jsonLd: [
      ...(!empty ? [itemListLd(path, `${column}目录`, index.map((e) => ({
        name: e.title ?? `${column} ${e.key}`,
        path: `${path}/${e.key}`,
      })))] : []),
      breadcrumbLd([{ name: SITE.name, path: "/" }, { name: column, path }]),
    ],
  }), feedLink(kind)];
}

export default function ReportLatestPage() {
  const { kind, report, index, today } = useLoaderData<typeof loader>();
  const column = withSubject(REPORT_NAMES[kind]);
  const path = KIND_PATH[kind];
  return (
    <ReportLayout kind={kind} index={index} current={null} today={today}>
      {report ? (
        <div className="pt-5 lg:pt-0">
          <h1 id="report-start" data-page-title="" className="text-ui-heading-lg font-semibold leading-[1.3] text-ink">
            {column}目录
          </h1>
          <p className="mt-2 text-ui-label leading-relaxed text-ink-3">
            按期阅读，各期保留自己的地址。最新一期是
            {" "}
            <IntentLink to={`${path}/${report.key}`} className="text-ink hover:text-accent">{reportDateLabel(kind, report.key)}</IntentLink>
            。
            {kind === "daily" ? <>{" "}也可查看<IntentLink to="/daily/archive" className="text-ink hover:text-accent">日报合订本</IntentLink>。</> : null}
          </p>
          <ol className="mt-6 divide-y divide-line-soft border-t border-line-soft">
            {index.map((e) => (
              <li key={e.key}>
                <IntentLink to={`${path}/${e.key}`} className="group flex items-baseline gap-3 py-3">
                  <span className="num shrink-0 text-ui-caption text-ink-4">{e.issueNumber}</span>
                  <span className="min-w-0 text-ui-body font-bold leading-[1.55] text-ink transition-colors group-hover:text-accent">{e.title ?? `${column} ${e.key}`}</span>
                </IntentLink>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <EmptyState title={subjectAfter("还没有发布", REPORT_NAMES[kind])}>第一期发布后会出现在这里。</EmptyState>
      )}
    </ReportLayout>
  );
}
