// Admin search-settings: site verification, sitemap status and explicit, allowlisted index submissions.
import type { AdminSearchSettings, AdminSitemapSubmitResult, BeforeJson } from "@aihot/contracts/admin";
import { audit } from "../audit.ts";
import { submitBaiduPush } from "../operations/baidu-push.ts";
import { submitIndexNow } from "../operations/indexnow.ts";
import {
  baiduPushPublicStatus,
  extrasAsMetaText,
  htmlInputText,
  indexNowPublicStatus,
  loadPushWatermarks,
  loadWebmasterVerification,
  parseWebmasterInput,
  saveWebmasterVerification,
  sitemapStatus,
  WebmasterInputError,
} from "../site/webmaster.ts";

export async function searchSettingsOverview(): Promise<BeforeJson<AdminSearchSettings>> {
  const [verification, sitemap, watermarks] = await Promise.all([
    loadWebmasterVerification(),
    sitemapStatus(),
    loadPushWatermarks(),
  ]);
  const indexNow = indexNowPublicStatus();
  const baidu = baiduPushPublicStatus();
  return {
    verification: {
      google: verification.google ?? "",
      bing: verification.bing ?? "",
      baidu: verification.baidu ?? "",
      extras: extrasAsMetaText(verification.extras),
      googleHtml: htmlInputText(verification.googleHtml, "google"),
      baiduHtml: htmlInputText(verification.baiduHtml, "baidu"),
    },
    sitemap,
    submissions: {
      indexNow: {
        ...indexNow,
        lastAcceptedAt: watermarks.indexNowAcceptedAt,
      },
      baidu: {
        ...baidu,
        lastDay: watermarks.baiduDay,
        remain: watermarks.baiduRemain,
        knownCount: watermarks.baiduKnownCount,
      },
      google: {
        supported: false,
        reason: "Google 已停用匿名 sitemap ping，也没有可供本站调用的提交接口。请在 Google Search Console 里手动提交 sitemap，本后台不会把它显示为提交成功。",
      },
    },
  };
}

export async function updateSearchSettings(input: {
  google?: string | null;
  bing?: string | null;
  baidu?: string | null;
  extras?: string | null;
  googleHtml?: string | null;
  baiduHtml?: string | null;
}, actor: string) {
  try {
    const next = parseWebmasterInput(input);
    const before = await loadWebmasterVerification();
    await saveWebmasterVerification(next, actor);
    await audit(actor, "settings.webmaster", "settings:webmaster", null, before, next);
    return searchSettingsOverview();
  } catch (error) {
    if (error instanceof WebmasterInputError) throw error;
    throw error;
  }
}

const SUBMIT_ENGINES = new Set(["indexnow", "baidu"]);

export async function submitSearchIndex(engine: string, actor: string): Promise<AdminSitemapSubmitResult> {
  if (!SUBMIT_ENGINES.has(engine)) {
    throw Object.assign(new Error("只支持明确触发 IndexNow 或百度普通收录 API；Google 请在 Search Console 手动提交"), { statusCode: 400 });
  }
  if (engine === "indexnow") {
    const status = indexNowPublicStatus();
    if (!status.enabled) {
      return {
        engine: "indexnow",
        submitted: false,
        status: status.configured ? "disabled" : "unconfigured",
        message: status.configured
          ? "IndexNow 密钥已在服务器配置，但安全阀 INDEXNOW_SUBMIT_ENABLED 未打开，本次没有向任何地址发送请求。"
          : "未配置 IndexNow 密钥（INDEXNOW_KEY）。本页不会代替你申请或登录必应站长平台。",
        urls: 0,
      };
    }
    const result = await submitIndexNow();
    const submitted = result.status === "sent";
    await audit(actor, "seo.indexnow-submit", "settings:webmaster", null, null, { status: result.status, httpStatus: result.httpStatus, urls: result.urls, more: result.more });
    return {
      engine: "indexnow",
      submitted,
      status: result.status,
      message: submitted
        ? `已向 IndexNow 提交 ${result.urls} 个变更地址${result.more ? "（本批已满，可再次触发继续）" : ""}。`
        : result.status === "empty"
          ? "当前没有尚未告知 IndexNow 的地址变更，没有发送请求。"
          : result.status === "failed"
            ? `IndexNow 返回失败（HTTP ${result.httpStatus ?? "?"}），没有把这次记为提交成功。`
            : "IndexNow 未启用，没有发送请求。",
      urls: result.urls,
      more: result.more,
    };
  }

  const status = baiduPushPublicStatus();
  if (!status.enabled) {
    return {
      engine: "baidu",
      submitted: false,
      status: status.configured ? "disabled" : "unconfigured",
      message: status.configured
        ? "百度推送令牌已在服务器配置，但安全阀 BAIDU_PUSH_ENABLED 未打开，本次没有向任何地址发送请求。"
        : "未配置百度普通收录令牌（BAIDU_PUSH_TOKEN）。本页不会代替你登录或申请百度搜索资源平台。",
      urls: 0,
    };
  }
  const result = await submitBaiduPush();
  const submitted = result.status === "sent";
  await audit(actor, "seo.baidu-push-submit", "settings:webmaster", null, null, { status: result.status, urls: result.urls, more: result.more });
  return {
    engine: "baidu",
    submitted,
    status: result.status,
    message: submitted
      ? `已向百度普通收录 API 提交 ${result.urls} 个新增地址${result.more ? "（仍有剩余，可再次触发）" : ""}。`
      : result.status === "empty"
        ? "没有尚未推送的新地址，没有发送请求。"
        : result.status === "baseline"
          ? "已记录当前站点地图清单作为基线（这些页面请通过 sitemap 让百度发现），本次没有推送 URL。"
          : result.status === "quota"
            ? "今日配额已用完，没有继续发送请求。"
            : "百度推送未启用，没有发送请求。",
    urls: result.urls,
    more: result.more,
  };
}
