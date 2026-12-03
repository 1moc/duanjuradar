/**
 * Isolated-renderer-only Playwright helper. Imported dynamically when CLUE_RENDERER=true.
 * Launches one Chromium tab in this container. Does not attach to any host/desktop Chrome or CDP.
 */
import { looksLikeChallengePage } from "./clue-discovery.ts";

export interface RenderedPage {
  requestedUrl: string;
  finalUrl: string;
  title: string;
  html: string;
  challenged: boolean;
  error?: string;
}


async function loadChromium() {
  const candidates = [
    "/usr/local/lib/node_modules/playwright/index.js",
    "/usr/local/lib/node_modules/playwright/index.mjs",
    "playwright",
  ];
  let last: unknown;
  for (const id of candidates) {
    try {
      const mod = await import(id) as { chromium?: unknown; default?: { chromium?: unknown } };
      const chromium = mod.chromium ?? mod.default?.chromium;
      if (chromium) return chromium as import("playwright").BrowserType;
    } catch (error) { last = error; }
  }
  try {
    const { createRequire } = await import("node:module");
    const req = createRequire("/usr/local/lib/node_modules/playwright/package.json");
    return req("playwright").chromium as import("playwright").BrowserType;
  } catch (error) {
    last = error;
  }
  throw new Error(`Cannot load playwright in the renderer image: ${last instanceof Error ? last.message : String(last)}`);
}

const STANDARD_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function navigationUrl(raw: string): string {
  try {
    const url = new URL(raw);
    const host = url.hostname.replace(/^www\./, "");
    if (host === "msn.cn" || host === "msn.com" || host.endsWith(".msn.cn") || host.endsWith(".msn.com")) {
      url.hostname = "www.msn.com";
      url.pathname = url.pathname.replace(/(\/zh-cn)+/g, "/zh-cn");
    }
    return url.toString();
  } catch {
    return raw;
  }
}

function isMsnArticlePath(raw: string): boolean {
  return /\/ar-[A-Za-z0-9]+/i.test(raw);
}

export async function renderPublicPages(urls: string[], opts: { timeoutMs: number; intervalMs: number }): Promise<RenderedPage[]> {
  if (process.env.CLUE_RENDERER !== "true") {
    throw new Error("renderPublicPages refused: not in the isolated renderer container");
  }
  const chromium = await loadChromium();
  const browser = await chromium.launch({
    headless: true,
    args: ["--disable-dev-shm-usage", "--disable-gpu", "--no-sandbox", "--disable-setuid-sandbox"],
  });
  const out: RenderedPage[] = [];
  try {
    const context = await browser.newContext({
      userAgent: STANDARD_UA,
      locale: "zh-CN",
      extraHTTPHeaders: { "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.5" },
      viewport: { width: 1280, height: 720 },
      serviceWorkers: "block",
    });
    const page = await context.newPage();
    page.setDefaultTimeout(opts.timeoutMs);
    let first = true;
    for (const url of urls) {
      if (!first) await new Promise((r) => setTimeout(r, opts.intervalMs));
      first = false;
      const target = navigationUrl(url);
      try {
        await page.goto("about:blank", { waitUntil: "domcontentloaded", timeout: 5000 }).catch(() => undefined);
        let response = await page.goto(target, { waitUntil: "domcontentloaded", timeout: opts.timeoutMs }).catch(async (error) => {
          const message = error instanceof Error ? error.message : String(error);
          if (!/ERR_ABORTED|net::ERR_/i.test(message)) throw error;
          await page.goto("about:blank", { waitUntil: "domcontentloaded", timeout: 5000 }).catch(() => undefined);
          return page.goto(target, { waitUntil: "domcontentloaded", timeout: opts.timeoutMs });
        });
        if (response && [401, 403, 429, 451].includes(response.status())) {
          const html = await page.content();
          out.push({ requestedUrl: url, finalUrl: page.url(), title: await page.title(), html, challenged: true, error: `http-${response.status()}-access-control` });
          break;
        }
        const articlePage = isMsnArticlePath(target);
        let ready = true;
        if (articlePage) {
          ready = Boolean(await page.waitForSelector("h1, article, time, [datetime]", { timeout: Math.min(12_000, Math.max(opts.timeoutMs, 12_000)) }).catch(() => null));
        } else {
          // Do not treat a generic early h1 as ready: channel chrome appears before topic cards hydrate.
          const card = await page.waitForSelector('a[href*="/ar-"]', { timeout: Math.max(opts.timeoutMs, 20_000) }).catch(() => null);
          ready = Boolean(card);
          if (card) {
            await page.evaluate(() => { try { (globalThis as unknown as { scrollBy(x: number, y: number): void }).scrollBy(0, 900); } catch { /* ignore */ } });
            await new Promise((r) => setTimeout(r, 1500));
          }
        }
        const extracted = await page.evaluate(() => {
          type NodeListLike<T> = ArrayLike<T> & { forEach(fn: (el: T) => void): void };
          type El = {
            href?: string;
            innerText?: string;
            textContent?: string | null;
            shadowRoot: El | null;
            getAttribute(name: string): string | null;
            querySelectorAll(selector: string): NodeListLike<El>;
          };
          const items: Array<{ href: string; text: string }> = [];
          const seen = new Set<string>();
          const walk = (root: El) => {
            root.querySelectorAll("a[href]").forEach((a) => {
              const href = a.href || a.getAttribute("href") || "";
              if (!href || seen.has(href) || !/\/ar-[A-Za-z0-9]+/i.test(href)) return;
              seen.add(href);
              items.push({ href, text: (a.innerText || a.getAttribute("aria-label") || a.getAttribute("title") || "").replace(/\s+/g, " ").trim() });
            });
            root.querySelectorAll("*").forEach((node) => {
              if (node.shadowRoot) walk(node.shadowRoot);
            });
          };
          const document = (globalThis as unknown as { document: El }).document;
          walk(document);
          const h1 = Array.from(document.querySelectorAll("h1")).map((el) => (el.textContent || "").replace(/\s+/g, " ").trim()).filter(Boolean);
          return { items, h1, arCount: items.length };
        }).catch(() => ({ items: [], h1: [], arCount: 0 }));
        let html = await page.content();
        if (extracted.items.length) {
          const block = extracted.items
            .map((i) => `<a href="${i.href.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">${(i.text || i.href).replace(/</g, "&lt;")}</a>`)
            .join("\n");
          const marker = `<div id="radar-extracted-links" data-ar-count="${extracted.arCount}" data-h1="${(extracted.h1[0] || "").replace(/"/g, "")}">${block}</div>`;
          html = html.includes("</body>") ? html.replace("</body>", `${marker}</body>`) : html + marker;
        }
        const challenged = looksLikeChallengePage(html) || /just a moment|attention required|security verification|访问验证|人机验证/i.test(html.slice(0, 20_000));
        out.push({
          requestedUrl: url,
          finalUrl: page.url(),
          title: await page.title(),
          html,
          challenged,
          error: ready ? undefined : (articlePage ? "article-body-not-seen-before-timeout" : "topic-cards-not-seen-before-timeout"),
        });
        if (challenged) break;
      } catch (error) {
        out.push({
          requestedUrl: url,
          finalUrl: url,
          title: "",
          html: "",
          challenged: false,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  } finally {
    await browser.close().catch(() => undefined);
  }
  return out;
}
