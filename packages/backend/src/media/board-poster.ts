// Share posters for short-drama boards, journal issues and drama pages.
// Same visual language as the article poster (1080-wide, teal brand, QR footer).
// Height grows with content so selected fields are not silently dropped.
import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { renderSVG } from "uqr";
import { SITE } from "@aihot/site";
import { config } from "../config.ts";
import { brandMark, exclusiveRender, FALLBACK_FONTS, h, maybeGc, nameMark, renderPngInLock, SITE_HOST, type Node } from "./og.ts";
import { enqueuePosterRender, shouldRenderInProcess, readPosterCache, POSTER_MAX_PAGES } from "./poster-render-job.ts";


export const BOARD_POSTER_TEMPLATE_VERSION = "board-poster-2026-11-24.3";
export const POSTER_WIDTH = 1080;
export const POSTER_MIN_HEIGHT = 1440;
// One image is bounded to 2400px so a phone can save and read it. Journals paginate
// instead of stitching a long strip; continuation pages use a compact header.
export const POSTER_MAX_PAGE_HEIGHT = 2400;
export const POSTER_MAX_STITCH_HEIGHT = 2400;

const INK = "#0e191b";
const ACCENT = "#176b75";
const MUTED = "#66757a";
const BODY = "#3a484c";
const PAD_X = 88;
const PAD_TOP = 84;
const PAD_BOTTOM = 72;
const CONTENT_W = POSTER_WIDTH - PAD_X * 2;
const QR_BLOCK = 272;
const FOOTER_H = 40;
const CHROME_BOTTOM = QR_BLOCK + 16 + FOOTER_H + PAD_BOTTOM;

export type PosterListItem = {
  kicker?: string;
  title: string;
  metrics?: string;
  detail?: string;
};

export type PosterBlock =
  | { type: "banner"; text: string }
  | { type: "para"; label?: string; text: string; emphasis?: boolean }
  | { type: "list"; items: PosterListItem[] };

export type BoardPosterInput = {
  kind: string;
  key: string;
  dataDate: string;
  url: string;
  kicker: string;
  title: string;
  subtitle?: string | null;
  blocks: PosterBlock[];
  note?: string | null;
  qrHint?: string | null;
  coverDataUri?: string | null;
};

function cjkWidth(text: string): number {
  let w = 0;
  for (const ch of text) w += /[\u0000-\u00ff]/.test(ch) ? 0.55 : 1;
  return w;
}

function lineCount(text: string, fontSize: number, width = CONTENT_W): number {
  const per = Math.max(1, width / fontSize);
  let lines = 1;
  let used = 0;
  for (const ch of text.replace(/\r/g, "")) {
    if (ch === "\n") {
      lines += 1;
      used = 0;
      continue;
    }
    const cw = /[\u0000-\u00ff]/.test(ch) ? 0.55 : 1;
    if (used + cw > per && used > 0) {
      lines += 1;
      used = cw;
    } else used += cw;
  }
  return Math.max(1, lines);
}

function blockHeight(block: PosterBlock): number {
  if (block.type === "banner") {
    return 28 + lineCount(block.text, 26, CONTENT_W - 48) * 40 + 28;
  }
  if (block.type === "para") {
    const label = block.label ? 34 + 12 : 0;
    const size = block.emphasis ? 32 : 30;
    const lh = size * 1.6;
    return 28 + label + lineCount(block.text, size) * lh;
  }
  let hgt = 12;
  for (const item of block.items) {
    hgt += 18;
    if (item.kicker) hgt += 34;
    hgt += lineCount(item.title, 32) * 46;
    if (item.metrics) hgt += lineCount(item.metrics, 26) * 38;
    if (item.detail) hgt += 8 + lineCount(item.detail, 28) * 44;
    hgt += 16;
  }
  return hgt;
}

function headerHeight(p: BoardPosterInput, includeCover: boolean): number {
  const titleSize = [...p.title].length > 36 ? 48 : [...p.title].length > 22 ? 54 : 60;
  const titleLines = lineCount(p.title, titleSize);
  const sub = p.subtitle ? 24 + lineCount(p.subtitle, 30) * 48 : 0;
  const cover = includeCover && p.coverDataUri ? 200 : 0;
  return 50 + 28 + 16 + 22 + titleLines * (titleSize * 1.3) + sub + cover + 20;
}

