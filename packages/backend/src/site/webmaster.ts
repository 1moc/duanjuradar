// Webmaster verification and sitemap status for public pages and the admin search-settings page.
// Verification values come from settings (webmaster.verification), overlaid on SITE.siteVerification.
// Only allowlisted meta names and tokens are stored; scripts and arbitrary HTML are rejected.
import { SITE } from "@aihot/site";
import { sql } from "../db.ts";
import { config } from "../config.ts";
import { siteUrl } from "../publication/links.ts";
import { loadSitemap } from "../publication/sitemap.ts";

export const WEBMASTER_KEY = "webmaster.verification";

export const VERIFICATION_ENGINES = ["google", "bing", "baidu"] as const;
export type VerificationEngine = (typeof VERIFICATION_ENGINES)[number];

export const ENGINE_META: Record<VerificationEngine, string> = {
  google: "google-site-verification",
  bing: "msvalidate.01",
  baidu: "baidu-site-verification",
};

/** Extra platforms accepted only when the admin pastes a complete meta tag with this name. */
export const EXTRA_META_NAMES: Record<string, string> = {
  "360-site-verification": "360 搜索",
  sogou_site_verification: "搜狗",
  "shenma-site-verification": "神马",
  "bytedance-verification-code": "头条 / 字节",
  "yandex-verification": "Yandex",
};

const META_TO_ENGINE = new Map<string, VerificationEngine>(
  (Object.entries(ENGINE_META) as Array<[VerificationEngine, string]>).map(([engine, name]) => [name, engine]),
);

const TOKEN = /^[A-Za-z0-9_.=/+-]{6,128}$/;
const GOOGLE_FILE = /^google[a-z0-9]+\.html$/i;
const BAIDU_FILE = /^baidu_verify_[a-z0-9-]+\.html$/i;
export const VERIFICATION_FILE = /^(google[a-z0-9]+\.html|baidu_verify_[a-z0-9-]+\.html)$/i;

export interface HtmlVerification {
  filename: string;
  token: string;
}

export interface WebmasterVerification {
  google: string | null;
  bing: string | null;
  baidu: string | null;
  extras: Record<string, string>;
  googleHtml: HtmlVerification | null;
  baiduHtml: HtmlVerification | null;
}

const EMPTY: WebmasterVerification = { google: null, bing: null, baidu: null, extras: {}, googleHtml: null, baiduHtml: null };

export class WebmasterInputError extends Error {
  statusCode = 400;
  constructor(message: string) {
    super(message);
    this.name = "WebmasterInputError";
  }
}

