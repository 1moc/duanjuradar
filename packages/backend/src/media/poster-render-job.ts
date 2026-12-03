// Serial, bounded queue that runs satori+sharp in a short-lived child and then exits,
// so native memory cannot accumulate in the long-lived API process. Cache hits never spawn.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, unlink, readFile } from "node:fs/promises";
import path from "node:path";
import { REPO_ROOT, config } from "../config.ts";
import type { BoardPosterInput } from "./board-poster.ts";
import type { OgCard } from "./og.ts";
import type { Poster } from "./poster.ts";

export const POSTER_CHILD_HEAP = 224;
export const POSTER_MAX_QUEUE = 4;
export const POSTER_MAX_INFLIGHT = 1;
export const POSTER_CHILD_TIMEOUT_MS = 40_000;
export const POSTER_MAX_PAGES = 16;

export type PosterRenderJob =
  | { op: "board-page"; poster: BoardPosterInput; page: number }
  | { op: "og-card"; card: OgCard }
  | { op: "article-poster"; poster: Poster };

export type PosterWorkerResult = {
  ok: true;
  cacheName: string;
  width: number;
  height: number;
  etag: string;
  page?: number;
  pages?: number;
};

export class PosterRenderBusy extends Error {
  constructor(message = "海报任务繁忙，请稍后再试") {
    super(message);
    this.name = "PosterRenderBusy";
  }
}

export class PosterRenderFailed extends Error {
  constructor(message = "海报生成失败，请稍后再试") {
    super(message);
    this.name = "PosterRenderFailed";
  }
}

const WORKER = path.join(REPO_ROOT, "packages/backend/src/media/poster-render-worker.ts");
const JOB_DIR = path.join(config.dataDir, "ogcache", "jobs");

let chain = Promise.resolve();
let queued = 0;

export function posterRenderQueued(): number {
  return queued;
}

export function enqueuePosterRender(job: PosterRenderJob, signal?: AbortSignal): Promise<PosterWorkerResult> {
  if (queued >= POSTER_MAX_QUEUE + POSTER_MAX_INFLIGHT) {
    return Promise.reject(new PosterRenderBusy());
  }
  if (job.op === "board-page" && (!Number.isInteger(job.page) || job.page < 1 || job.page > POSTER_MAX_PAGES)) {
    return Promise.reject(new PosterRenderFailed("没有这一页"));
  }
  queued += 1;
  const run = chain.then(() => runChild(job, signal), () => runChild(job, signal));
  chain = run.then(() => undefined, () => undefined);
  return run.finally(() => { queued -= 1; });
}

function isInPosterWorker(): boolean {
  return process.env.AIHOT_POSTER_WORKER === "1";
}

export function shouldRenderInProcess(): boolean {
  return isInPosterWorker() || process.env.AIHOT_POSTER_IN_PROCESS === "1";
}

async function runChild(job: PosterRenderJob, signal?: AbortSignal): Promise<PosterWorkerResult> {
  if (signal?.aborted) throw new PosterRenderFailed("海报生成已取消");
  await mkdir(JOB_DIR, { recursive: true });
  const jobFile = path.join(JOB_DIR, `${process.pid}-${randomUUID()}.json`);
  await writeFile(jobFile, JSON.stringify(job));
  const env = { ...process.env };
  env.AIHOT_POSTER_WORKER = "1";
  env.NODE_OPTIONS = `--max-old-space-size=${POSTER_CHILD_HEAP} --expose-gc`;
  const child = spawn(process.execPath, [WORKER, jobFile], {
    cwd: REPO_ROOT,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  let stdout = "";
  let stderr = "";
  child.stdout?.setEncoding("utf8");
  child.stderr?.setEncoding("utf8");
  child.stdout?.on("data", (chunk: string) => { stdout += chunk; if (stdout.length > 64_000) stdout = stdout.slice(-32_000); });
  child.stderr?.on("data", (chunk: string) => { stderr += chunk; if (stderr.length > 16_000) stderr = stderr.slice(-8_000); });

  const wait = new Promise<PosterWorkerResult>((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      setTimeout(() => { if (!child.killed) child.kill("SIGKILL"); }, 3_000);
      reject(new PosterRenderFailed("海报生成超时"));
    }, POSTER_CHILD_TIMEOUT_MS);
    const onAbort = () => {
      child.kill("SIGTERM");
      setTimeout(() => { if (!child.killed) child.kill("SIGKILL"); }, 3_000);
      reject(new PosterRenderFailed("海报生成已取消"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    child.on("error", (err) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      reject(new PosterRenderFailed(err.message));
    });
    child.on("exit", (code, signalName) => {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onAbort);
      if (code === 0) {
        try {
          const line = stdout.trim().split(/\n/).filter(Boolean).at(-1) ?? "";
          const parsed = JSON.parse(line) as PosterWorkerResult;
          if (!parsed?.ok || !parsed.cacheName) throw new Error("bad worker result");
          resolve(parsed);
        } catch {
          reject(new PosterRenderFailed("海报生成失败，请稍后再试"));
        }
        return;
      }
      reject(new PosterRenderFailed(signalName ? `海报进程中断 ${signalName}` : `海报进程退出 ${code}`));
    });
  });

  try {
    return await wait;
  } finally {
    await unlink(jobFile).catch(() => undefined);
    void stderr;
  }
}

/** Read a cached PNG after the worker has written it. The API holds only compressed bytes. */
export async function readPosterCache(cacheName: string): Promise<Buffer> {
  return readFile(path.join(config.dataDir, "ogcache", `${cacheName}.png`));
}
