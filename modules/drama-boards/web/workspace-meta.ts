import { SEO_KEYWORDS, SITE } from "@aihot/site";
import { breadcrumbLd, pageMeta } from "@aihot/web/lib/seo";
import type { EditionPage } from "./workspace-types.ts";

export function meta({ loaderData }: { loaderData?: EditionPage }) {
  const date = loaderData?.latestDate ? `（数据截至 ${loaderData.latestDate}）` : "";
  return pageMeta({
    title: `短剧榜单${date}`,
    description: `${SITE.name}的短剧榜单与短剧排行榜：官方热播榜、演员、飙升、潜力新剧、题材、内容结构、剧集库与观察期刊。数据截至捆绑工作区公布的日期，不是实时采集。`,
    path: "/boards",
    keywords: SEO_KEYWORDS.boards,
    jsonLd: breadcrumbLd([{ name: "短剧榜单", path: "/boards" }]),
  });
}