function noteHeight(note?: string | null): number {
  return note ? 20 + lineCount(note, 24) * 36 : 0;
}

export function estimatePosterHeight(p: BoardPosterInput, includeCover = true, minHeight = POSTER_MIN_HEIGHT): number {
  const body = p.blocks.reduce((n, b) => n + blockHeight(b), 0);
  const raw = PAD_TOP + headerHeight(p, includeCover) + body + noteHeight(p.note) + 24 + CHROME_BOTTOM;
  return Math.min(POSTER_MAX_STITCH_HEIGHT, Math.max(minHeight, Math.ceil(raw / 8) * 8));
}

/** Flattened text that must appear on the poster — used by tests so fields cannot vanish. */
export function posterPlainText(p: BoardPosterInput): string {
  const parts = [p.kicker, p.title, p.subtitle ?? "", p.dataDate, p.note ?? "", p.qrHint ?? "", SITE.name, p.url];
  for (const b of p.blocks) {
    if (b.type === "banner" || b.type === "para") {
      if (b.type === "para" && b.label) parts.push(b.label);
      parts.push(b.text);
    } else {
      for (const item of b.items) {
        if (item.kicker) parts.push(item.kicker);
        parts.push(item.title);
        if (item.metrics) parts.push(item.metrics);
        if (item.detail) parts.push(item.detail);
      }
    }
  }
  return parts.filter(Boolean).join("\n");
}

function charWidth(ch: string): number {
  return /[\u0000-\u00ff]/.test(ch) ? 0.55 : 1;
}

function tokenize(text: string): string[] {
  const tokens: string[] = [];
  let ascii = "";
  const flushAscii = () => {
    if (ascii) tokens.push(ascii);
    ascii = "";
  };
  for (const ch of text) {
    if (ch === "\n") {
      flushAscii();
      tokens.push("\n");
    } else if (/[\u0000-\u00ff]/.test(ch)) {
      ascii += ch;
    } else {
      flushAscii();
      tokens.push(ch);
    }
  }
  flushAscii();
  return tokens;
}

function wrapLines(text: string, fontSize: number, width = CONTENT_W): string[] {
  const per = Math.max(1, width / fontSize);
  const lines: string[] = [];
  let cur = "";
  let used = 0;
  const flush = () => {
    if (cur.length) lines.push(cur);
    cur = "";
    used = 0;
  };
  const widthOf = (s: string) => [...s].reduce((n, ch) => n + charWidth(ch), 0);
  for (const token of tokenize(String(text).replace(/\r/g, ""))) {
    if (token === "\n") {
      flush();
      continue;
    }
    const tw = widthOf(token);
    if (used + tw > per && cur) flush();
    if (tw > per && !cur) {
      for (const ch of token) {
        const cw = charWidth(ch);
        if (used + cw > per && cur) flush();
        cur += ch;
        used += cw;
      }
      continue;
    }
    cur += token;
    used += tw;
  }
  flush();
  return lines.length ? lines : [""];
}

function textBlock(style: Record<string, unknown>, text: string, fontSize: number, width = CONTENT_W): Node {
  const lineHeight = (style.lineHeight as number | undefined) ?? 1.6;
  const fontWeight = style.fontWeight ?? 400;
  const color = style.color ?? BODY;
  const lh = lineHeight > 4 ? lineHeight : fontSize * lineHeight;
  const rest = { ...style };
  delete rest.lineHeight;
  delete rest.fontWeight;
  delete rest.color;
  delete rest.fontSize;
  return h(
    "div",
    { display: "flex", flexDirection: "column", width, ...rest },
    wrapLines(text, fontSize, width).map((line) =>
      h("div", { display: "flex", width, height: Math.round(lh), fontSize, fontWeight, color, lineHeight: 1 }, line || " "),
    ),
  );
}

