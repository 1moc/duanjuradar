/**
 * Parse a JS-rendered MSN topic or article page already fetched by the isolated renderer.
 * Distinguishes article-shaped URLs from homepages, and MSN aggregator URLs from publisher deep links.
 * Does not launch a browser and does not call unpublished APIs.
 */
import * as cheerio from "cheerio";
import { parseLooseDate } from "./dates.ts";
import {
  isAggregatorHost,
  isHomepageOrHub,
  isPlatformOrVendorUrl,
  isPublisherDeepLink,
  normalizeArticleUrl,
  type ClueRecord,
  type ClueStatus,
  type TimeReliability,
} from "./clue-discovery.ts";

const RELATIVE_TIME = /^(?:刚刚|昨天|前天|今天(?:\s*\d{1,2}:\d{2})?|\d{1,3}\s*(?:秒|分钟|分|小时|天)前)$/;
const MSN_ARTICLE = /\/ar-[A-Za-z0-9]+(?:\/)?(?:$|\?)/i;
const ORIGINAL_HINT = /原文|阅读原文|查看原文|访问|来源|打开原文|前往/;

export function isMsnArticleUrl(raw: string | null | undefined): boolean {
  const normalized = normalizeArticleUrl(raw);
  if (!normalized) return false;
  try {
    const url = new URL(normalized);
    const host = url.hostname.replace(/^www\./, "");
    if (!(host === "msn.cn" || host === "msn.com" || host.endsWith(".msn.cn") || host.endsWith(".msn.com"))) return false;
    return MSN_ARTICLE.test(url.pathname) || /\/(news|entertainment|money|lifestyle|sports|travel)\/[^/]+\/.+/.test(url.pathname);
  } catch {
    return false;
  }
}

/** Article-shaped (not a hub/home), which is not the same as a verified independent publisher. */
export function isArticleShapedUrl(raw: string | null | undefined): boolean {
  if (isMsnArticleUrl(raw)) return true;
  if (isPublisherDeepLink(raw)) return true;
  const normalized = normalizeArticleUrl(raw);
  if (!normalized || isHomepageOrHub(normalized)) return false;
  try {
    const url = new URL(normalized);
    const host = url.hostname.replace(/^www\./, "");
    // 百家号 /s?id= is an article URL, not a homepage; identity/date still need verification and it is not an independent publisher.
    if (host.endsWith("baijiahao.baidu.com") && url.pathname.startsWith("/s") && url.searchParams.has("id")) return true;
    if ((url.pathname.replace(/\/+$/, "") || "/").length > 1 && url.pathname.split("/").filter(Boolean).length >= 1 && url.searchParams.size > 0) {
      return !isHomepageOrHub(normalized);
    }
  } catch {
    return false;
  }
  return false;
}

export function titleLooksSame(a: string, b: string): boolean {
  const norm = (s: string) => s.replace(/\s+/g, "").replace(/[|｜·•、，。！？!?,.]+/g, "").toLowerCase();
  const left = norm(a);
  const right = norm(b);
  if (!left || !right) return false;
  if (left === right) return true;
  return left.includes(right) || right.includes(left) || (left.length >= 8 && right.length >= 8 && (left.startsWith(right.slice(0, 8)) || right.startsWith(left.slice(0, 8))));
}

function textOf($: cheerio.CheerioAPI, el: cheerio.Cheerio<any>): string {
  return $(el).text().replace(/\s+/g, " ").trim();
}

function nearbyMeta($: cheerio.CheerioAPI, anchor: cheerio.Cheerio<any>): { sourceName: string | null; listTimeRaw: string | null; summary: string | null } {
  const root = anchor.closest("article, li, [class*='card'], [class*='Card'], [class*='item'], [class*='river'], [data-t], section") ;
  const scope = root.length ? root.first() : anchor.parent();
  const blob = textOf($, scope);
  const time = blob.match(/(刚刚|昨天|前天|今天(?:\s*\d{1,2}:\d{2})?|\d{1,3}\s*(?:秒|分钟|分|小时|天)前|\d{4}[-/年]\d{1,2}[-/月]\d{1,2}日?(?:\s*\d{1,2}:\d{2})?)/);
  const source = blob.match(/(?:来源[:：]\s*)?([\u4e00-\u9fffA-Za-z0-9·]{2,20})\s*(?:on\s+MSN)?/i);
  const summary = scope.find("p, [class*='abstract'], [class*='summary'], [class*='desc']").first().text().replace(/\s+/g, " ").trim() || null;
  return {
    sourceName: source?.[1] && !/小时前|分钟前|刚刚|昨天/.test(source[1]) ? source[1]!.replace(/on\s+MSN/i, "").trim() : null,
    listTimeRaw: time?.[1] ?? null,
    summary: summary && summary.length > 8 ? summary.slice(0, 180) : null,
  };
}

