import assert from "node:assert/strict";
import { test } from "node:test";
import { ga4Head } from "../app/lib/ga4.ts";

const ID = "G-TEST1234AB";

test("a valid measurement ID on a public page becomes the official gtag.js install", () => {
  const tag = ga4Head({ pathname: "/", measurementId: ID });
  assert.ok(tag);
  assert.equal(tag.src, `https://www.googletagmanager.com/gtag/js?id=${ID}`);
  assert.match(tag.inline, /window\.dataLayer = window\.dataLayer \|\| \[\];/);
  assert.match(tag.inline, /function gtag\(\)\{dataLayer\.push\(arguments\);\}/);
  assert.match(tag.inline, /gtag\('js', new Date\(\)\);/);
  assert.match(tag.inline, new RegExp(`gtag\\('config', '${ID}'\\);`));
  assert.doesNotMatch(tag.src + tag.inline, /<|>|javascript:/i);
});

test("admin pages and invalid IDs do not produce a tag", () => {
  for (const pathname of ["/admin", "/admin/ga4", "/admin/login", "/admin/stats"]) {
    assert.equal(ga4Head({ pathname, measurementId: ID }), null);
  }
  for (const measurementId of [null, undefined, "", "G-SHORT", "g-test1234ab", "AW-TEST1234AB", "G-TEST1234AB<script>", "G-XXXXXXXXXX"]) {
    assert.equal(ga4Head({ pathname: "/privacy", measurementId }), null);
  }
});
