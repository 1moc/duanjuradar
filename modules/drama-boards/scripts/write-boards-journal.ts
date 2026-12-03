/**
 * Write due 短剧观察 day/week/month issues via the site's receipted chatJson path.
 * Deterministic assembler output is never labeled as model-written.
 *
 *   node --env-file-if-exists=.env modules/drama-boards/scripts/write-boards-journal.ts
 *     [--today 2026-11-23] [--dry-run] [--publish]
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { z } from "zod";
import { REPO_ROOT } from "@aihot/backend/config";
import { closeDb } from "@aihot/backend/db";
import { chatJson } from "@aihot/backend/providers/llm";
import {
  DayDraftSchema,
  PeriodDraftSchema,
  PROMPT_VERSION,
  editorialLines,
  factCheck,
  type DayDraft,
  type JournalPacket,
  type PeriodDraft,
} from "../backend/journal-validate.ts";

const SYSTEM = `你是「短剧观察」的责任编辑。只根据用户给出的已核对素材写作，不要编造具体场面、对白、未提供的人物关系或成绩数字。素材里没有的情节、动机或结果写「未知」，不要合理脑补。
文风贴近已有短剧观察：用作品里已经出现的人物选择、冲突或本期榜单变化落笔，句子清楚，不写术语键名，不用英文内部字段。
日报请给出 headline（标题）、deck（导语）、body（看点正文，对应「看点」）、reason（为什么选它）、verdict（一句话短评），highlight 可与 body 相同或从其浓缩，但不得添加素材没有的情节。
周报/月报请给出 headline、deck、readings（与入选作品相同数量，每项是[小标题, 看点正文]）、可选 comparison，以及 picks（每部含 id、reason、verdict）。picks 的 id 必须与素材里的 anchor/other 顺序一致。
标题可以点出人物，但人物姓名必须出现在所附简介或剧名中。只输出一个 JSON 对象，不要用 Markdown 围栏或其他说明。`;

const { values } = parseArgs({
  options: {
    today: { type: "string" },
    "dry-run": { type: "boolean", default: false },
    publish: { type: "boolean", default: false },
    "packets": { type: "string" },
    editorial: { type: "string" },
    out: { type: "string" },
  },
});

const today = values.today ?? new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Shanghai" });
const boards = path.join(REPO_ROOT, "apps/web/public/boards-app");
const editorialSrc = values.editorial ?? path.join(REPO_ROOT, "modules/drama-boards/journal-editorial");
const workRoot = path.join(REPO_ROOT, "var/boards-update/journal-work");
const workEditorial = path.join(workRoot, "editorial");
const staging = values.out ?? path.join(workRoot, "staging-journal");
const packetsPath = values.packets ?? path.join(workRoot, "packets.json");
const receiptsPath = path.join(workRoot, "receipts.jsonl");

function runPy(script: string, args: string[]) {
  execFileSync("python3", [script, ...args], { cwd: REPO_ROOT, stdio: "inherit" });
}

function ensureWorkEditorial() {
  mkdirSync(workEditorial, { recursive: true });
  for (const name of ["journal-day-copy.txt", "journal-period-copy.json", "journal-pick-copy.txt", "featured-plots.json"]) {
    const dest = path.join(workEditorial, name);
    if (!existsSync(dest)) copyFileSync(path.join(editorialSrc, name), dest);
  }
  const downloads = path.join(workEditorial, "downloads");
  mkdirSync(downloads, { recursive: true });
  const exportsDir = path.join(boards, "data/hongguo/exports");
  for (const name of ["board_daily.csv", "catalog.csv", "drama_daily.csv", "tag_daily.csv", "exports.json"]) {
    const src = name === "exports.json" ? path.join(boards, "data/hongguo/exports.json") : path.join(exportsDir, name);
    if (existsSync(src)) copyFileSync(src, path.join(downloads, name));
  }
}

function payload(packet: JournalPacket): string {
  const dramas = [packet.anchor, packet.other].filter(Boolean);
  return JSON.stringify(
    {
      期次: packet.slug,
      类型: packet.kind,
      覆盖: `${packet.start} 至 ${packet.end}`,
      自然周期: `${packet.actual}/${packet.expected}`,
      已核名次段落: packet.sections,
      入选作品: dramas.map((d) => ({
        id: d!.id,
        剧名: d!.title,
        官方简介: d!.synopsis || "未知（目录无简介，不得虚构剧情）",
        本期综合榜名次: d!.ranks_by_day,
      })),
      允许出现的日期: packet.allowed_dates,
      允许点名的剧名: packet.allowed_titles,
      写作要求: "剧情只许依据官方简介；看点、为什么选它、一句话短评围绕简介和已核名次，不要写镜头或你臆想的对手戏。",
    },
    null,
    2,
  );
}

async function writeOne(packet: JournalPacket): Promise<{
  ok: boolean;
  receiptId?: number;
  reused?: boolean;
  errors?: string[];
  draft?: DayDraft | PeriodDraft;
}> {
  const isDay = packet.kind === "day";
  const schema = isDay ? DayDraftSchema : PeriodDraftSchema;
  // Prefer an already validated persisted draft; never repay for completed copy.
  const saved = existsSync(receiptsPath) ? readFileSync(receiptsPath, "utf8").trim().split(/\r?\n/).filter(Boolean).map((line) => JSON.parse(line)).find((r) => r.slug === packet.slug && r.ok && r.promptVersion === PROMPT_VERSION && r.draft) : null;
  if (saved) {
    const draft = schema.parse(saved.draft) as DayDraft | PeriodDraft;
    const errors = factCheck(packet, draft);
    if (errors.length) throw new Error(`saved receipt failed validation: ${errors.join("; ")}`);
    return { ok: true, receiptId: saved.receiptId, reused: true, draft };
  }
  if (process.env.JOURNAL_REUSE_ONLY === "1") throw new Error("No valid saved receipt; model calls prohibited for this recovery");
  const res = await chatJson({
    model: "default",
    purpose: "boards-journal",
    subject: `journal:${packet.kind}:${packet.slug}:${PROMPT_VERSION}`,
    promptVersion: PROMPT_VERSION,
    system: SYSTEM,
    user: payload(packet),
    schema: schema as z.ZodType,
    temperature: 0.4,
    maxTokens: 1800,
  });
  const errors = factCheck(packet, res.data as DayDraft | PeriodDraft);
  if (errors.length) {
    return { ok: false, receiptId: res.receiptId, reused: res.reused, errors, draft: res.data as DayDraft | PeriodDraft };
  }
  return { ok: true, receiptId: res.receiptId, reused: res.reused, draft: res.data as DayDraft | PeriodDraft };
}

function applyEditorial(packet: JournalPacket, draft: DayDraft | PeriodDraft) {
  const lines = editorialLines(packet, draft);
  if (lines.dayLine) {
    const f = path.join(workEditorial, "journal-day-copy.txt");
    const cur = readFileSync(f, "utf8").split(/\r?\n/);
    const key = packet.lo.slice(5);
    const next = cur.filter((ln) => ln && !ln.startsWith(key + "|") && /^\d{2}-\d{2}\|/.test(ln));
    next.push(lines.dayLine);
    writeFileSync(f, next.filter(Boolean).join("\n") + "\n");
  }
  if (lines.periodEntry) {
    const f = path.join(workEditorial, "journal-period-copy.json");
    const cur = JSON.parse(readFileSync(f, "utf8")) as Record<string, unknown>;
    cur[packet.slug] = lines.periodEntry;
    writeFileSync(f, JSON.stringify(cur, null, 2) + "\n");
  }
  const pf = path.join(workEditorial, "journal-pick-copy.txt");
  const picks = readFileSync(pf, "utf8").split(/\r?\n/).filter((ln) => ln && !ln.startsWith(packet.slug + "|"));
  picks.push(...lines.pickLines);
  writeFileSync(pf, picks.filter(Boolean).join("\n") + "\n");

  const plotsPath = path.join(workEditorial, "featured-plots.json");
  const plots = JSON.parse(readFileSync(plotsPath, "utf8")) as Record<string, string>;
  for (const d of [packet.anchor, packet.other]) {
    if (d && !plots[d.id]) {
      plots[d.id] = d.synopsis || "未知（目录无简介）";
    }
  }
  writeFileSync(plotsPath, JSON.stringify(plots, null, 2) + "\n");
}

function publishJournal() {
  const atomicCopy = (src: string, dest: string) => {
    mkdirSync(path.dirname(dest), { recursive: true });
    const temp = `${dest}.journal-${process.pid}.tmp`;
    copyFileSync(src, temp);
    renameSync(temp, dest);
  };
  // Images are optional: keep entries and truthful copy even when a cover is absent.
  // This assembler/publisher never fetches images or gates publication on them.
  const index = JSON.parse(readFileSync(path.join(staging, "issues.js"), "utf8").split("=").slice(1).join("=").trim().replace(/;$/, ""));
  for (const dest of [path.join(boards, "journal"), path.join(REPO_ROOT, "apps/web/build/client/boards-app/journal")]) {
    for (const q of index) {
      const name = `${q.type}-${q.id}.md`;
      const src = path.join(staging, "issues", name);
      const target = path.join(dest, "issues", name);
      if (existsSync(target) && readFileSync(target).equals(readFileSync(src))) continue;
      atomicCopy(src, target);
    }
    for (const name of ["source/manifest.json", "write-receipts.json", "issues.js"]) {
      const src = path.join(staging, name);
      if (existsSync(src)) atomicCopy(src, path.join(dest, name));
    }
  }
}

async function main() {
  ensureWorkEditorial();
  mkdirSync(workRoot, { recursive: true });
  if (!values.packets) {
    runPy(path.join(REPO_ROOT, "modules/drama-boards/scripts/journal_facts.py"), [
      "--downloads",
      path.join(workEditorial, "downloads"),
      "--data-root",
      path.join(boards, "data/hongguo"),
      "--existing-journal",
      path.join(boards, "journal/issues"),
      "--out",
      packetsPath,
      "--today",
      today,
    ]);
  }
  const planned = JSON.parse(readFileSync(packetsPath, "utf8")) as { packets: JournalPacket[] };
  const results: Array<Record<string, unknown>> = [];
  if (values["dry-run"]) {
    console.log(JSON.stringify({ today, due: planned.packets.map((p) => p.slug) }, null, 2));
    return;
  }
  const okPackets: JournalPacket[] = [];
  for (const packet of planned.packets) {
    try {
      const r = await writeOne(packet);
      const rec = { slug: packet.slug, ...r, promptVersion: PROMPT_VERSION, method: "model" as const };
      results.push(rec);
      writeFileSync(receiptsPath, results.map((x) => JSON.stringify(x)).join("\n") + "\n");
      if (!r.ok || !r.draft) {
        console.error(`journal ${packet.slug} rejected: ${(r.errors || []).join("; ")}`);
        continue;
      }
      applyEditorial(packet, r.draft);
      okPackets.push(packet);
      console.log(`journal ${packet.slug} ok receipt=${r.receiptId} reused=${r.reused}`);
    } catch (err) {
      results.push({ slug: packet.slug, ok: false, error: err instanceof Error ? err.message : String(err), method: "model" });
      writeFileSync(receiptsPath, results.map((x) => JSON.stringify(x)).join("\n") + "\n");
      console.error(`journal ${packet.slug} failed:`, err);
    }
  }
  if (!okPackets.length) {
    writeFileSync(path.join(workRoot, "last-failure.json"), JSON.stringify({ at: new Date().toISOString(), reason: "no issue passed validation", results }, null, 2));
    console.error("no journal issue passed; keeping previously published issues");
    process.exitCode = 2;
    return;
  }
  mkdirSync(staging, { recursive: true });
  const env = {
    ...process.env,
    // Existing published periods are immutable; only due, new packets may be added.
    JOURNAL_HOLD_SLUGS: existsSync(path.join(boards, "journal/issues.js")) ? JSON.parse(readFileSync(path.join(boards, "journal/issues.js"), "utf8").split("=").slice(1).join("=").trim().replace(/;$/, "")).map((q: any) => `${q.type}-${q.id}`).join(",") : "",
    JOURNAL_HOLD_DIR: path.join(boards, "journal"),
  };
  execFileSync(
    "python3",
    [
      path.join(REPO_ROOT, "modules/drama-boards/scripts/build_journal.py"),
      "--editorial",
      workEditorial,
      "--downloads",
      path.join(workEditorial, "downloads"),
      "--out",
      staging,
    ],
    { cwd: REPO_ROOT, env, stdio: "inherit" },
  );
  writeFileSync(path.join(staging, "write-receipts.json"), JSON.stringify({ today, promptVersion: PROMPT_VERSION, results }, null, 2) + "\n");
  if (values.publish) {
    publishJournal();
    console.log(`published ${okPackets.map((p) => p.slug).join(", ")}`);
  } else {
    console.log(`staging only at ${staging}; pass --publish after review`);
  }
}

await main().finally(async () => {
  try {
    await closeDb();
  } catch {
    /* ignore */
  }
});
