import { redirect, useLoaderData } from "react-router";
import { SEO_KEYWORDS, SITE } from "@aihot/site";
import { beijingDate } from "@aihot/contracts/time";
import { apiGet, cachedPage, pageHeaders } from "@aihot/web/lib/api.server";
import { pageReuse } from "@aihot/web/lib/page-reuse";
import { breadcrumbLd, itemListLd, pageMeta, webPageLd } from "@aihot/web/lib/seo";
import type { Screen } from "@aihot/web/components/shell/screens";
import { FailureState, VacantState, errorPayload, isFailure, type Failure } from "./ui.tsx";
import { type JournalIndexItem } from "./journal-reader.tsx";
import { JournalLayout } from "./journal-layout.tsx";
import { asJournalKind, emptyKindTitle, latestIssue, type JournalKind } from "./journal-format.ts";

export const handle: Screen = { tab: "/boards", name: "红果榜单日报" };
export { pageHeaders as headers };
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

type JournalOk = { ok: true; issues: JournalIndexItem[]; empty: boolean; kind: JournalKind; today: string };
type Journal = JournalOk | Failure;

export async function loader({ request }: { request: Request }) {
  const url = new URL(request.url);
  const kind = asJournalKind(url.searchParams.get("type"));
  const data = await apiGet<Journal>("/api/drama-boards/journal", { signal: request.signal }).catch(errorPayload);
  if (!isFailure(data) && !data.empty) {
    const wanted = latestIssue(data.issues, kind) ?? (url.searchParams.has("type") ? undefined : data.issues[0]);
    if (wanted) throw redirect(`/boards/journal/${encodeURIComponent(wanted.slug)}`);
  }
  const today = beijingDate(Date.now());
  if (isFailure(data)) return cachedPage(60, data);
  return cachedPage(60, { ...data, kind, today } satisfies JournalOk);
}

export function meta({ loaderData }: { loaderData?: Journal }) {
  const n = loaderData && !isFailure(loaderData) ? loaderData.issues.length : 0;
  return pageMeta({
    title: "短剧观察 · 短剧日报与周报",
    description: n ? `短剧观察期刊（含短剧日报、短剧周报与短剧月报），共 ${n} 期。内容来自已发布快照，不是本站新写评述。` : "短剧观察期刊，含短剧日报、短剧周报与短剧月报。内容来自已发布快照，不是本站新写评述。",
    path: "/boards/journal",
    keywords: SEO_KEYWORDS.journal,
    jsonLd: [
      webPageLd({ path: "/boards/journal", name: "短剧观察 · 短剧日报与周报", description: n ? `短剧观察期刊（含短剧日报、短剧周报与短剧月报），共 ${n} 期。内容来自已发布快照，不是本站新写评述。` : "短剧观察期刊，含短剧日报、短剧周报与短剧月报。内容来自已发布快照，不是本站新写评述。", keywords: SEO_KEYWORDS.journal, type: "CollectionPage" }),
      breadcrumbLd([{ name: SITE.name, path: "/" }, { name: "短剧榜单", path: "/boards" }, { name: "短剧观察", path: "/boards/journal" }]),
      ...(loaderData && !isFailure(loaderData)
        ? [itemListLd("/boards/journal", "短剧观察", loaderData.issues.slice(0, 20).map((i) => i.title))]
        : []),
    ],
  });
}

export default function BoardsJournalPage() {
  const data = useLoaderData<typeof loader>();
  if (isFailure(data)) {
    return (
      <JournalLayout kind="day" issues={[]} current={null} today="">
        <FailureState data={data} />
      </JournalLayout>
    );
  }
  return (
    <JournalLayout kind={data.kind} issues={data.issues} current={null} today={data.today}>
      <VacantState title={data.empty ? "快照里没有期刊" : emptyKindTitle(data.kind)} />
    </JournalLayout>
  );
}