function renderBlocks(blocks: PosterBlock[]): Node[] {
  const out: Node[] = [];
  for (const block of blocks) {
    if (block.type === "banner") {
      out.push(
        h(
          "div",
          {
            display: "flex",
            flexDirection: "column",
            width: CONTENT_W,
            marginTop: 22,
            padding: "20px 24px",
            borderRadius: 20,
            backgroundColor: "rgba(23,107,117,0.10)",
          },
          textBlock({ fontWeight: 700, color: "#0f5a63", lineHeight: 1.55 }, block.text, 26, CONTENT_W - 48),
        ),
      );
      continue;
    }
    if (block.type === "para") {
      out.push(
        h("div", { display: "flex", flexDirection: "column", width: CONTENT_W, marginTop: 28 }, [
          block.label
            ? h("div", { display: "flex", fontSize: 26, fontWeight: 700, color: ACCENT, marginBottom: 10 }, block.label)
            : null,
          textBlock(
            { fontWeight: block.emphasis ? 700 : 400, color: block.emphasis ? INK : BODY, lineHeight: 1.6 },
            block.text,
            block.emphasis ? 32 : 30,
          ),
        ].filter(Boolean)),
      );
      continue;
    }
    out.push(
      h(
        "div",
        { display: "flex", flexDirection: "column", width: CONTENT_W, marginTop: 16 },
        block.items.map((item, i) =>
          h(
            "div",
            {
              display: "flex",
              flexDirection: "column",
              width: CONTENT_W,
              marginTop: i === 0 ? 8 : 18,
              paddingBottom: 16,
              borderBottom: "1px solid rgba(14,25,27,0.08)",
            },
            [
              item.kicker
                ? h("div", { display: "flex", fontSize: 24, fontWeight: 700, color: ACCENT, marginBottom: 6 }, item.kicker)
                : null,
              textBlock({ fontWeight: 700, color: INK, lineHeight: 1.4 }, item.title, 32),
              item.metrics
                ? textBlock({ marginTop: 8, color: MUTED, lineHeight: 1.45 }, item.metrics, 26)
                : null,
              item.detail
                ? textBlock({ marginTop: 10, color: BODY, lineHeight: 1.55 }, item.detail, 28)
                : null,
            ].filter(Boolean),
          ),
        ),
      ),
    );
  }
  return out;
}

async function tree(p: BoardPosterInput, height: number, opts?: { variant?: "full" | "cont"; pageLabel?: string }): Promise<Node> {
  const variant = opts?.variant ?? "full";
  const qr = `data:image/svg+xml;base64,${Buffer.from(renderSVG(p.url, { border: 0, ecc: "M", blackColor: INK, whiteColor: "#ffffff" })).toString("base64")}`;
  const hint = p.qrHint?.trim() || "扫码打开本页，查看完整内容";
  const dateText = opts?.pageLabel ? `${p.dataDate}  ${opts.pageLabel}` : p.dataDate;
  const qrFooter = h(
    "div",
    { display: "flex", alignItems: "center", width: CONTENT_W, padding: "36px 40px", borderRadius: 32, backgroundColor: "#ffffff", boxShadow: "0 1px 2px rgba(14,25,27,0.06), 0 12px 32px rgba(14,25,27,0.07)" },
    [
      h("img", { width: 200, height: 200 }, undefined, { src: qr, width: 200, height: 200 }),
      h("div", { display: "flex", flexDirection: "column", marginLeft: 44, flex: 1 }, [
        h("div", { display: "flex", fontSize: 36, fontWeight: 700, color: INK }, "长按识别二维码"),
        h("div", { display: "flex", marginTop: 14, fontSize: 28, lineHeight: 1.5, color: MUTED }, hint),
        h("div", { display: "flex", marginTop: 22, fontSize: 26, color: ACCENT }, SITE_HOST),
      ]),
    ],
  );
  const brandRow = h("div", { display: "flex", alignItems: "center", justifyContent: "space-between", width: CONTENT_W }, [
    (await brandMark("wordmark.svg", 50)) ?? nameMark(44, INK, ACCENT),
    h("div", { display: "flex", fontSize: 26, color: MUTED }, dateText),
  ]);
  const siteLine = h("div", { display: "flex", justifyContent: "center", marginTop: 40, width: CONTENT_W, fontSize: 24, color: "#98a4a7" }, `${SITE.name} · ${SITE.tagline}`);
  const children = variant === "cont"
    ? [
      brandRow,
      textBlock({ marginTop: 20, fontWeight: 700, color: INK, lineHeight: 1.3 }, oneLineTitle(p.title), 36),
      h("div", { display: "flex", marginTop: 8, fontSize: 24, color: ACCENT }, p.kicker),
      ...renderBlocks(p.blocks),
      p.note ? textBlock({ marginTop: 22, color: MUTED, lineHeight: 1.5 }, p.note, 24) : null,
      h("div", { display: "flex", flex: 1 }),
      qrFooter,
      siteLine,
    ]
    : [
      brandRow,
      h("div", { display: "flex", alignItems: "center", marginTop: 28, width: CONTENT_W }, [
        h("div", { width: 12, height: 12, borderRadius: 999, backgroundColor: ACCENT, marginRight: 16 }),
        h("div", { display: "flex", fontSize: 28, fontWeight: 700, color: ACCENT, letterSpacing: 1 }, p.kicker),
      ]),
      p.coverDataUri
        ? h("img", { width: 160, height: 214, marginTop: 22, borderRadius: 16, objectFit: "cover" }, undefined, { src: p.coverDataUri, width: 160, height: 214 })
        : null,
      textBlock({ marginTop: 22, fontWeight: 700, color: INK, lineHeight: 1.3 }, p.title, [...p.title].length > 36 ? 48 : [...p.title].length > 22 ? 54 : 60),
      p.subtitle ? textBlock({ marginTop: 20, color: BODY, lineHeight: 1.6 }, p.subtitle, 30) : null,
      ...renderBlocks(p.blocks),
      p.note ? textBlock({ marginTop: 22, color: MUTED, lineHeight: 1.5 }, p.note, 24) : null,
      h("div", { display: "flex", flex: 1 }),
      qrFooter,
      siteLine,
    ];
  return h(
    "div",
    {
      width: POSTER_WIDTH,
      height,
      display: "flex",
      flexDirection: "column",
      padding: `${PAD_TOP}px ${PAD_X}px ${PAD_BOTTOM}px`,
      fontFamily: "Noto Sans SC",
      color: INK,
      backgroundColor: "#f5f6f5",
      backgroundImage: "radial-gradient(circle at 100% 0%, rgba(23,107,117,0.16), rgba(245,246,245,0) 52%), radial-gradient(circle at 0% 100%, rgba(44,226,232,0.10), rgba(245,246,245,0) 45%)",
    },
    children.filter(Boolean),
  );
}