export function parseMsnRenderedTopic(html: string, topicUrl?: string): ClueRecord[] {
  const $ = cheerio.load(html);
  const out: ClueRecord[] = [];
  const seen = new Set<string>();
  const anchors = $("a[href]").toArray();
  for (const node of anchors) {
    const el = $(node);
    const href = el.attr("href");
    if (!href) continue;
    let absolute = href;
    try { absolute = new URL(href, topicUrl || "https://www.msn.cn/").toString(); } catch { continue; }
    if (isPlatformOrVendorUrl(absolute)) continue;
    if (!isMsnArticleUrl(absolute) && !isPublisherDeepLink(absolute)) continue;
    if (isHomepageOrHub(absolute) && !isMsnArticleUrl(absolute)) continue;
    const listed = normalizeArticleUrl(absolute);
    if (!listed || seen.has(listed)) continue;
    let title = (el.attr("title") || el.attr("aria-label") || textOf($, el) || el.find("h1,h2,h3,h4,[class*='title']").first().text()).replace(/\s+/g, " ").trim();
    if (!title || title.length < 6) continue;
    if (/^(广告|advertisement|msn|更多|查看更多)$/i.test(title)) continue;
    if (/^https?:\/\//i.test(title)) continue;
    seen.add(listed);
    const meta = nearbyMeta($, el);
    const publisher = isPublisherDeepLink(listed) ? listed : null;
    const aggregator = isAggregatorHost(listed) || isMsnArticleUrl(listed) ? listed : topicUrl ?? null;
    const originalUrl = publisher ?? listed;
    const absoluteTime = meta.listTimeRaw && !RELATIVE_TIME.test(meta.listTimeRaw) ? parseLooseDate(meta.listTimeRaw, "+08:00") : null;
    let status: ClueStatus = "pending";
    let statusReason = "awaiting publisher verification";
    if (isHomepageOrHub(originalUrl) && !isMsnArticleUrl(originalUrl)) {
      status = "rejected";
      statusReason = "homepage-or-hub-not-article";
    } else if (publisher) {
      status = "pending";
      statusReason = "publisher-deep-link-pending-verification";
    } else if (isMsnArticleUrl(listed)) {
      status = "pending";
      statusReason = "msn-article-without-publisher-deep-link";
    } else if (isArticleShapedUrl(listed) && !isPublisherDeepLink(listed)) {
      status = "pending";
      statusReason = "article-shaped-publisher-identity-or-date-unverified";
    } else {
      status = "pending";
      statusReason = "unconfirmed-publisher-deep-link";
    }
    const timeReliability: TimeReliability = absoluteTime ? "absolute" : meta.listTimeRaw && RELATIVE_TIME.test(meta.listTimeRaw) ? "relative-only" : "unknown";
    out.push({
      title,
      sourceName: meta.sourceName,
      listTimeRaw: meta.listTimeRaw,
      publishedAt: absoluteTime ? absoluteTime.toISOString() : null,
      timeReliability,
      originalUrl,
      canonicalUrl: null,
      dedupKey: originalUrl,
      aggregatorUrl: aggregator,
      discoveredFrom: "msn-live-render",
      status,
      statusReason,
      summary: meta.summary,
      evidence: {
        topicUrl: topicUrl ?? null,
        listedUrl: listed,
        usedRelativeTimeAsAbsolute: "false",
        articleShaped: isArticleShapedUrl(originalUrl) ? "true" : "false",
      },
    });
  }
  return out;
}

export function extractPublisherCandidatesFromMsnArticle(html: string, pageUrl: string): {
  canonicalUrl: string | null;
  publisherDeepLinks: string[];
  publisherHomepages: string[];
  hinted: string[];
} {
  const $ = cheerio.load(html);
  const canonicalRaw = $('link[rel="canonical"]').attr("href") || $('meta[property="og:url"]').attr("content") || null;
  const canonicalUrl = canonicalRaw ? normalizeArticleUrl(new URL(canonicalRaw, pageUrl).toString()) : normalizeArticleUrl(pageUrl);
  const publisherDeepLinks: string[] = [];
  const publisherHomepages: string[] = [];
  const hinted: string[] = [];
  const seen = new Set<string>();
  $("a[href]").each((_, node) => {
    const el = $(node);
    const href = el.attr("href");
    if (!href) return;
    let absolute: string;
    try { absolute = new URL(href, pageUrl).toString(); } catch { return; }
    const normalized = normalizeArticleUrl(absolute);
    if (!normalized || seen.has(normalized)) return;
    if (isAggregatorHost(normalized) || isMsnArticleUrl(normalized) || isPlatformOrVendorUrl(normalized)) return;
    seen.add(normalized);
    const label = (el.text() || el.attr("title") || "").replace(/\s+/g, " ").trim();
    if (ORIGINAL_HINT.test(label) || ORIGINAL_HINT.test(href)) hinted.push(normalized);
    if (isPublisherDeepLink(normalized)) publisherDeepLinks.push(normalized);
    else if (isHomepageOrHub(normalized)) publisherHomepages.push(normalized);
    else if (isArticleShapedUrl(normalized)) publisherDeepLinks.push(normalized);
  });
  if (canonicalUrl && isPublisherDeepLink(canonicalUrl) && !publisherDeepLinks.includes(canonicalUrl)) {
    publisherDeepLinks.unshift(canonicalUrl);
  }
  return { canonicalUrl, publisherDeepLinks, publisherHomepages, hinted };
}

export function pickPublisherDeepLink(found: ReturnType<typeof extractPublisherCandidatesFromMsnArticle>): string | null {
  const hintedDeep = found.hinted.find((u) => found.publisherDeepLinks.includes(u) || isPublisherDeepLink(u));
  if (hintedDeep && isPublisherDeepLink(hintedDeep)) return hintedDeep;
  return found.publisherDeepLinks[0] ?? null;
}

export function applyMsnArticlePublisher(clue: ClueRecord, found: ReturnType<typeof extractPublisherCandidatesFromMsnArticle>): ClueRecord {
  const deep = pickPublisherDeepLink(found);
  if (deep) {
    return {
      ...clue,
      originalUrl: deep,
      canonicalUrl: found.canonicalUrl && isPublisherDeepLink(found.canonicalUrl) ? found.canonicalUrl : deep,
      dedupKey: deep,
      status: "pending",
      statusReason: "publisher-deep-link-pending-verification",
      evidence: {
        ...clue.evidence,
        msnArticleUrl: clue.aggregatorUrl ?? clue.originalUrl,
        extractedPublisherUrl: deep,
        publisherHomepages: found.publisherHomepages.join(",") || null,
      },
    };
  }
  const home = found.hinted.find((u) => isHomepageOrHub(u)) ?? found.publisherHomepages[0] ?? null;
  return {
    ...clue,
    status: "pending",
    statusReason: home ? "publisher-homepage-only-no-article-deep-link" : "msn-article-without-publisher-deep-link",
    evidence: {
      ...clue.evidence,
      msnArticleUrl: clue.aggregatorUrl ?? clue.originalUrl,
      publisherHomepages: found.publisherHomepages.join(",") || null,
      homepageCandidate: home,
    },
  };
}

export function findSameTitleDeepLink(html: string, pageUrl: string, title: string, homepageOrigin: string): string | null {
  const $ = cheerio.load(html);
  const origin = new URL(homepageOrigin).origin;
  for (const node of $("a[href]").toArray()) {
    const el = $(node);
    const href = el.attr("href");
    if (!href) continue;
    let absolute: string;
    try { absolute = new URL(href, pageUrl).toString(); } catch { continue; }
    if (new URL(absolute).origin !== origin) continue;
    if (!isPublisherDeepLink(absolute)) continue;
    const label = (el.attr("title") || el.text() || "").replace(/\s+/g, " ").trim();
    if (titleLooksSame(title, label) || titleLooksSame(title, decodeURIComponent(new URL(absolute).pathname))) {
      return normalizeArticleUrl(absolute);
    }
  }
  return null;
}
