import { SITE } from "@aihot/site";
import { useEffect, useState } from "react";
import type { Route } from "./+types/ga4";
import type { AdminGa4Settings } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { ga4Head } from "../../lib/ga4";
import { AdminPage, Badge, Button, Card, Field, Input } from "../../features/admin/ui";

export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<AdminGa4Settings>(request, "/api/admin/settings/ga4");
}

export const meta: Route.MetaFunction = () => [{ title: `Google 分析 · ${SITE.name} 后台` }];

export default function Ga4SettingsAdmin({ loaderData: s }: Route.ComponentProps) {
  const { run, pending } = useAdminAction();
  const [measurementId, setMeasurementId] = useState(s.measurementId);
  const [enabled, setEnabled] = useState(s.enabled);
  useEffect(() => {
    setMeasurementId(s.measurementId);
    setEnabled(s.enabled);
  }, [s.measurementId, s.enabled]);
  const preview = s.enabled ? ga4Head({ pathname: "/", measurementId: s.measurementId }) : null;

  return (
    <AdminPage title="Google 分析" subtitle="配置 GA4 衡量 ID。默认关闭。只有打开开关并保存有效 ID 后，公开页面才会加载官方 gtag.js。后台页面不加载。本页不会在 Google Analytics 里创建媒体资源，也不改动本站自己的访问统计。">
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="分析设置">
          <div className="space-y-4">
            <Field label="衡量 ID" hint="格式为 G- 加 10 位字母或数字，可在 GA4「管理 → 数据流」里复制。不接受整段脚本或其他 HTML。">
              <Input value={measurementId} onChange={(e) => setMeasurementId(e.target.value)} placeholder="G-XXXXXXXXXX" autoComplete="off" spellCheck={false} />
            </Field>
            <label className="flex items-start gap-3 text-ui-label text-ink">
              <input type="checkbox" className="mt-1 size-4" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
              <span>
                <span className="font-medium">在公开页面启用 GA4</span>
                <span className="mt-0.5 block text-ui-caption-lg text-ink-3">仅在填写有效衡量 ID 后，才会在公开页面加入 https://www.googletagmanager.com/gtag/js 。后台页面（含本页）不会加载这段代码。本站「访问统计」仍是第一方 PV / UV，与这里无关。</span>
              </span>
            </label>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                tone="primary"
                busy={pending === "ga4-save"}
                onClick={async () => run("POST", "/api/admin/settings/ga4", { measurementId, enabled }, { label: "ga4-save", success: "分析设置已保存，公开页面约 1 分钟内更新" })}
              >
                保存分析设置
              </Button>
              {s.measurementId ? (s.enabled ? <Badge tone="ok">GA4 已开</Badge> : <Badge tone="warn">已保存 ID，GA4 关闭</Badge>) : <Badge>未配置，公开页不加统计代码</Badge>}
            </div>
          </div>
        </Card>
        <Card title="公开页面将加载的代码">
          <p className="mb-3 text-ui-caption-lg leading-relaxed text-ink-3">
            官方安装说明见 <a className="text-accent underline decoration-line underline-offset-2" href="https://developers.google.com/tag-platform/gtagjs" target="_blank" rel="noopener noreferrer">Google tag（gtag.js）</a>
            。衡量 ID 的位置见 <a className="text-accent underline decoration-line underline-offset-2" href="https://support.google.com/analytics/answer/9539598?hl=zh-Hans" target="_blank" rel="noopener noreferrer">查找 Google 代码 ID</a>
            。关闭或未保存有效 ID 时，公开页面与现在一样，不加入这段代码。
          </p>
          {preview ? (
            <pre className="overflow-x-auto rounded-card bg-bg-sunk p-3 font-mono text-ui-caption-lg text-ink ring-1 ring-line">{`<script async src="${preview.src}"></script>\n<script>\n${preview.inline}\n</script>`}</pre>
          ) : (
            <p className="text-ui-label text-ink-4">保存有效的衡量 ID 并勾选「在公开页面启用 GA4」后，这里会显示将要放进公开页面的官方代码。</p>
          )}
        </Card>
      </div>
    </AdminPage>
  );
}