function oneLineTitle(text: string): string {
  const line = wrapLines(text, 36, CONTENT_W)[0] ?? "";
  const more = wrapLines(text, 36, CONTENT_W).length > 1;
  return more ? `${line.replace(/…$/, "")}…` : line;
}

function compactHeaderHeight(): number {
  return 50 + 20 + 40 + 24 + 16;
}

function uncappedPageHeight(base: BoardPosterInput, blocks: PosterBlock[], variant: "full" | "cont", includeCover: boolean, includeNote: boolean): number {
  const header = variant === "full" ? headerHeight(base, includeCover) : compactHeaderHeight();
  const body = blocks.reduce((n, b) => n + blockHeight(b), 0);
  const note = includeNote ? noteHeight(base.note) : 0;
  return PAD_TOP + header + body + note + 24 + CHROME_BOTTOM;
}

function pageHeight(base: BoardPosterInput, blocks: PosterBlock[], variant: "full" | "cont", includeCover: boolean, includeNote: boolean, minHeight = 0): number {
  const raw = uncappedPageHeight(base, blocks, variant, includeCover, includeNote);
  return Math.min(POSTER_MAX_PAGE_HEIGHT, Math.max(minHeight, Math.ceil(raw / 8) * 8));
}

function overflows(base: BoardPosterInput, blocks: PosterBlock[], variant: "full" | "cont", includeCover: boolean, includeNote: boolean): boolean {
  return uncappedPageHeight(base, blocks, variant, includeCover, includeNote) > POSTER_MAX_PAGE_HEIGHT;
}

function splitPara(block: Extract<PosterBlock, { type: "para" }>): PosterBlock[] {
  if (blockHeight(block) <= 1200) return [block];
  const size = block.emphasis ? 32 : 30;
  const per = Math.max(8, Math.floor((CONTENT_W / size) * 16));
  const chars = [...block.text];
  const parts: PosterBlock[] = [];
  for (let i = 0; i < chars.length; i += per) {
    const slice = chars.slice(i, i + per).join("");
    parts.push({ type: "para", label: i === 0 ? block.label : `${block.label ?? "续"}（续）`, text: slice, emphasis: block.emphasis });
  }
  return parts;
}

