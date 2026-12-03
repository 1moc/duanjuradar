import { useLoaderData } from "react-router";
import { SEO_KEYWORDS, SITE } from "@aihot/site";
import { apiGet, cachedPage, pageHeaders } from "@aihot/web/lib/api.server";
import { pageReuse } from "@aihot/web/lib/page-reuse";
import { breadcrumbLd, pageMeta, webPageLd } from "@aihot/web/lib/seo";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import { formatBeijingStamp } from "./format.ts";
import { FailureState, errorPayload, isFailure, type Failure } from "./ui.tsx";

export { pageHeaders as headers };
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

type AboutOk = {
  ok: true;
  fetchedAt: string;
  sourceUrl: string;
  status: {
    latestDate: string | null;
    generatedAt: string | null;
    historyDays: number;
    sourceLabel: string | null;
  };
  attribution: { license: string; dataUse: string; baseline: string; repo: string; pages?: string };
  sourceNote: string | null;
};
type About = AboutOk | Failure;

export async function loader({ request }: { request: Request }) {
  const data = await apiGet<About>("/api/drama-boards/about", { signal: request.signal }).catch(errorPayload);
  return cachedPage(300, data);
}

export function meta() {
  return pageMeta({
    title: "数据说明 · 短剧榜单",
    description: "短剧榜单与短剧排行榜公开快照的数据日期、来源与使用限制。本栏目不是实时排行。",
    path: "/boards/about",
    keywords: SEO_KEYWORDS.boards,
    jsonLd: [
      webPageLd({ path: "/boards/about", name: "数据说明 · 短剧榜单", description: "短剧榜单与短剧排行榜公开快照的数据日期、来源与使用限制。本栏目不是实时排行。", keywords: SEO_KEYWORDS.boards }),
      breadcrumbLd([{ name: SITE.name, path: "/" }, { name: "短剧榜单", path: "/boards" }, { name: "数据说明", path: "/boards/about" }]),
    ],
  });
}

export default function BoardsAboutPage() {
  const data = useLoaderData<typeof loader>();
  return (
    <div className="pb-10">
      <PhoneBar back={{ to: "/boards", label: "短剧榜单" }} title="数据说明" />
      <article className="pt-3 lg:pt-1">
        <h1 data-page-title="" className="text-ui-heading-lg font-semibold leading-[1.3] text-ink">数据说明</h1>
        <p className="mt-3 text-ui-body leading-relaxed text-ink-2">
          短剧榜单转载已发布的公开快照，用来对照官方热播榜的历史情况。数字和名次以快照为准，不是本站实时排行，也不是本站评分或搜索排名承诺。
        </p>
        {isFailure(data) ? <FailureState data={data} /> : (
          <dl className="mt-6 divide-y divide-line-soft overflow-hidden rounded-card border border-line bg-surface text-ui-label">
            <Row label="数据来源" value={data.status.sourceLabel ?? "未标注"} />
            <Row label="数据日期" value={data.status.latestDate ?? "未公布"} />
            <Row label="快照生成" value={formatBeijingStamp(data.status.generatedAt)} />
            <Row label="已追踪天数" value={String(data.status.historyDays)} />
            <Row label="本站读取" value={formatBeijingStamp(data.fetchedAt)} />
            <Row label="基准提交" value={data.attribution.baseline} />
          </dl>
        )}
        {data.ok && (
          <section className="mt-8 space-y-3 text-ui-body leading-relaxed text-ink-2">
            <h2 className="text-ui-body font-bold text-ink">授权与使用限制</h2>
            <p>{data.attribution.license}</p>
            <p>{data.attribution.dataUse}</p>
            {data.sourceNote && (
              <pre className="overflow-x-auto whitespace-pre-wrap rounded-card border border-line bg-bg-sunk p-4 text-ui-caption text-ink-3">{data.sourceNote}</pre>
            )}
            {data.attribution.repo && (
              <p>
                分析项目仓库（本站未复制其品牌标识）：
                <a href={data.attribution.repo} target="_blank" rel="noreferrer" className="ml-1 text-accent underline-offset-2 hover:underline">{data.attribution.repo}</a>
              </p>
            )}
          </section>
        )}
        <p className="mt-8 text-ui-label">
          <IntentLink to="/boards" className="text-accent">返回短剧榜单</IntentLink>
        </p>
      </article>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 px-4 py-2.5">
      <dt className="text-ink-3">{label}</dt>
      <dd className="text-right text-ink">{value}</dd>
    </div>
  );
}
