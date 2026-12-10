import { useLoaderData } from "react-router";
import { SEO_KEYWORDS, journalSeoKeywords, SITE } from "@aihot/site";
import { beijingDate } from "@aihot/contracts/time";
import { apiGet, cachedPage, loadOr404, pageHeaders } from "@aihot/web/lib/api.server";
import { pageReuse } from "@aihot/web/lib/page-reuse";
import { breadcrumbLd, pageMeta, webPageLd } from "@aihot/web/lib/seo";
import type { Screen } from "@aihot/web/components/shell/screens";
import { JournalReader, type JournalBody, type JournalIndexItem } from "./journal-reader.tsx";
import { SharePosterButton, SharePosterActions } from "./share-poster.tsx";
import { JournalLayout } from "./journal-layout.tsx";
import { asJournalKind, EDITION_LABEL, latestIssue } from "./journal-format.ts";
import { DouyinJournalBoards, type DouyinBoards } from "./douyin-journal.tsx";

export const handle: Screen = { tab: "/boards", name: "红果榜单日报" };
export { pageHeaders as headers };
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

type Page = JournalBody & { ok: true; issues: JournalIndexItem[]; total: number; today: string; douyinBoards: DouyinBoards | null };

function posterName(issue: Pick<JournalBody, "kind" | "slug">): string {
  const label = EDITION_LABEL[asJournalKind(issue.kind, "day")] ?? "期刊";
  return `短剧雷达-${label}-${issue.slug}.png`;
}

export async function loader({ request, params }: { request: Request; params: { slug: string } }) {
  const issue = await loadOr404<JournalBody & { ok: true }>(`/api/drama-boards/journal/${encodeURIComponent(params.slug)}`, { signal: request.signal });
  const index = await apiGet<{ ok: true; issues: JournalIndexItem[] }>("/api/drama-boards/journal", { signal: request.signal }).catch(() => ({ ok: true as const, issues: [] as JournalIndexItem[] }));
  const issues = index && "issues" in index ? index.issues : [];
  const latestDay = latestIssue(issues, "day");
  const showDouyin = issue.kind === "day" && latestDay?.slug === params.slug;
  const douyinBoards = showDouyin
    ? await apiGet<DouyinBoards>("/api/drama-boards/douyin/boards", { signal: request.signal }).catch((): DouyinBoards => ({ ok: false, message: "暂时读不到抖音推荐榜和专题榜" }))
    : null;
  return cachedPage(60, { ...issue, issues, total: issues.length, today: beijingDate(Date.now()), douyinBoards } satisfies Page);
}

export function meta({ loaderData }: { loaderData?: Page }) {
  if (!loaderData) return [{ title: SITE.name }, { name: "robots", content: "noindex" }];
  const excerpt = (loaderData.dayFacts?.lead || loaderData.deck || loaderData.markdown.replace(/^#+\s.*\n/, "").replace(/\s+/g, " ").trim()).slice(0, 160);
  const description = excerpt || "快照附带的已发布观察，不是本站新写评述。";
  const keywords = journalSeoKeywords(loaderData.slug);
  const title = loaderData.kind === "day" && loaderData.dayFacts?.heading
    ? loaderData.dayFacts.heading
    : loaderData.title.includes("短剧观察") ? loaderData.title : `${loaderData.title} · 短剧观察`;
  return pageMeta({
    title,
    description,
    path: `/boards/journal/${loaderData.slug}`,
    keywords,
    jsonLd: [
      webPageLd({ path: `/boards/journal/${loaderData.slug}`, name: title, description, keywords }),
      breadcrumbLd([
      { name: SITE.name, path: "/" },
      { name: "短剧榜单", path: "/boards" },
      { name: "短剧观察", path: "/boards/journal" },
      { name: loaderData.title, path: `/boards/journal/${loaderData.slug}` },
    ])],
  });
}

export default function JournalIssuePage() {
  const data = useLoaderData<typeof loader>();
  const src = `/og/boards/journal/${encodeURIComponent(data.slug)}.png`;
  const fileName = posterName(data);
  const latestDay = data.kind === "day" && latestIssue(data.issues, "day")?.slug === data.slug;
  return (
    <JournalLayout
      kind={asJournalKind(data.kind)}
      issues={data.issues}
      current={data.slug}
      today={data.today}
      actions={<SharePosterActions src={src} title={data.title} fileName={fileName} />}
    >
      <JournalReader
        issue={data}
        issues={data.issues}
        total={data.issues.filter((i) => i.kind === data.kind).length}
        share={<SharePosterButton src={src} title={data.title} fileName={fileName} />}
        afterArticle={latestDay && data.douyinBoards ? <DouyinJournalBoards data={data.douyinBoards} /> : null}
      />
    </JournalLayout>
  );
}
