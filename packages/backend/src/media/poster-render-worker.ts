// Short-lived process: one satori+sharp job, write the cache file, print a small JSON result, exit.
import { readFile } from "node:fs/promises";
import type { PosterRenderJob } from "./poster-render-job.ts";

process.env.AIHOT_POSTER_WORKER = "1";

const jobFile = process.argv[2];
if (!jobFile) {
  process.stderr.write("missing job file\n");
  process.exit(2);
}

const job = JSON.parse(await readFile(jobFile, "utf8")) as PosterRenderJob;
let result: { ok: true; cacheName: string; width: number; height: number; etag: string; page?: number; pages?: number };

if (job.op === "board-page") {
  const { renderPosterPageInProcess } = await import("./board-poster.ts");
  const page = await renderPosterPageInProcess(job.poster, job.page);
  result = { ok: true, cacheName: page.cacheName, width: page.width, height: page.height, etag: page.etag, page: page.page, pages: page.pages };
} else if (job.op === "og-card") {
  const { renderOgInProcess } = await import("./og.ts");
  const rendered = await renderOgInProcess(job.card);
  result = { ok: true, cacheName: rendered.cacheName, width: rendered.width, height: rendered.height, etag: rendered.etag };
} else if (job.op === "article-poster") {
  const { renderPosterInProcess } = await import("./poster.ts");
  const rendered = await renderPosterInProcess(job.poster);
  result = { ok: true, cacheName: rendered.cacheName, width: rendered.width, height: rendered.height, etag: rendered.etag };
} else {
  process.stderr.write("unknown job\n");
  process.exit(2);
}

process.stdout.write(`${JSON.stringify(result)}\n`);
process.exit(0);
