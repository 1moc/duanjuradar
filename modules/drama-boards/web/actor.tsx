import { useLoaderData } from "react-router";
import { useState } from "react";
import { SEO_KEYWORDS, SITE } from "@aihot/site";
import { cachedPage, loadOr404, pageHeaders } from "@aihot/web/lib/api.server";
import { pageReuse } from "@aihot/web/lib/page-reuse";
import { breadcrumbLd, pageMeta, webPageLd } from "@aihot/web/lib/seo";
import { copyText } from "@aihot/web/lib/clipboard";
import { PhoneBar, BarButton } from "@aihot/web/components/shell/PhoneBar";
import { IntentLink } from "@aihot/web/components/ui/IntentLink";
import { Badge } from "@aihot/web/components/ui/Badge";
import { IconCopy, IconExternal } from "@aihot/web/components/icons";
import type { Screen } from "@aihot/web/components/shell/screens";
import { formatHeat, snapshotPoster } from "./format.ts";
import { DataNote, padRank } from "./ui.tsx";
import { SharePosterActions, SharePosterButton } from "./share-poster.tsx";

export const handle: Screen = { tab: "/boards", name: "演员" };
export { pageHeaders as headers };
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

type Role = { id: string; title: string; heat?: number; tags: string[]; roles: string[]; listed: boolean };
type Actor = {
  ok: true;
  id: string;
  name: string;
  labels: string[];
  portrait: string | null;
  listed: number;
  works: number;
  heat: number;
  rank: number | null;
  description?: string | null;
  profile_url: string | null;
  official_works: Array<{ title: string; url: string }>;
  roles: Role[];
};

export async function loader({ request, params }: { request: Request; params: { id: string } }) {
  const data = await loadOr404<Actor>(`/api/drama-boards/actors/${encodeURIComponent(params.id)}`, { signal: request.signal });
  return cachedPage(60, data);
}

export function meta({ loaderData }: { loaderData?: Actor }) {
  if (!loaderData) return [{ title: SITE.name }, { name: "robots", content: "noindex" }];
  const desc = (loaderData.description || `${loaderData.name}的公开快照档案，含已收录作品。热度按当前上榜作品合计，不是实时排行或本站评分。`).replace(/\s+/g, " ").slice(0, 160);
  return pageMeta({
    title: `${loaderData.name} · 演员`,
    description: desc,
    path: `/boards/actors/${loaderData.id}`,
    keywords: SEO_KEYWORDS.actors,
    jsonLd: [
      webPageLd({ path: `/boards/actors/${loaderData.id}`, name: `${loaderData.name} · 演员`, description: desc, keywords: SEO_KEYWORDS.actors }),
      breadcrumbLd([
        { name: SITE.name, path: "/" },
        { name: "短剧榜单", path: "/boards" },
        { name: "演员榜", path: "/boards/actors" },
        { name: loaderData.name, path: `/boards/actors/${loaderData.id}` },
      ]),
      {
        "@context": "https://schema.org",
        "@type": "Person",
        name: loaderData.name,
        description: desc,
      },
    ],
  });
}

export default function ActorDetailPage() {
  const data = useLoaderData<typeof loader>();
  const [copied, setCopied] = useState(false);
  async function copyLink() {
    await copyText(window.location.href);
    setCopied(true);
  }
  return (
    <div className="pb-10">
      <PhoneBar
        back={{ to: "/boards/actors", label: "演员榜" }}
        title={data.name}
        actions={<SharePosterActions src={`/og/boards/actors/${encodeURIComponent(data.id)}.png`} title={data.name} fileName={`短剧雷达-演员-${data.name}.png`} extraBar={<BarButton label={copied ? "已复制" : "复制链接"} onClick={copyLink}><IconCopy size={20} /></BarButton>} />}
      />
      <p className="dj-crumb pt-3 lg:pt-1">
        <span>
          <IntentLink to="/boards">短剧榜单</IntentLink>
          <span> / </span>
          <IntentLink to="/boards/actors">演员榜</IntentLink>
          <span> / </span>
          <span>演员档案</span>
        </span>
      </p>
      <div className="hidden lg:flex justify-end pt-2"><SharePosterButton src={`/og/boards/actors/${encodeURIComponent(data.id)}.png`} title={data.name} fileName={`短剧雷达-演员-${data.name}.png`} /></div>
      <section className="dj-actor-banner">
        {data.portrait ? <img src={data.portrait} alt="" /> : <span className="dj-face" aria-hidden="true">{data.name.slice(0, 1)}</span>}
        <div>
          <p className="dj-kicker">ACTOR FILE</p>
          <h1 data-page-title="" className="dj-title" style={{ margin: 0 }}>{data.name}</h1>
          <p className="mt-2 text-ui-label text-ink-3">
            {data.rank ? <>第 {padRank(data.rank)} 名</> : "暂未进入按热度排列的演员榜"}
            {data.labels.length ? ` · ${data.labels.join(" · ")}` : ""}
          </p>
        </div>
      </section>
      {data.description && <div className="dj-intro">{data.description}</div>}
      <div className="dj-kpis">
        <div className="dj-kpi"><label>上榜作品</label><strong>{data.listed}</strong><small>部</small></div>
        <div className="dj-kpi"><label>收录作品</label><strong>{data.works}</strong><small>部</small></div>
        <div className="dj-kpi"><label>合计热度</label><strong>{formatHeat(data.heat)}</strong></div>
        <div className="dj-kpi"><label>当前名次</label><strong>{data.rank != null ? padRank(data.rank) : "—"}</strong></div>
      </div>
      <section className="mb-8">
        <h2 className="text-ui-body font-bold text-ink mb-3">角色与作品</h2>
        {data.roles.length === 0 ? <p className="text-ui-label text-ink-4">快照里没有作品条目。</p> : (
          <div className="dj-poster-grid">
            {data.roles.map((role) => (
              <IntentLink key={role.id} to={`/boards/dramas/${encodeURIComponent(role.id)}`} className="dj-poster-card">
                <img src={snapshotPoster(role.id) ?? ""} alt="" onError={(e) => { e.currentTarget.style.display = "none"; }} />
                <div>
                  <b>{role.title}</b>
                  <small>{role.roles.join("、") || "角色未标注"}{role.listed ? " · 在榜" : ""}{role.heat != null ? ` · ${formatHeat(role.heat)}` : ""}</small>
                </div>
              </IntentLink>
            ))}
          </div>
        )}
      </section>
      {data.official_works.length > 0 && (
        <section className="mb-6">
          <h2 className="text-ui-body font-bold text-ink mb-2">已公布的其他作品</h2>
          <ul className="space-y-1 text-ui-label">
            {data.official_works.map((w) => (
              <li key={w.url}><a href={w.url} target="_blank" rel="noreferrer" className="text-accent">{w.title}</a></li>
            ))}
          </ul>
        </section>
      )}
      {data.profile_url && (
        <p className="mt-4">
          <a href={data.profile_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-ui-label font-medium text-accent">
            在来源站打开资料 <IconExternal size={14} />
          </a>
        </p>
      )}
      <div className="mt-4 hidden lg:block">
        <button type="button" onClick={copyLink} className="text-ui-label text-ink-3 hover:text-ink">{copied ? "链接已复制" : "复制本页链接"}</button>
      </div>
      <DataNote />
    </div>
  );
}
