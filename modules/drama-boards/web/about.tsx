import { useLoaderData } from "react-router";
import { SEO_KEYWORDS, SITE } from "@aihot/site";
import { apiGet, cachedPage, pageHeaders } from "@aihot/web/lib/api.server";
import { pageReuse } from "@aihot/web/lib/page-reuse";
import { breadcrumbLd, pageMeta, webPageLd } from "@aihot/web/lib/seo";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import { latestSnapshotLabel } from "../geo-facts.ts";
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
  baseline?: { date: string; generatedAt: string | null; historyDays: number; label: "初始基准" } | null;
  platforms?: Array<{
    id: string;
    name: string;
    source: string;
    coverage: string;
    metrics: string;
    latestDate: string | null;
    snapshot?: string | null;
    fetchedAt: string | null;
    tracked: string | null;
  }>;
};
type About = AboutOk | Failure;

export async function loader({ request }: { request: Request }) {
  const data = await apiGet<About>("/api/drama-boards/about", { signal: request.signal }).catch(errorPayload);
  return cachedPage(300, data);
}

export function meta() {
  return pageMeta({
    title: "数据说明 · 短剧榜单",
    description: "红果、抖音、河马、西饭、绿泡泡公开数据的来源、覆盖、指标和最近读取结果。红果捆绑快照若在，会标明初始基准。本栏目不是实时排行。",
    path: "/boards/about",
    keywords: SEO_KEYWORDS.boards,
    jsonLd: [
      webPageLd({ path: "/boards/about", name: "数据说明 · 短剧榜单", description: "红果、抖音、河马、西饭、绿泡泡公开数据的来源、覆盖、指标和最近读取结果。红果捆绑快照若在，会标明初始基准。本栏目不是实时排行。", keywords: SEO_KEYWORDS.boards }),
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
          <>
            {data.baseline ? (
              <p className="mt-4 text-ui-body leading-relaxed text-ink">
                <strong>初始基准。</strong>
                捆绑快照的数据日期是 {data.baseline.date}
                {data.baseline.generatedAt ? `，生成于 ${formatBeijingStamp(data.baseline.generatedAt)}` : ""}
                {data.baseline.historyDays > 0 ? `，当时已追踪 ${data.baseline.historyDays} 天` : ""}。
                这是初始基准，不是各平台最近一次成功快照。
              </p>
            ) : (
              <p className="mt-4 text-ui-body leading-relaxed text-ink-2">没有读到捆绑快照的数据日期，这里不写初始基准。</p>
            )}
            <div className="mt-6 space-y-4">
              {(data.platforms ?? []).map((platform) => (
                <section key={platform.id} id={platform.id} className="scroll-mt-24 rounded-card border border-line bg-surface px-4 py-4">
                  <h2 className="text-ui-body font-bold text-ink">{platform.name}</h2>
                  <dl className="mt-3 space-y-3 text-ui-label leading-relaxed">
                    <Fact label="来源" value={platform.source} />
                    <Fact label="覆盖" value={platform.coverage} />
                    <Fact label="指标" value={platform.metrics} />
                    <Fact label="最近成功快照" value={platform.snapshot ?? latestSnapshotLabel(platform.latestDate)} />
                    {platform.fetchedAt ? <Fact label="快照时间" value={formatBeijingStamp(platform.fetchedAt)} /> : null}
                    {platform.tracked ? <Fact label="追踪" value={platform.tracked} /> : null}
                  </dl>
                </section>
              ))}
            </div>
            <p className="mt-4 text-ui-label leading-relaxed text-ink-3 break-all">基准提交 {data.attribution.baseline}</p>
          </>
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

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-ink-3">{label}</dt>
      <dd className="mt-0.5 text-ink">{value}</dd>
    </div>
  );
}