function splitList(block: Extract<PosterBlock, { type: "list" }>): PosterBlock[] {
  if (blockHeight(block) <= 1200) return [block];
  const parts: PosterBlock[] = [];
  let current: PosterListItem[] = [];
  const flush = () => {
    if (!current.length) return;
    parts.push({ type: "list", items: current });
    current = [];
  };
  for (const item of block.items) {
    const trial = { type: "list" as const, items: [...current, item] };
    if (current.length && blockHeight(trial) > 1200) flush();
    if (blockHeight({ type: "list", items: [item] }) > 1200 && item.detail) {
      const chunks = splitPara({ type: "para", text: item.detail });
      chunks.forEach((chunk, i) => {
        if (chunk.type !== "para") return;
        const piece: PosterListItem = i === 0
          ? { ...item, detail: chunk.text }
          : { title: `${item.title}（续）`, detail: chunk.text };
        const again = { type: "list" as const, items: [...current, piece] };
        if (current.length && blockHeight(again) > 1200) flush();
        current.push(piece);
      });
    } else {
      current.push(item);
    }
  }
  flush();
  return parts.length ? parts : [block];
}

function splitUnits(blocks: PosterBlock[]): PosterBlock[] {
  const out: PosterBlock[] = [];
  for (const block of blocks) {
    if (block.type === "para") out.push(...splitPara(block));
    else if (block.type === "list") out.push(...splitList(block));
    else out.push(block);
  }
  return out;
}

export type PlannedPosterPage = {
  page: number;
  pages: number;
  variant: "full" | "cont";
  input: BoardPosterInput;
};

/** Split content first. Continuation pages drop cover, subtitle and already-shown blocks. */
export function planPosterPages(p: BoardPosterInput): PlannedPosterPage[] {
  const units = splitUnits(p.blocks);
  const groups: PosterBlock[][] = [];
  let current: PosterBlock[] = [];
  for (const unit of units) {
    const trial = [...current, unit];
    const first = groups.length === 0;
    if (current.length && overflows(p, trial, first ? "full" : "cont", first && !!p.coverDataUri, false)) {
      groups.push(current);
      current = [unit];
    } else current = trial;
  }
  if (current.length || !groups.length) groups.push(current);
  if (p.note && groups.length) {
    const last = groups[groups.length - 1]!;
    const first = groups.length === 1;
    if (overflows(p, last, first ? "full" : "cont", first && !!p.coverDataUri, true) && last.length > 1) {
      const moved = last.pop()!;
      groups.push([moved]);
    }
  }
  const pages = groups.length;
  return groups.map((blocks, i) => {
    const first = i === 0;
    const last = i === pages - 1;
    return {
      page: i + 1,
      pages,
      variant: first ? "full" as const : "cont" as const,
      input: {
        ...p,
        blocks,
        coverDataUri: first ? p.coverDataUri ?? null : null,
        subtitle: first ? p.subtitle : null,
        note: last ? p.note : null,
      },
    };
  });
}

export function boardPosterCacheName(p: BoardPosterInput): string {
  const etag = createHash("sha256")
    .update(BOARD_POSTER_TEMPLATE_VERSION)
    .update(FALLBACK_FONTS.join())
    .update(JSON.stringify({ ...p, coverDataUri: p.coverDataUri ? "1" : "" }))
    .digest("hex")
    .slice(0, 24);
  const kind = p.kind.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 40) || "board";
  const key = p.key.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80) || "item";
  const date = p.dataDate.replace(/[^0-9-]/g, "").slice(0, 10) || "undated";
  return `board-poster-${kind}-${key}-${date}-${etag}`;
}

export function boardPosterEtag(p: BoardPosterInput): string {
  return boardPosterCacheName(p).slice(-24);
}

export class PosterPageNotFound extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PosterPageNotFound";
  }
}

export type RenderedPosterPage = {
  png: Buffer;
  etag: string;
  page: number;
  pages: number;
  width: number;
  height: number;
  cacheName: string;
};

async function readCached(name: string): Promise<Buffer | null> {
  try {
    return await readFile(path.join(config.dataDir, "ogcache", `${name}.png`));
  } catch {
    return null;
  }
}

