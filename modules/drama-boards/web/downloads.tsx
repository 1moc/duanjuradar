import { useLoaderData } from "react-router";
import { SEO_KEYWORDS, SITE } from "@aihot/site";
import { apiGet, cachedPage, pageHeaders } from "@aihot/web/lib/api.server";
import { pageReuse } from "@aihot/web/lib/page-reuse";
import { breadcrumbLd, pageMeta, webPageLd } from "@aihot/web/lib/seo";
import { PhoneBar } from "@aihot/web/components/shell/PhoneBar";
import type { Screen } from "@aihot/web/components/shell/screens";
import { DataNote, FailureState, Subnav, VacantState, errorPayload, isFailure, type Failure } from "./ui.tsx";

export const handle: Screen = { tab: "/boards", name: "数据下载" };
export { pageHeaders as headers };
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

type File = { path: string; label: string; desc?: string; rows?: number; href: string };
type DownloadsOk = { ok: true; date: string | null; files: File[] };
type Downloads = DownloadsOk | Failure;

export async function loader({ request }: { request: Request }) {
  const data = await apiGet<Downloads>("/api/drama-boards/downloads", { signal: request.signal }).catch(errorPayload);
  return cachedPage(60, data);
}

export function meta({ loaderData }: { loaderData?: Downloads }) {
  const date = loaderData && !isFailure(loaderData) ? loaderData.date : null;
  return pageMeta({
    title: "数据下载 · 短剧榜单",
    description: date ? `公开快照附带的数据文件，数据日期 ${date}。使用限制见数据说明。` : "公开快照附带的数据文件。使用限制见数据说明。",
    path: "/boards/downloads",
    keywords: SEO_KEYWORDS.boards,
    jsonLd: [
      webPageLd({ path: "/boards/downloads", name: "数据下载 · 短剧榜单", description: date ? `公开快照附带的数据文件，数据日期 ${date}。使用限制见数据说明。` : "公开快照附带的数据文件。使用限制见数据说明。", keywords: SEO_KEYWORDS.boards }),
      breadcrumbLd([{ name: SITE.name, path: "/" }, { name: "短剧榜单", path: "/boards" }, { name: "数据下载", path: "/boards/downloads" }]),
    ],
  });
}

export default function BoardsDownloadsPage() {
  const data = useLoaderData<typeof loader>();
  return (
    <div className="pb-10">
      <PhoneBar back={{ to: "/boards", label: "短剧榜单" }} title="数据下载" />
      <header className="pb-2 pt-3 lg:pt-1">
        <h1 data-page-title="" className="text-ui-heading-lg font-semibold leading-[1.3] text-ink">数据下载</h1>
        <p className="mt-1.5 text-ui-label leading-relaxed text-ink-3">红果快照附带的 CSV 仍按原文件提供。绿泡泡五份 JSON 在打开本页时读取公开文件，内容和榜期与来源一致，不写入红果快照目录。使用前请阅读数据说明中的授权限制。</p>
        <Subnav current="/boards/downloads" />
      </header>
      {isFailure(data) ? <FailureState data={data} /> : data.files.length === 0 ? <VacantState title="快照里没有可下载文件" /> : (
        <ul className="mt-6 divide-y divide-line-soft overflow-hidden rounded-card border border-line bg-surface">
          {data.files.map((file) => (
            <li key={file.path} className="px-4 py-3">
              <a href={file.href} className="text-ui-body-plus font-semibold text-ink hover:text-accent">{file.label}</a>
              <p className="mt-1 text-ui-caption text-ink-4">
                {file.desc ?? file.path}
                {file.rows != null ? ` · ${file.rows} 行` : ""}
              </p>
            </li>
          ))}
        </ul>
      )}
      <DataNote date={data.ok ? data.date : null} />
    </div>
  );
}
