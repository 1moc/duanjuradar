import { useLoaderData } from "react-router";
import { SEO_KEYWORDS, SITE } from "@aihot/site";
import { beijingDate } from "@aihot/contracts/time";
import { apiGet, cachedPage, pageHeaders } from "@aihot/web/lib/api.server";
import { pageReuse } from "@aihot/web/lib/page-reuse";
import { breadcrumbLd, pageMeta, webPageLd } from "@aihot/web/lib/seo";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import type { Screen } from "@aihot/web/components/shell/screens";
import { FailureState, VacantState, errorPayload, isFailure, type Failure } from "./ui.tsx";
import { JournalLayout } from "./journal-layout.tsx";
import type { JournalIndexEntry } from "./journal-format.ts";

export const handle: Screen = { tab: "daily", name: "红果榜单日报" };
export { pageHeaders as headers };
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

type JournalOk = { ok: true; issues: JournalIndexEntry[] };
type Journal = JournalOk | Failure;

export async function loader({ request }: { request: Request }) {
  const data = await apiGet<Journal>("/api/drama-boards/journal", { signal: request.signal }).catch(errorPayload);
  const today = beijingDate(Date.now());
  if (isFailure(data)) return cachedPage(60, { ...data, today });
  return cachedPage(60, { ...data, today, issues: data.issues.filter((issue) => issue.kind === "day") });
}

export function meta() {
  return pageMeta({
    title: "红果榜单日报归档",
    description: "已发布的红果榜单日报，按自然月排列。不是行业资讯日报。",
    path: "/boards/journal/archive",
    keywords: SEO_KEYWORDS.journal,
    jsonLd: [
      webPageLd({ path: "/boards/journal/archive", name: "红果榜单日报归档", description: "已发布的红果榜单日报，按自然月排列。", keywords: SEO_KEYWORDS.journal, type: "CollectionPage" }),
      breadcrumbLd([{ name: SITE.name, path: "/" }, { name: "短剧榜单", path: "/boards" }, { name: "红果榜单日报", path: "/boards/journal" }, { name: "归档", path: "/boards/journal/archive" }]),
    ],
  });
}

export default function JournalArchivePage() {
  const data = useLoaderData<typeof loader>();
  const issues = data.ok ? data.issues : [];
  return (
    <JournalLayout kind="day" issues={issues} current={null} today={data.ok ? data.today : ""}>
      {isFailure(data) ? <FailureState data={data} title="暂时读不到日报归档" /> : issues.length === 0 ? <VacantState title="还没有已发布的红果榜单日报" /> : (
        <div className="pt-4">
          <h1 data-page-title="" className="text-ui-heading-lg font-semibold leading-[1.3] text-ink">红果榜单日报归档</h1>
          <p className="mt-1.5 text-ui-label text-ink-3">共 {issues.length} 期，按自然月倒序。这里是红果榜单日报，不是行业资讯日报。</p>
          <ArchiveGrid items={issues} />
        </div>
      )}
    </JournalLayout>
  );
}

function ArchiveGrid({ items }: { items: JournalIndexEntry[] }) {
  const groups = new Map<string, JournalIndexEntry[]>();
  for (const item of items) {
    const key = (item.start ?? item.date ?? item.slug).slice(0, 7);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(item);
  }
  return (
    <div id="archive" className="mt-6">
      {[...groups].map(([key, list]) => (
        <div key={key}>
          <h2 className="dj-yearmonth">{key}</h2>
          <div className="dj-archivegrid">
            {list.map((item) => (
              <IntentLink key={item.slug} to={`/boards/journal/${encodeURIComponent(item.slug)}`}>
                {item.start && item.end && item.start !== item.end ? `${item.start} 至 ${item.end}` : (item.start ?? item.date ?? item.slug)}
              </IntentLink>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
