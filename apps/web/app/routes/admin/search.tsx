import { SITE } from "@aihot/site";
import { useEffect, useState } from "react";
import type { Route } from "./+types/search";
import type { AdminSearchSettings, AdminSitemapSubmitResult } from "@aihot/contracts/admin";
import { adminGet } from "../../lib/admin.server";
import { useAdminAction } from "../../features/admin/action";
import { bj } from "../../features/admin/format";
import { toast } from "../../features/admin/toast";
import { AdminPage, Badge, Button, Card, Field, Input, Textarea } from "../../features/admin/ui";

export async function loader({ request }: Route.LoaderArgs) {
  return adminGet<AdminSearchSettings>(request, "/api/admin/settings/search");
}

export const meta: Route.MetaFunction = () => [{ title: `搜索设置 · ${SITE.name} 后台` }];

export default function SearchSettingsAdmin({ loaderData: s }: Route.ComponentProps) {
  const { run, pending } = useAdminAction();
  const [v, setV] = useState(s.verification);
  useEffect(() => setV(s.verification), [s.verification]);
  const set = (key: keyof typeof v) => (e: { target: { value: string } }) => setV({ ...v, [key]: e.target.value });

  return (
    <AdminPage title="搜索设置" subtitle="填写搜索引擎站长验证代码、查看站点地图，并在已启用的提交 API 上由管理员手动触发。这里不会代替你登录或申请任何站长账号，也不会把未支持的提交显示为成功。">
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="站长验证">
          <p className="mb-4 text-ui-caption-lg leading-relaxed text-ink-3">
            支持粘贴完整的 <code className="font-mono">&lt;meta name="…" content="…"&gt;</code> 标签，或只填平台给出的验证码。不接受脚本、统计代码或其他 HTML。验证通过后请继续留着，平台会定期复查。公开页面约 1 分钟内生效。
          </p>
          <div className="space-y-4">
            <Field label="Google" hint="meta name=&quot;google-site-verification&quot;。也可在下方填写官方 HTML 文件。">
              <Input value={v.google} onChange={set("google")} placeholder="google-site-verification 的 content，或完整 meta 标签" autoComplete="off" />
            </Field>
            <Field label="Bing / 必应" hint="meta name=&quot;msvalidate.01&quot;">
              <Input value={v.bing} onChange={set("bing")} placeholder="msvalidate.01 的 content，或完整 meta 标签" autoComplete="off" />
            </Field>
            <Field label="百度" hint="meta name=&quot;baidu-site-verification&quot;">
              <Input value={v.baidu} onChange={set("baidu")} placeholder="baidu-site-verification 的 content，或完整 meta 标签" autoComplete="off" />
            </Field>
            <Field label="Google HTML 验证文件" hint="粘贴官方文件名（google….html）和文件内容（google-site-verification: …），将发布在网站根目录。">
              <Textarea value={v.googleHtml} onChange={set("googleHtml")} placeholder={"googleXXXXXXXX.html\ngoogle-site-verification: …"} />
            </Field>
            <Field label="百度 HTML 验证文件" hint="粘贴官方文件名，例如 baidu_verify_codeva-….html。">
              <Input value={v.baiduHtml} onChange={set("baiduHtml")} placeholder="baidu_verify_….html" autoComplete="off" />
            </Field>
            <Field label="其他验证" hint="目前还接受 360、搜狗、神马、头条/字节、Yandex 的完整 meta 标签，一行一个。">
              <Textarea value={v.extras} onChange={set("extras")} placeholder='<meta name="360-site-verification" content="…">' />
            </Field>
            <Button
              tone="primary"
              busy={pending === "search-save"}
              onClick={async () => run("POST", "/api/admin/settings/search", v, { label: "search-save", success: "验证设置已保存，公开首页约 1 分钟内更新" })}
            >
              保存验证设置
            </Button>
          </div>
        </Card>

        <div className="space-y-5">
          <Card title="站点地图">
            <dl className="space-y-2 text-ui-label">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <dt className="text-ink-3">当前地址</dt>
                <dd className="break-all font-mono text-ui-caption-lg text-ink">
                  <a href={s.sitemap.indexUrl} target="_blank" rel="noopener noreferrer" className="underline decoration-line underline-offset-2 hover:text-accent">{s.sitemap.indexUrl}</a>
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <dt className="text-ink-3">robots.txt</dt>
                <dd className="break-all font-mono text-ui-caption-lg text-ink">
                  <a href={s.sitemap.robotsUrl} target="_blank" rel="noopener noreferrer" className="underline decoration-line underline-offset-2 hover:text-accent">{s.sitemap.robotsUrl}</a>
                </dd>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <dt className="text-ink-3">状态</dt>
                <dd>
                  {s.sitemap.status === "ok" ? <Badge tone="ok">可访问</Badge> : <Badge tone="bad">暂时不可用</Badge>}
                  {s.sitemap.expiresAt && <span className="ml-2 text-ui-caption text-ink-4">缓存至 {bj(s.sitemap.expiresAt)}</span>}
                </dd>
              </div>
            </dl>
            {s.sitemap.error && <p className="mt-3 text-ui-caption-lg text-hot">{s.sitemap.error}</p>}
            {s.sitemap.files.length > 0 && (
              <ul className="mt-4 space-y-1 border-t border-line pt-3 font-mono text-ui-caption-md text-ink-3">
                {s.sitemap.files.map((f) => (
                  <li key={f.path} className="flex justify-between gap-3">
                    <span className="break-all">{f.path}</span>
                    <span className="num shrink-0 text-ink-4">{f.bytes} B</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card title="提交到站长平台">
            <p className="mb-4 text-ui-caption-lg leading-relaxed text-ink-3">
              请先在各平台完成站点验证，再提交 sitemap 地址。只有服务器已打开对应安全阀并配置令牌时，才能在本页手动触发真实的提交 API；令牌不会出现在本页或公开页面。
            </p>
            <div className="space-y-4">
              <div className="rounded-card bg-bg-sunk/60 p-3 ring-1 ring-line">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-medium text-ink">Google Search Console</div>
                  <Badge>需手动提交</Badge>
                </div>
                <p className="mt-1.5 text-ui-caption-lg leading-relaxed text-ink-3">{s.submissions.google.reason}</p>
                <a className="mt-2 inline-block text-ui-caption-lg text-accent underline decoration-line underline-offset-2" href="https://search.google.com/search-console" target="_blank" rel="noopener noreferrer">打开 Search Console</a>
                <p className="mt-1 text-ui-caption text-ink-4">添加网址前缀资源 → 完成验证 → Sitemaps → 提交 {s.sitemap.indexUrl}</p>
              </div>

              <div className="rounded-card bg-bg-sunk/60 p-3 ring-1 ring-line">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-medium text-ink">Bing / IndexNow</div>
                  {s.submissions.indexNow.enabled ? <Badge tone="ok">API 已启用</Badge> : s.submissions.indexNow.configured ? <Badge tone="warn">密钥已配，安全阀关闭</Badge> : <Badge>未配置</Badge>}
                </div>
                <p className="mt-1.5 text-ui-caption-lg leading-relaxed text-ink-3">
                  可在 <a className="text-accent underline decoration-line underline-offset-2" href="https://www.bing.com/webmasters" target="_blank" rel="noopener noreferrer">Bing Webmaster Tools</a> 手动提交 sitemap。
                  {s.submissions.indexNow.keyFile && <> 校验文件：<span className="font-mono">{s.submissions.indexNow.keyFile}</span>。</>}
                  {s.submissions.indexNow.lastAcceptedAt && <> 上次被 IndexNow 接受：{bj(s.submissions.indexNow.lastAcceptedAt)}。</>}
                </p>
                <Button
                  className="mt-2"
                  size="sm"
                  tone="primary"
                  disabled={!s.submissions.indexNow.enabled}
                  busy={pending === "submit-indexnow"}
                  onClick={async () => {
                    const result = await run<AdminSitemapSubmitResult>("POST", "/api/admin/settings/search/submit", { engine: "indexnow" }, { label: "submit-indexnow", success: undefined });
                    if (result) toast(result.message, result.submitted ? "ok" : "error");
                  }}
                >
                  立即提交变更 URL（IndexNow）
                </Button>
              </div>

              <div className="rounded-card bg-bg-sunk/60 p-3 ring-1 ring-line">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-medium text-ink">百度搜索资源平台</div>
                  {s.submissions.baidu.enabled ? <Badge tone="ok">API 已启用</Badge> : s.submissions.baidu.configured ? <Badge tone="warn">令牌已配，安全阀关闭</Badge> : <Badge>未配置</Badge>}
                </div>
                <p className="mt-1.5 text-ui-caption-lg leading-relaxed text-ink-3">
                  请在 <a className="text-accent underline decoration-line underline-offset-2" href="https://ziyuan.baidu.com/" target="_blank" rel="noopener noreferrer">百度搜索资源平台</a> 用 sitemap 引入数据。
                  本页的按钮调用的是已配置的「普通收录 API」，只推送新出现的页面，不会把令牌发给浏览器。
                  {s.submissions.baidu.lastDay && <> 记录日期：{s.submissions.baidu.lastDay}。</>}
                  {s.submissions.baidu.remain !== null && <> 当日剩余配额：{s.submissions.baidu.remain}。</>}
                </p>
                <Button
                  className="mt-2"
                  size="sm"
                  tone="primary"
                  disabled={!s.submissions.baidu.enabled}
                  busy={pending === "submit-baidu"}
                  onClick={async () => {
                    const result = await run<AdminSitemapSubmitResult>("POST", "/api/admin/settings/search/submit", { engine: "baidu" }, { label: "submit-baidu", success: undefined });
                    if (result) toast(result.message, result.submitted ? "ok" : "error");
                  }}
                >
                  立即推送新增 URL（百度 API）
                </Button>
              </div>
            </div>
          </Card>
        </div>
      </div>
    </AdminPage>
  );
}
