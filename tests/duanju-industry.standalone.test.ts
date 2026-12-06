// The short-drama industry pack: categories, tags, topics and demo sources stay consistent,
// and the pack is about industry news rather than show recommendations.
import "./setup.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { CATEGORIES, CATEGORY_TAGS, ENTITIES, ITEM_TYPES, RELEASE, TOPIC_TAGS } from "@aihot/industry/taxonomy";
import { SITE } from "@aihot/site";
import { REPO_ROOT } from "@aihot/backend/config";
import { unsupportedConfig } from "@aihot/backend/sources/config-keys";

test("the site names a short-drama industry desk, not a recommendation board", () => {
  assert.equal(SITE.name, "短剧雷达");
  assert.equal(SITE.contactEmail, "5290307@qq.com");
  assert.equal(SITE.subject, "短剧");
  assert.match(SITE.description, /短剧|传媒/);
  assert.doesNotMatch(SITE.description, /追剧推荐/);
  assert.equal(SITE.mcpPrefix, "duanjuradar");
  assert.match(SITE.crawlerName, /^DuanjuRadarBot\//);
});

test("taxonomy keys, release counter and item types line up", () => {
  const keys = CATEGORIES.map((c) => c.key);
  assert.ok(keys.includes("industry"));
  assert.ok(keys.includes("policy"));
  assert.deepEqual(new Set(keys).size, keys.length);
  assert.ok(ITEM_TYPES.includes("policy_action"));
  assert.ok(RELEASE && RELEASE.category === "policy" && (CATEGORY_TAGS as readonly string[]).includes(RELEASE.tag));
  for (const entity of Object.keys(ENTITIES)) assert.ok(entity.length > 0);
});

test("every topic points at a real entity or tag", () => {
  const topics = JSON.parse(readFileSync(path.join(REPO_ROOT, "industry/topics.json"), "utf8")) as {
    topics: Array<{ slug: string; group: string; entityId?: string; tags?: string[] }>;
  };
  const tags = new Set<string>([...CATEGORY_TAGS, ...TOPIC_TAGS]);
  for (const topic of topics.topics) {
    if (topic.group === "company") {
      assert.ok(topic.entityId && ENTITIES[topic.entityId], topic.slug);
    } else {
      assert.ok(topic.tags?.length, topic.slug);
      for (const tag of topic.tags ?? []) assert.ok(tags.has(tag), `${topic.slug} tag ${tag}`);
    }
  }
});

test("demo sources use supported public configs and do not claim full text", () => {
  const { sources } = JSON.parse(readFileSync(path.join(REPO_ROOT, "industry/sources.json"), "utf8")) as {
    sources: Array<{ id: string; kind: "rss" | "web_list"; config: Record<string, unknown>; site_fulltext?: boolean; syndicate_fulltext?: boolean }>;
  };
  assert.ok(sources.length >= 3);
  for (const source of sources) {
    assert.equal(unsupportedConfig(source.kind, source.config).length, 0, source.id);
    assert.equal(source.site_fulltext, false);
    assert.equal(source.syndicate_fulltext, false);
    if (source.kind === "rss") assert.equal(typeof source.config.feedUrl, "string");
    if (source.kind === "web_list") assert.equal(typeof source.config.url, "string");
  }
});

test("privacy and terms pages are filled in with the public contact and do not invent a legal entity", () => {
  const privacy = readFileSync(path.join(REPO_ROOT, "site/pages/privacy.md"), "utf8");
  const terms = readFileSync(path.join(REPO_ROOT, "site/pages/terms.md"), "utf8");
  for (const text of [privacy, terms]) {
    assert.match(text, /短剧雷达/);
    assert.match(text, /5290307@qq\.com/);
    assert.doesNotMatch(text, /请填写/);
    assert.match(text, /未单独披露法人名称/);
  }
  assert.match(privacy, /已植入 Google AdSense/);
  assert.match(privacy, /Google Analytics（GA4）默认关闭/);
  assert.match(privacy, /googletagmanager\.com\/gtag\/js/);
  assert.match(privacy, /support\.google\.com\/adsense\/answer\/7549925/);
  assert.match(privacy, /support\.google\.com\/adsense\/answer\/1348695/);
  assert.match(privacy, /policies\.google\.com\/technologies\/partner-sites/);
  assert.match(privacy, /user-consent-policy/);
  assert.match(privacy, /不保证/);
  assert.match(terms, /版权归各来源所有/);
});
