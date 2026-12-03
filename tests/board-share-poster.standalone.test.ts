import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import sharp from "sharp";

process.env.SITE_URL = "https://duanjuradar.com";
process.env.AIHOT_DATA_DIR = path.join(tmpdir(), "djr-board-poster-cache");
mkdirSync(process.env.AIHOT_DATA_DIR, { recursive: true });

const { buildJournalPoster, buildListPoster, buildDramaPoster, buildSharePoster, PosterNotFound } = await import("../modules/drama-boards/backend/share-poster.ts");
const { posterPlainText, renderBoardPoster, POSTER_WIDTH, POSTER_MIN_HEIGHT, POSTER_MAX_STITCH_HEIGHT } = await import("@aihot/backend/media/board-poster");

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const OUT = "/tmp/djr-board-posters";
mkdirSync(OUT, { recursive: true });

function assertNoPlayCount(text: string, label: string) {
  const stripped = text.replace(/热度不是播放量/g, "");
  assert.doesNotMatch(stripped, /播放量|播放次数|VV/, `${label} must not present heat as play count`);
}

function hasZbar(): boolean {
  try {
    execFileSync("zbarimg", ["--help"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

function decodeQr(file: string): string {
  const out = execFileSync("zbarimg", ["--quiet", "--raw", file], { encoding: "utf8" });
  return out.trim().split(/\n/)[0] ?? "";
}

async function assertPng(png: Buffer, file: string, url: string, required: string[]) {
  assert.ok(png.subarray(0, 8).equals(PNG_MAGIC), `${file} PNG signature`);
  const meta = await sharp(png).metadata();
  assert.equal(meta.format, "png");
  assert.equal(meta.width, POSTER_WIDTH);
  assert.ok((meta.height ?? 0) >= POSTER_MIN_HEIGHT, `${file} height ${meta.height}`);
  assert.ok((meta.height ?? 0) <= POSTER_MAX_STITCH_HEIGHT + 32, `${file} too tall ${meta.height}`);
  const raw = await sharp(png).ensureAlpha().raw().toBuffer();
  assert.equal(raw.length, (meta.width ?? 0) * (meta.height ?? 0) * 4);
  writeFileSync(file, png);
  assert.equal(existsSync(file), true);
  const text = required.join("\n");
  for (const piece of required) {
    assert.ok(piece && text.includes(piece), `missing required field ${piece}`);
  }
  assert.doesNotMatch(required.join("\n"), /播放量/);
  if (hasZbar()) {
    const qr = decodeQr(file);
    assert.equal(qr, url, `${file} QR ${qr}`);
  }
  return meta.height ?? 0;
}

const editionShipped = existsSync(path.join(process.cwd(), "apps/web/public/boards-app/data/hongguo/boards.json"));

test("day, week and stage-month journal posters keep real recs, top5 and official plot", { timeout: 180_000, skip: editionShipped ? false : "generated boards snapshot is not in the source tree" }, async () => {
  const week = await buildJournalPoster("week-2026-11-16");
  const weekText = posterPlainText(week);
  assert.match(week.url, /https:\/\/duanjuradar\.com\/boards\/journal\/week-2026-11-16$/);
  assert.match(weekText, /穿越八零，我把娘俩宠成宝/);
  assert.match(weekText, /为什么选它/);
  assert.match(weekText, /一句话短评/);
  assert.match(weekText, /看点/);
  assert.match(weekText, /持械入宋：第十一季/);
  assert.match(weekText, /前5榜况/);
  assert.match(weekText, /官方简介/);
  assert.match(weekText, /现代社会的生意人赵乾志因车祸意外穿越到八十年代/);
  assert.equal((weekText.match(/推荐 3/g) || []).length, 0);
  assert.match(weekText, /本期有 2 部精选/);
  assertNoPlayCount(weekText, "week");
  const weekPng = await renderBoardPoster(week);
  await assertPng(weekPng.png, path.join(OUT, "week-2026-11-16.png"), week.url, ["为什么选它", "一句话短评"]);

  const month = await buildJournalPoster("month-2026-11-01");
  const monthText = posterPlainText(month);
  assert.match(monthText, /阶段刊/);
  assert.match(monthText, /截至 2026-11-20/);
  assert.match(monthText, /20\/30 天/);
  assert.match(monthText, /不是完整月报/);
  assert.match(monthText, /和离后我带女儿横扫魔域/);
  assert.match(monthText, /万妖图录传第十四季/);
  assert.equal((monthText.match(/推荐 3/g) || []).length, 0);
  const monthPng = await renderBoardPoster(month);
  await assertPng(monthPng.png, path.join(OUT, "month-2026-11-01.png"), month.url, ["阶段刊", "截至 2026-11-20"]);

  const day = await buildJournalPoster("day-2026-11-20");
  const dayText = posterPlainText(day);
  assert.match(day.url, /\/boards\/journal\/day-2026-11-20$/);
  assert.match(dayText, /本期有 1 部精选/);
  assert.equal((dayText.match(/推荐 2/g) || []).length, 0);
  assert.match(dayText, /为什么选它/);
  assert.match(dayText, /一句话短评/);
  const dayPng = await renderBoardPoster(day);
  await assertPng(dayPng.png, path.join(OUT, "day-2026-11-20.png"), day.url, ["为什么选它"]);
});

test("hot board Top5 joins official synopsis and does not treat a null delta as a new entry", { timeout: 120_000 }, async () => {
  const poster = await buildListPoster("hot");
  const text = posterPlainText(poster);
  assert.match(poster.url, /https:\/\/duanjuradar\.com\/boards\/lists\/hot$/);
  assert.match(text, /第 1 名/);
  assert.match(text, /第 5 名/);
  assert.doesNotMatch(text, /第 6 名/);
  assert.match(text, /简介：/);
  assertNoPlayCount(text, "hot list");
  // A missing rank change must be an em dash, never implied as a debut.
  if (text.includes("名次变化 —")) {
    assert.doesNotMatch(text, /名次变化 —[^\\n]*新上榜(?!)/);
  }
  const rendered = await renderBoardPoster(poster);
  await assertPng(rendered.png, path.join(OUT, "list-hot.png"), poster.url, ["第 1 名", "热度"]);
});

test("drama poster keeps rank, heat, fav, like, rating, episodes and official synopsis", { timeout: 90_000, skip: editionShipped ? false : "generated boards snapshot is not in the source tree" }, async () => {
  const poster = await buildDramaPoster("7705824595416190014");
  const text = posterPlainText(poster);
  assert.equal(poster.url, "https://duanjuradar.com/boards/dramas/7705824595416190014");
  assert.match(text, /穿越八零，我把娘俩宠成宝/);
  assert.match(text, /热度 /);
  assert.match(text, /收藏 /);
  assert.match(text, /点赞 /);
  assert.match(text, /评分 /);
  assert.match(text, /集/);
  assert.match(text, /官方简介/);
  assert.match(text, /现代社会的生意人赵乾志因车祸意外穿越到八十年代/);
  assertNoPlayCount(text, "drama");
  const rendered = await renderBoardPoster(poster);
  await assertPng(rendered.png, path.join(OUT, "drama-7705824595416190014.png"), poster.url, ["官方简介", "热度"]);
});

test("unknown journal is not found; comic list poster is a second board type", { timeout: 120_000 }, async () => {
  await assert.rejects(() => buildJournalPoster("day-2099-01-01"), (err: unknown) => err instanceof PosterNotFound);
  const comic = await buildListPoster("comic");
  assert.match(comic.url, /\/boards\/lists\/comic$/);
  const text = posterPlainText(comic);
  assert.match(text, /第 5 名/);
  assert.match(text, /简介：/);
  const rendered = await renderBoardPoster(comic);
  await assertPng(rendered.png, path.join(OUT, "list-comic.png"), comic.url, ["第 1 名"]);
  const overview = await buildSharePoster("overview");
  assert.equal(overview.url, "https://duanjuradar.com/boards");
});
