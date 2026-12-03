import { SITE } from "@aihot/site";
import { useEffect, useState } from "react";
import type { Route } from "./+types/adsense";
import type { AdminAdsenseSettings } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { AdminPage, Badge, Button, Card, Field, Input } from "../../features/admin/ui";

export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<AdminAdsenseSettings>(request, "/api/admin/settings/adsense");
}

export const meta: Route.MetaFunction = () => [{ title: `Google 广告联盟 · ${SITE.name} 后台` }];

export default function AdsenseSettingsAdmin({ loaderData: s }: Route.ComponentProps) {
  const { run, pending } = useAdminAction();
  const [publisherId, setPublisherId] = useState(s.publisherId);
  const [autoAds, setAutoAds] = useState(s.autoAds);
  const [serveAdsTxt, setServeAdsTxt] = useState(s.serveAdsTxt);
  useEffect(() => {
    setPublisherId(s.publisherId);
    setAutoAds(s.autoAds);
    setServeAdsTxt(s.serveAdsTxt);
  }, [s.publisherId, s.autoAds, s.serveAdsTxt]);

  return (
    <AdminPage title="Google 广告联盟" subtitle="配置 AdSense 发布商 ID、自动广告和 ads.txt。默认关闭，未填写时公开页面行为不变。本页不会代替你申请或启用 Google 广告账号。">
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="广告设置">
          <div className="space-y-4">
            <Field label="发布商 ID" hint="格式为 pub- 加 16 位数字，也可以粘贴 ca-pub-…。不接受任意 HTML 或脚本。">
              <Input value={publisherId} onChange={(e) => setPublisherId(e.target.value)} placeholder="pub-0000000000000000" autoComplete="off" spellCheck={false} />
            </Field>
            <label className="flex items-start gap-3 text-ui-label text-ink">
              <input type="checkbox" className="mt-1 size-4" checked={autoAds} onChange={(e) => setAutoAds(e.target.checked)} />
              <span>
                <span className="font-medium">启用自动广告</span>
                <span className="mt-0.5 block text-ui-caption-lg text-ink-3">仅在填写有效发布商 ID 后才会在公开页面加入官方 adsbygoogle.js。后台页面不会加载广告脚本。</span>
              </span>
            </label>
            <label className="flex items-start gap-3 text-ui-label text-ink">
              <input type="checkbox" className="mt-1 size-4" checked={serveAdsTxt} onChange={(e) => setServeAdsTxt(e.target.checked)} />
              <span>
                <span className="font-medium">发布 ads.txt</span>
                <span className="mt-0.5 block text-ui-caption-lg text-ink-3">有发布商 ID 时，在网站根目录提供 /ads.txt，供广告系统核对授权售卖方。</span>
              </span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                tone="primary"
                busy={pending === "adsense-save"}
                onClick={async () => run("POST", "/api/admin/settings/adsense", { publisherId, autoAds, serveAdsTxt }, { label: "adsense-save", success: "广告设置已保存，公开页面约 1 分钟内更新" })}
              >
                保存广告设置
              </Button>
              {s.publisherId ? (s.autoAds ? <Badge tone="ok">自动广告已开</Badge> : <Badge tone="warn">已保存 ID，自动广告关闭</Badge>) : <Badge>未配置，公开页不加广告</Badge>}
            </div>
          </div>
        </Card>
        <Card title="ads.txt 预览">
          <p className="mb-3 text-ui-caption-lg leading-relaxed text-ink-3">
            当前地址：<a className="font-mono text-accent underline decoration-line underline-offset-2" href={s.adsTxtPath} target="_blank" rel="noopener noreferrer">{s.adsTxtPath}</a>
            。未配置或关闭发布时访问该地址为 404，与原来一致。
          </p>
          {s.adsTxt ? (
            <pre className="overflow-x-auto rounded-card bg-bg-sunk p-3 font-mono text-ui-caption-lg text-ink ring-1 ring-line">{s.adsTxt}</pre>
          ) : (
            <p className="text-ui-label text-ink-4">保存有效的发布商 ID 并勾选「发布 ads.txt」后，这里会显示将要公开的内容。</p>
          )}
        </Card>
      </div>
    </AdminPage>
  );
}
