import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { zipSync } from "fflate";
import { planPosterPages, posterPagePngPath, renderPosterPage, PosterPageNotFound, POSTER_WIDTH } from "@aihot/backend/media/board-poster";
import { maybeGc } from "@aihot/backend/media/og";
import { POSTER_MAX_PAGES, PosterRenderBusy, PosterRenderFailed } from "@aihot/backend/media/poster-render-job";
import { buildSharePoster, PosterNotFound, type PosterKind } from "./share-poster.ts";

const POSTER_CACHE = "public, max-age=300, s-maxage=3600, must-revalidate";
const POSTER_TIMEOUT_MS = 50_000;
const ZIP_TIMEOUT_MS = 90_000;

type ParsedFile = { id: string; kind: "png" | "json" | "zip"; page: number };

function parseFile(file: string): ParsedFile | null {
  const raw = decodeURIComponent(file);
  const m = raw.match(/^(?<id>.+?)(?:\.p(?<page>\d+))?\.(?<ext>png|json|zip)$/i);
  if (!m?.groups?.id || !m.groups.ext) return null;
  const ext = m.groups.ext.toLowerCase() as ParsedFile["kind"];
  const page = m.groups.page ? Number(m.groups.page) : 1;
  if (!Number.isInteger(page) || page < 1 || page > POSTER_MAX_PAGES) return null;
  if ((ext === "json" || ext === "zip") && m.groups.page) return null;
  return { id: m.groups.id, kind: ext, page };
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label)), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (err) => { clearTimeout(timer); reject(err); },
    );
  });
}

function notFound(reply: FastifyReply) {
  return reply.code(404).header("Cache-Control", "public, max-age=300").type("text/plain; charset=utf-8").send("Not found");
}

function fail(reply: FastifyReply) {
  return reply.code(503).header("Cache-Control", "no-store").type("text/plain; charset=utf-8").send("海报生成失败，请稍后再试");
}

function pngUrl(req: FastifyRequest, fileBase: string, page: number): string {
  const path = posterPagePngPath(`/og/boards/${fileBase}.png`, page);
  return path;
}

async function send(req: FastifyRequest, reply: FastifyReply, kind: PosterKind, parsed: ParsedFile, fileBase: string) {
  try {
    const poster = await withTimeout(buildSharePoster(kind, parsed.id), POSTER_TIMEOUT_MS, "海报准备超时");
    if (parsed.kind === "json") {
      const planned = planPosterPages(poster);
      if (planned.length > POSTER_MAX_PAGES) throw new PosterRenderFailed();
      const body = {
        pages: planned.length,
        width: POSTER_WIDTH,
        items: planned.map((page) => ({
          page: page.page,
          path: pngUrl(req, fileBase, page.page),
        })),
        zip: `/og/boards/${fileBase}.zip`,
      };
      return reply.header("Cache-Control", POSTER_CACHE).type("application/json; charset=utf-8").send(body);
    }
    if (parsed.kind === "zip") {
      const planned = planPosterPages(poster);
      if (planned.length > POSTER_MAX_PAGES) throw new PosterRenderFailed();
      // Ensure each page once (cache or one child). Zip only compressed PNGs, no second render.
      const files: Record<string, Uint8Array> = {};
      for (const page of planned) {
        const rendered = await withTimeout(renderPosterPage(poster, page.page), POSTER_TIMEOUT_MS, "海报生成超时");
        const name = planned.length === 1 ? `${parsed.id}.png` : `${parsed.id}-p${page.page}.png`;
        files[name] = new Uint8Array(rendered.png);
        rendered.png = Buffer.alloc(0);
        maybeGc();
      }
      const zipped = zipSync(files, { level: 6 });
      return reply
        .header("Cache-Control", POSTER_CACHE)
        .header("Content-Disposition", `attachment; filename="${parsed.id}.zip"`)
        .type("application/zip")
        .send(Buffer.from(zipped));
    }
    const rendered = await withTimeout(renderPosterPage(poster, parsed.page), POSTER_TIMEOUT_MS, "海报生成超时");
    const tag = `"board-poster-${rendered.etag}"`;
    reply.header("ETag", tag).header("Cache-Control", POSTER_CACHE).header("X-Poster-Pages", String(rendered.pages)).header("X-Poster-Page", String(rendered.page));
    const inm = String(req.headers["if-none-match"] ?? "");
    if (inm.split(",").some((t) => t.trim().replace(/^W\//, "") === tag)) return reply.code(304).send();
    return reply.type("image/png").send(rendered.png);
  } catch (err) {
    if (err instanceof PosterNotFound || err instanceof PosterPageNotFound) return notFound(reply);
    if (err instanceof PosterRenderBusy || err instanceof PosterRenderFailed) {
      req.log.error(err);
      return fail(reply);
    }
    req.log.error(err);
    return fail(reply);
  } finally {
    maybeGc();
  }
}

async function routeFile(req: FastifyRequest, reply: FastifyReply, kind: PosterKind, prefix: string) {
  const parsed = parseFile((req.params as { file: string }).file);
  if (!parsed) return notFound(reply);
  return send(req, reply, kind, parsed, `${prefix}${parsed.id}`);
}

/** Share posters for board, journal and drama pages. Failures return 404/503 and must not take down the API. */
export function registerBoardPosterRoutes(app: FastifyInstance) {
  const fixed = [
    ["overview", "overview"],
    ["potential", "potential"],
    ["structure", "structure"],
    ["actors", "actors"],
  ] as const;
  for (const [name, kind] of fixed) {
    app.get(`/og/boards/${name}.png`, (req, reply) => send(req, reply, kind, { id: "", kind: "png", page: 1 }, name));
    app.get(`/og/boards/${name}.p:page.png`, async (req, reply) => {
      const page = Number((req.params as { page: string }).page);
      if (!Number.isInteger(page) || page < 1) return notFound(reply);
      return send(req, reply, kind, { id: "", kind: "png", page }, name);
    });
    app.get(`/og/boards/${name}.json`, (req, reply) => send(req, reply, kind, { id: "", kind: "json", page: 1 }, name));
    app.get(`/og/boards/${name}.zip`, (req, reply) => send(req, reply, kind, { id: "", kind: "zip", page: 1 }, name));
  }

  app.get("/og/boards/lists/:file", (req, reply) => routeFile(req, reply, "list", "lists/"));
  app.get("/og/boards/movers/:file", (req, reply) => routeFile(req, reply, "movers", "movers/"));
  app.get("/og/boards/tags/:file", (req, reply) => routeFile(req, reply, "tags", "tags/"));
  app.get("/og/boards/journal/:file", (req, reply) => routeFile(req, reply, "journal", "journal/"));
  app.get("/og/boards/dramas/:file", (req, reply) => routeFile(req, reply, "drama", "dramas/"));
  app.get("/og/boards/actors/:file", (req, reply) => routeFile(req, reply, "actor", "actors/"));
}