function rejectUnsafe(raw: string) {
  if (/<\s*script\b|javascript:|(?:^|[\s"'<])on[a-z]+\s*=|data:\s*text\/html|expression\s*\(/i.test(raw)) {
    throw new WebmasterInputError("验证代码不能包含脚本、事件处理或任意 HTML");
  }
}

function normalizeToken(value: string): string {
  const token = value.trim();
  if (!TOKEN.test(token)) throw new WebmasterInputError("验证码格式不正确：只接受平台给出的字母、数字和少量符号，长度 6–128");
  return token;
}

/** Pull name + content out of a single meta tag; attribute order may vary. */
function parseMetaTag(raw: string): { name: string; content: string } | null {
  const tag = raw.trim();
  if (!/^<meta\b/i.test(tag) || !/>$/.test(tag)) return null;
  rejectUnsafe(tag);
  if (/<(?!meta\b)/i.test(tag.replace(/^<meta\b[^>]*>$/i, ""))) return null;
  const name = /\b(?:name|property)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.trim();
  const content = /\bcontent\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.trim();
  if (!name || !content) throw new WebmasterInputError("无法从 meta 标签里读出 name 和 content");
  return { name, content: normalizeToken(content) };
}

function parseOptionalToken(raw: string, expectedName?: string): string | null {
  const text = raw.trim();
  if (!text) return null;
  rejectUnsafe(text);
  const meta = parseMetaTag(text);
  if (meta) {
    if (expectedName && meta.name !== expectedName) {
      throw new WebmasterInputError(`请填写 ${expectedName} 的验证标签，当前是 ${meta.name}`);
    }
    return meta.content;
  }
  if (/<[^>]+>/.test(text)) throw new WebmasterInputError("只接受平台给的 meta 标签，或单独的验证码，不接受其他 HTML");
  return normalizeToken(text);
}

function parseHtmlFile(raw: string, kind: "google" | "baidu"): HtmlVerification | null {
  const text = raw.trim();
  if (!text) return null;
  rejectUnsafe(text);
  const fileRe = kind === "google" ? GOOGLE_FILE : BAIDU_FILE;
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);

  let filename: string | null = null;
  let token: string | null = null;

  for (const line of lines) {
    if (fileRe.test(line) || fileRe.test(line.replace(/^\//, ""))) {
      filename = line.replace(/^\//, "");
      continue;
    }
    const googleLine = /google-site-verification\s*:\s*([A-Za-z0-9_.=/+-]{6,128})/i.exec(line);
    if (kind === "google" && googleLine) {
      token = normalizeToken(googleLine[1]!);
      continue;
    }
    const baiduLine = /baidu_verify_([A-Za-z0-9-]{6,80})/i.exec(line);
    if (kind === "baidu" && baiduLine && !fileRe.test(line)) {
      token = normalizeToken(baiduLine[1]!);
      continue;
    }
    const meta = parseMetaTag(line);
    if (meta) {
      token = meta.content;
      continue;
    }
    if (TOKEN.test(line) && !fileRe.test(line)) {
      token = normalizeToken(line);
      continue;
    }
    if (/<[^>]+>/.test(line)) continue;
    throw new WebmasterInputError(kind === "google"
      ? "HTML 验证文件请粘贴官方文件名（google….html）和文件内容（google-site-verification: …）"
      : "HTML 验证文件请粘贴官方文件名（baidu_verify_….html）或验证码");
  }

  if (!token && !filename) return null;
  if (kind === "google") {
    if (!token) throw new WebmasterInputError("请同时提供 Google HTML 验证文件的内容（google-site-verification: …）");
    if (!filename) filename = `google${token.replace(/[^a-z0-9]/gi, "").slice(0, 16).toLowerCase() || "site"}.html`;
    if (!GOOGLE_FILE.test(filename)) throw new WebmasterInputError("Google HTML 验证文件名必须是 google 开头、.html 结尾的官方文件名");
    return { filename: filename.toLowerCase(), token };
  }
  if (!filename) {
    if (!token) return null;
    filename = `baidu_verify_${token}.html`;
  }
  if (!BAIDU_FILE.test(filename)) throw new WebmasterInputError("百度 HTML 验证文件名必须是 baidu_verify_ 开头、.html 结尾的官方文件名");
  const fromName = /^baidu_verify_([A-Za-z0-9-]+)\.html$/i.exec(filename)?.[1] ?? token;
  if (!fromName) throw new WebmasterInputError("无法从百度验证文件名里读出验证码");
  return { filename, token: normalizeToken(token ?? fromName) };
}

function parseExtras(raw: string): Record<string, string> {
  const text = raw.trim();
  if (!text) return {};
  rejectUnsafe(text);
  const tags = text.match(/<meta\b[^>]*>/gi) ?? (parseMetaTag(text) ? [text] : []);
  if (!tags.length) throw new WebmasterInputError("其他验证请粘贴完整的 meta 标签，例如 <meta name=\"360-site-verification\" content=\"…\">");
  const extras: Record<string, string> = {};
  for (const tag of tags) {
    const meta = parseMetaTag(tag);
    if (!meta) throw new WebmasterInputError("其他验证里有无法识别的标签");
    if (META_TO_ENGINE.has(meta.name)) {
      throw new WebmasterInputError(`${meta.name} 请填到对应平台的输入框，不要放在「其他验证」里`);
    }
    if (!EXTRA_META_NAMES[meta.name]) {
      throw new WebmasterInputError(`不支持的 meta 名「${meta.name}」。目前还接受：${Object.keys(EXTRA_META_NAMES).join("、")}`);
    }
    extras[meta.name] = meta.content;
  }
  return extras;
}

export function parseWebmasterInput(input: {
  google?: string | null;
  bing?: string | null;
  baidu?: string | null;
  extras?: string | null;
  googleHtml?: string | null;
  baiduHtml?: string | null;
}): WebmasterVerification {
  return {
    google: parseOptionalToken(String(input.google ?? ""), ENGINE_META.google),
    bing: parseOptionalToken(String(input.bing ?? ""), ENGINE_META.bing),
    baidu: parseOptionalToken(String(input.baidu ?? ""), ENGINE_META.baidu),
    extras: parseExtras(String(input.extras ?? "")),
    googleHtml: parseHtmlFile(String(input.googleHtml ?? ""), "google"),
    baiduHtml: parseHtmlFile(String(input.baiduHtml ?? ""), "baidu"),
  };
}

function asVerification(value: unknown): WebmasterVerification {
  if (!value || typeof value !== "object") return { ...EMPTY, extras: {} };
  const v = value as Partial<WebmasterVerification>;
  const extras = v.extras && typeof v.extras === "object" ? Object.fromEntries(
    Object.entries(v.extras).filter(([name, content]) => EXTRA_META_NAMES[name] && typeof content === "string" && TOKEN.test(content)),
  ) : {};
  const html = (slot: unknown, re: RegExp): HtmlVerification | null => {
    if (!slot || typeof slot !== "object") return null;
    const s = slot as HtmlVerification;
    return typeof s.filename === "string" && re.test(s.filename) && typeof s.token === "string" && TOKEN.test(s.token)
      ? { filename: s.filename, token: s.token }
      : null;
  };
  const token = (raw: unknown) => typeof raw === "string" && TOKEN.test(raw) ? raw : null;
  return {
    google: token(v.google),
    bing: token(v.bing),
    baidu: token(v.baidu),
    extras,
    googleHtml: html(v.googleHtml, GOOGLE_FILE),
    baiduHtml: html(v.baiduHtml, BAIDU_FILE),
  };
}

export async function loadWebmasterVerification(): Promise<WebmasterVerification> {
  const [row] = await sql<{ value: unknown }[]>`SELECT value FROM settings WHERE key = ${WEBMASTER_KEY}`;
  return asVerification(row?.value);
}

/** Meta name → content for the document head: pack defaults, then admin overlays. */
export async function loadSiteVerificationTags(): Promise<Record<string, string>> {
  const stored = await loadWebmasterVerification();
  const tags: Record<string, string> = {};
  for (const [name, content] of Object.entries(SITE.siteVerification ?? {})) {
    if (typeof content === "string" && TOKEN.test(content) && /^[A-Za-z0-9._:-]{3,80}$/.test(name)) {
      tags[name] = content;
    }
  }
  if (stored.google) tags[ENGINE_META.google] = stored.google;
  if (stored.bing) tags[ENGINE_META.bing] = stored.bing;
  if (stored.baidu) tags[ENGINE_META.baidu] = stored.baidu;
  for (const [name, content] of Object.entries(stored.extras)) tags[name] = content;
  return tags;
}

export function verificationFileBody(file: HtmlVerification, kind: "google" | "baidu"): string {
  if (kind === "google") return `google-site-verification: ${file.token}\n`;
  // Baidu's downloadable file is a tiny HTML document whose name is the proof; keep it script-free.
  return `<html><head><meta charset="utf-8"><title>baidu</title></head><body>baidu_verify_${file.token}</body></html>\n`;
}

export async function loadVerificationFile(filename: string): Promise<string | null> {
  if (!VERIFICATION_FILE.test(filename)) return null;
  const stored = await loadWebmasterVerification();
  if (stored.googleHtml && stored.googleHtml.filename.toLowerCase() === filename.toLowerCase()) {
    return verificationFileBody(stored.googleHtml, "google");
  }
  if (stored.baiduHtml && stored.baiduHtml.filename === filename) {
    return verificationFileBody(stored.baiduHtml, "baidu");
  }
  return null;
}

export async function saveWebmasterVerification(next: WebmasterVerification, actor: string): Promise<WebmasterVerification> {
  await sql`INSERT INTO settings (key, value, updated_by) VALUES (${WEBMASTER_KEY}, ${sql.json(next as never)}, ${actor})
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()`;
  return next;
}

export function extrasAsMetaText(extras: Record<string, string>): string {
  return Object.entries(extras).map(([name, content]) => `<meta name="${name}" content="${content}">`).join("\n");
}

export function htmlInputText(file: HtmlVerification | null, kind: "google" | "baidu"): string {
  if (!file) return "";
  if (kind === "google") return `${file.filename}\ngoogle-site-verification: ${file.token}`;
  return file.filename;
}

export interface SitemapStatus {
  indexUrl: string;
  robotsUrl: string;
  status: "ok" | "unavailable";
  expiresAt: string | null;
  files: Array<{ path: string; bytes: number }>;
  error?: string;
}

export async function sitemapStatus(): Promise<SitemapStatus> {
  const indexUrl = siteUrl("/sitemap.xml");
  const robotsUrl = siteUrl("/robots.txt");
  try {
    const doc = await loadSitemap();
    const files = Object.entries(doc.files).map(([name, xml]) => ({
      path: name === "sitemap.xml" ? "/sitemap.xml" : `/sitemaps/${name}`,
      bytes: Buffer.byteLength(xml),
    }));
    return { indexUrl, robotsUrl, status: "ok", expiresAt: new Date(doc.expiresAt).toISOString(), files };
  } catch {
    return { indexUrl, robotsUrl, status: "unavailable", expiresAt: null, files: [], error: "站点地图暂时无法生成，请稍后重试" };
  }
}

export function indexNowPublicStatus() {
  const key = config.indexNowKey;
  return {
    enabled: Boolean(config.indexNowSubmitEnabled && key),
    configured: Boolean(key),
    keyFile: key ? `/${key}.txt` : null,
  };
}

export function baiduPushPublicStatus() {
  return {
    enabled: Boolean(config.baiduPushEnabled && config.baiduPushToken),
    configured: Boolean(config.baiduPushToken),
  };
}

export async function loadPushWatermarks(): Promise<{
  indexNowAcceptedAt: string | null;
  baiduDay: string | null;
  baiduRemain: number | null;
  baiduKnownCount: number | null;
}> {
  const rows = await sql<{ key: string; value: Record<string, unknown> }[]>`
    SELECT key, value FROM settings WHERE key IN ('indexnow.watermark', 'baidu-push.state')`;
  const map = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  const indexNow = map["indexnow.watermark"];
  const baidu = map["baidu-push.state"];
  return {
    indexNowAcceptedAt: typeof indexNow?.acceptedAt === "string" ? indexNow.acceptedAt : null,
    baiduDay: typeof baidu?.day === "string" && baidu.day ? baidu.day : null,
    baiduRemain: typeof baidu?.remain === "number" ? baidu.remain : null,
    baiduKnownCount: Array.isArray(baidu?.known) ? baidu.known.length : null,
  };
}
