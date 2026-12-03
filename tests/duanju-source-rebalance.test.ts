import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { REPO_ROOT } from "@aihot/backend/config";

test("industry seeds keep official sources frequent and slow flood-prone general feeds", () => {
  const { sources } = JSON.parse(readFileSync(path.join(REPO_ROOT, "industry/sources.json"), "utf8")) as {
    sources: Array<{ id: string; interval_minutes: number; tier: string; config?: { allowUrlPrefixes?: string[] } }>;
  };
  const byId = Object.fromEntries(sources.map((s) => [s.id, s]));
  assert.equal(sources.length, 15);
  assert.equal(byId["web-nrta-policy"]?.interval_minutes, 180);
  assert.equal(byId["web-nrta-news"]?.interval_minutes, 180);
  assert.equal(byId["web-cac-notices"]?.interval_minutes, 180);
  assert.equal(byId["rss-tmtpost"]?.interval_minutes, 60);
  assert.equal(byId["rss-jiemian"]?.interval_minutes, 360);
  assert.equal(byId["rss-sina-ent-hot"]?.interval_minutes, 360);
  assert.equal(byId["rss-variety-tv"]?.interval_minutes, 360);
  assert.equal(byId["rss-variety-china"]?.interval_minutes, 240);
  assert.equal(byId["rss-ftchinese-news"]?.interval_minutes, 180);
  // Seeds still include comprehensive media and entertainment channels.
  assert.ok(byId["rss-jiemian"]);
  assert.ok(byId["rss-sina-ent-hot"]);
  assert.ok(byId["rss-thr-tv-news"]);
  assert.ok(
    (byId["web-nrta-policy"]?.config?.allowUrlPrefixes ?? []).includes("https://www.nrta.gov.cn/col/col114/"),
    "总局工作动态栏目须能通过首页已有列表入库",
  );
});