async function rasterOnePage(planned: PlannedPosterPage, cacheBase: string, etag: string): Promise<RenderedPosterPage> {
  const { default: sharp } = await import("sharp");
  sharp.cache(false);
  sharp.concurrency(1);
  const cacheName = planned.pages === 1 ? cacheBase : `${cacheBase}-p${planned.page}of${planned.pages}`;
  const cached = await readCached(cacheName);
  if (cached) {
    const meta = await sharp(cached).metadata();
    return { png: cached, etag: `${etag}-p${planned.page}`, page: planned.page, pages: planned.pages, width: POSTER_WIDTH, height: meta.height ?? POSTER_MIN_HEIGHT, cacheName };
  }
  const minHeight = planned.variant === "full" && planned.pages === 1 ? POSTER_MIN_HEIGHT : 0;
  const height = pageHeight(
    planned.input,
    planned.input.blocks,
    planned.variant,
    planned.variant === "full" && !!planned.input.coverDataUri,
    !!planned.input.note,
    minHeight,
  );
  const label = planned.pages > 1 ? `第 ${planned.page}/${planned.pages} 页` : undefined;
  const png = await renderPngInLock(cacheName, { width: POSTER_WIDTH, height }, () => tree(planned.input, height, { variant: planned.variant, pageLabel: label }));
  maybeGc();
  const meta = await sharp(png).metadata();
  return { png, etag: `${etag}-p${planned.page}`, page: planned.page, pages: planned.pages, width: POSTER_WIDTH, height: meta.height ?? height, cacheName };
}

/** In-process raster for the short-lived worker only. */
export async function renderPosterPageInProcess(p: BoardPosterInput, page = 1): Promise<RenderedPosterPage> {
  if (!Number.isInteger(page) || page < 1 || page > POSTER_MAX_PAGES) throw new PosterPageNotFound(`没有第 ${page} 页`);
  const plannedAll = planPosterPages(p);
  const planned = plannedAll[page - 1];
  if (!planned) throw new PosterPageNotFound(`没有第 ${page} 页`);
  const etag = boardPosterEtag(p);
  const cacheBase = boardPosterCacheName(p);
  return exclusiveRender(() => rasterOnePage(planned, cacheBase, etag));
}

/** Render exactly one page. Cache hits stay in the API; cold renders run in a short-lived child that then exits. */
export async function renderPosterPage(p: BoardPosterInput, page = 1, signal?: AbortSignal): Promise<RenderedPosterPage> {
  if (!Number.isInteger(page) || page < 1 || page > POSTER_MAX_PAGES) throw new PosterPageNotFound(`没有第 ${page} 页`);
  const plannedAll = planPosterPages(p);
  const planned = plannedAll[page - 1];
  if (!planned) throw new PosterPageNotFound(`没有第 ${page} 页`);
  const etag = boardPosterEtag(p);
  const cacheBase = boardPosterCacheName(p);
  const cacheName = planned.pages === 1 ? cacheBase : `${cacheBase}-p${planned.page}of${planned.pages}`;
  const cached = await readCached(cacheName);
  if (cached) {
    const { default: sharp } = await import("sharp");
    const meta = await sharp(cached).metadata();
    return { png: cached, etag: `${etag}-p${planned.page}`, page: planned.page, pages: planned.pages, width: POSTER_WIDTH, height: meta.height ?? POSTER_MIN_HEIGHT, cacheName };
  }
  if (shouldRenderInProcess()) return renderPosterPageInProcess(p, page);
  const result = await enqueuePosterRender({ op: "board-page", poster: p, page }, signal);
  const png = await readPosterCache(result.cacheName);
  return {
    png,
    etag: result.etag,
    page: result.page ?? planned.page,
    pages: result.pages ?? planned.pages,
    width: result.width || POSTER_WIDTH,
    height: result.height,
    cacheName: result.cacheName,
  };
}

/** @deprecated Prefer renderPosterPage. Returns page 1 only when the poster spans several pages. */
export async function renderBoardPoster(p: BoardPosterInput): Promise<{ png: Buffer; etag: string; pages: number; height: number }> {
  const one = await renderPosterPage(p, 1);
  return { png: one.png, etag: one.etag, pages: one.pages, height: one.height };
}

export function posterPagePngPath(basePngPath: string, page: number): string {
  if (page <= 1) return basePngPath;
  return basePngPath.replace(/\.png$/i, `.p${page}.png`);
}
