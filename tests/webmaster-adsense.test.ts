import { tag } from "./setup.ts";
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { ADMIN } from "@aihot/site";
import { config } from "@aihot/backend/config";
import { closeDb, sql } from "@aihot/backend/db";
import { stopBoss } from "@aihot/backend/jobs/queue";
import { isApiOwned } from "@aihot/contracts/http-policy";
import { ADS_TXT_CERT, adsTxtBody, normalizePublisherId, parseAdsenseInput } from "@aihot/backend/site/adsense";
import { Ga4InputError, normalizeMeasurementId, parseGa4Input } from "@aihot/backend/site/ga4";
import { parseWebmasterInput, WebmasterInputError, verificationFileBody } from "@aihot/backend/site/webmaster";
import { buildApp } from "../apps/api/src/app.ts";
import { registerAdmin } from "../apps/api/src/routes/admin.ts";

const T = tag();
const app = await buildApp();
if (!ADMIN) registerAdmin(app);

const savedDevAdmin = config.devAdmin;
const savedIndexNow = { enabled: config.indexNowSubmitEnabled, key: config.indexNowKey };
const savedBaidu = { enabled: config.baiduPushEnabled, token: config.baiduPushToken };
const realFetch = globalThis.fetch;
let fetchCalls: Array<{ url: string; body: string }> = [];

before(() => {
  config.devAdmin = { displayName: `webmaster-${T}` };
});

after(async () => {
  globalThis.fetch = realFetch;
  config.devAdmin = savedDevAdmin;
  config.indexNowSubmitEnabled = savedIndexNow.enabled;
  config.indexNowKey = savedIndexNow.key;
  config.baiduPushEnabled = savedBaidu.enabled;
  config.baiduPushToken = savedBaidu.token;
  await sql`DELETE FROM settings WHERE key IN ('webmaster.verification', 'ads.adsense', 'analytics.ga4') AND updated_by LIKE ${`dev:webmaster-${T}%`}`;
  await app.close();
  await stopBoss();
  await closeDb();
});

function stubFetch() {
  fetchCalls = [];
  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    fetchCalls.push({ url, body: String(init?.body ?? "") });
    if (url.includes("indexnow")) return new Response("", { status: 200 });
    if (url.includes("data.zz.baidu.com")) return Response.json({ remain: 9 });
    return new Response("unexpected", { status: 500 });
  }) as typeof fetch;
}

async function get(path: string, headers?: Record<string, string>) {
  return app.inject({ method: "GET", url: path, headers });
}

async function post(path: string, payload: object, csrf = "dev") {
  return app.inject({ method: "POST", url: path, headers: { "x-csrf-token": csrf, "content-type": "application/json" }, payload });
}

test("verification parsing accepts meta tags and tokens, and rejects scripts", () => {
  const parsed = parseWebmasterInput({
    google: '<meta name="google-site-verification" content="Abcdefghijklmnop1234567890_-=.">',
    bing: "A1B2C3D4E5F678901234567890ABCDEF",
    baidu: '<meta content="codeva-Abcd1234" name="baidu-site-verification">',
    extras: '<meta name="360-site-verification" content="qihooToken123">',
    googleHtml: "googleabcdef123456.html\ngoogle-site-verification: HtmlTokenValue123456",
    baiduHtml: "baidu_verify_codeva-Abcd99.html",
  });
  assert.equal(parsed.google, "Abcdefghijklmnop1234567890_-=.");
  assert.equal(parsed.bing, "A1B2C3D4E5F678901234567890ABCDEF");
  assert.equal(parsed.baidu, "codeva-Abcd1234");
  assert.equal(parsed.extras["360-site-verification"], "qihooToken123");
  assert.deepEqual(parsed.googleHtml, { filename: "googleabcdef123456.html", token: "HtmlTokenValue123456" });
  assert.equal(parsed.baiduHtml?.filename, "baidu_verify_codeva-Abcd99.html");
  assert.equal(verificationFileBody(parsed.googleHtml!, "google"), "google-site-verification: HtmlTokenValue123456\n");
  assert.throws(() => parseWebmasterInput({ google: '<script>alert(1)</script>' }), WebmasterInputError);
  assert.throws(() => parseWebmasterInput({ google: '<meta name="google-site-verification" content="x" onerror="alert(1)">' }), WebmasterInputError);
  assert.throws(() => parseWebmasterInput({ extras: '<meta name="unknown-verification" content="tokenvalue123">' }), WebmasterInputError);
  assert.throws(() => parseWebmasterInput({ google: "short" }), WebmasterInputError);
});

test("GA4 measurement ID is normalized and cannot be turned on empty or as HTML", () => {
  assert.equal(normalizeMeasurementId("g-test1234ab"), "G-TEST1234AB");
  assert.equal(normalizeMeasurementId("  G-TEST1234AB  "), "G-TEST1234AB");
  assert.equal(normalizeMeasurementId(""), null);
  assert.throws(() => normalizeMeasurementId("G-SHORT"), /衡量 ID/);
  assert.throws(() => normalizeMeasurementId("AW-TEST1234AB"), /衡量 ID/);
  assert.throws(() => normalizeMeasurementId("G-XXXXXXXXXX"), /占位符/);
  assert.throws(() => normalizeMeasurementId("<script>G-TEST1234AB</script>"), Ga4InputError);
  const off = parseGa4Input({ measurementId: "G-TEST1234AB", enabled: false });
  assert.equal(off.enabled, false);
  assert.equal(off.measurementId, "G-TEST1234AB");
  assert.throws(() => parseGa4Input({ enabled: true }), /衡量 ID/);
});

test("publisher ID is normalized and ads.txt uses the official Google certificate", () => {
  assert.equal(ADS_TXT_CERT, "f08c47fec0942fa0");
  assert.equal(normalizePublisherId("ca-PUB-1234567890123456"), "pub-1234567890123456");
  assert.equal(normalizePublisherId("  pub-1234567890123456  "), "pub-1234567890123456");
  assert.equal(normalizePublisherId(""), null);
  assert.throws(() => normalizePublisherId("pub-123"), /发布商 ID/);
  assert.throws(() => normalizePublisherId('<script>pub-1234567890123456</script>'), /HTML/);
  const settings = parseAdsenseInput({ publisherId: "pub-1234567890123456" });
  assert.equal(settings.autoAds, false);
  assert.equal(settings.serveAdsTxt, true);
  assert.equal(adsTxtBody("pub-1234567890123456"), `google.com, pub-1234567890123456, DIRECT, ${ADS_TXT_CERT}\n`);
  assert.throws(() => parseAdsenseInput({ autoAds: true }), /发布商 ID/);
});

describe("webmaster and adsense HTTP", { concurrency: false }, () => {
test("unconfigured sites keep ads.txt, verification files and public meta unchanged", async () => {
  await sql`DELETE FROM settings WHERE key IN ('webmaster.verification', 'ads.adsense', 'analytics.ga4')`;
  const ads = await get("/ads.txt");
  assert.equal(ads.statusCode, 404);
  assert.equal((await get("/googleabcdef123456.html")).statusCode, 404);
  const meta = (await get("/api/site/meta")).json();
  assert.deepEqual(meta.siteVerification, {});
  assert.equal(meta.adsense, null);
  assert.equal(meta.ga4, null);
  assert.equal(isApiOwned("/ads.txt"), true);
  assert.equal(isApiOwned("/googleabcdef123456.html"), true);
  assert.equal(isApiOwned("/baidu_verify_codeva-Abcd99.html"), true);
  assert.equal(isApiOwned("/about"), false);
});

test("admin search and adsense writes require a session and CSRF", async () => {
  const saved = config.devAdmin;
  config.devAdmin = null;
  try {
    assert.equal((await get("/api/admin/settings/search")).statusCode, 401);
    assert.equal((await get("/api/admin/settings/adsense")).statusCode, 401);
    assert.equal((await get("/api/admin/settings/ga4")).statusCode, 401);
    assert.equal((await post("/api/admin/settings/search", { google: "tokenvalue123456" }, "dev")).statusCode, 401);
  } finally {
    config.devAdmin = saved;
  }
  assert.equal((await post("/api/admin/settings/adsense", { publisherId: "pub-1234567890123456" }, "wrong")).statusCode, 403);
  assert.equal((await post("/api/admin/settings/ga4", { measurementId: "G-TEST1234AB", enabled: true }, "wrong")).statusCode, 403);
});

test("saving verification and adsense settings is audited and rendered publicly", async () => {
  const search = await post("/api/admin/settings/search", {
    google: '<meta name="google-site-verification" content="PublicGoogleToken123456">',
    bing: "A1B2C3D4E5F678901234567890ABCDEF",
    baidu: "codeva-PublicBaidu1",
    googleHtml: "googleabcdef123456.html\ngoogle-site-verification: HtmlTokenValue123456",
    baiduHtml: "baidu_verify_codeva-Abcd99.html",
    extras: "",
  });
  assert.equal(search.statusCode, 200, search.body);
  const body = search.json();
  assert.equal(body.verification.google, "PublicGoogleToken123456");
  assert.equal(body.sitemap.status, "ok");
  assert.match(body.sitemap.indexUrl, /\/sitemap.xml$/);
  assert.equal(body.submissions.google.supported, false);
  assert.equal(body.submissions.indexNow.enabled, false);

  const ads = await post("/api/admin/settings/adsense", { publisherId: "ca-pub-1234567890123456", autoAds: true, serveAdsTxt: true });
  assert.equal(ads.statusCode, 200, ads.body);
  assert.equal(ads.json().publisherId, "pub-1234567890123456");
  assert.equal(ads.json().autoAds, true);
  assert.match(ads.json().adsTxt, /google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0/);

  const meta = (await get("/api/site/meta")).json();
  assert.equal(meta.siteVerification["google-site-verification"], "PublicGoogleToken123456");
  assert.equal(meta.siteVerification["msvalidate.01"], "A1B2C3D4E5F678901234567890ABCDEF");
  assert.equal(meta.siteVerification["baidu-site-verification"], "codeva-PublicBaidu1");
  assert.deepEqual(meta.adsense, { publisherId: "pub-1234567890123456", autoAds: true });

  const adsTxt = await get("/ads.txt");
  assert.equal(adsTxt.statusCode, 200);
  assert.equal(adsTxt.body, "google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n");
  const googleFile = await get("/googleabcdef123456.html");
  assert.equal(googleFile.statusCode, 200);
  assert.equal(googleFile.body, "google-site-verification: HtmlTokenValue123456\n");
  const baiduFile = await get("/baidu_verify_codeva-Abcd99.html");
  assert.equal(baiduFile.statusCode, 200);
  assert.match(baiduFile.body, /baidu_verify_codeva-Abcd99/);
  assert.doesNotMatch(baiduFile.body, /<script/i);

  const audit = await sql<{ action: string }[]>`SELECT action FROM audit_log WHERE actor = ${`dev:webmaster-${T}`} AND action IN ('settings.webmaster', 'settings.adsense') ORDER BY id`;
  assert.ok(audit.some((r) => r.action === "settings.webmaster"));
  assert.ok(audit.some((r) => r.action === "settings.adsense"));

  const off = await post("/api/admin/settings/adsense", { publisherId: "pub-1234567890123456", autoAds: false, serveAdsTxt: false });
  assert.equal(off.statusCode, 200);
  assert.equal((await get("/ads.txt")).statusCode, 404);
  assert.deepEqual((await get("/api/site/meta")).json().adsense, { publisherId: "pub-1234567890123456", autoAds: false });

  const rejected = await post("/api/admin/settings/ga4", { measurementId: "<script src=\"https://www.googletagmanager.com/gtag/js?id=G-TEST1234AB\"></script>", enabled: true });
  assert.equal(rejected.statusCode, 400);
  const missing = await post("/api/admin/settings/ga4", { measurementId: "", enabled: true });
  assert.equal(missing.statusCode, 400);

  const savedOff = await post("/api/admin/settings/ga4", { measurementId: "g-test1234ab", enabled: false });
  assert.equal(savedOff.statusCode, 200, savedOff.body);
  assert.equal(savedOff.json().measurementId, "G-TEST1234AB");
  assert.equal(savedOff.json().enabled, false);
  assert.equal((await get("/api/site/meta")).json().ga4, null);

  const savedOn = await post("/api/admin/settings/ga4", { measurementId: "G-TEST1234AB", enabled: true });
  assert.equal(savedOn.statusCode, 200, savedOn.body);
  assert.deepEqual(savedOn.json(), { measurementId: "G-TEST1234AB", enabled: true });
  assert.deepEqual((await get("/api/site/meta")).json().ga4, { measurementId: "G-TEST1234AB" });

  const ga4Audit = await sql<{ action: string }[]>`SELECT action FROM audit_log WHERE actor = ${`dev:webmaster-${T}`} AND action = 'settings.ga4'`;
  assert.ok(ga4Audit.length >= 1);

  const disabled = await post("/api/admin/settings/ga4", { measurementId: "G-TEST1234AB", enabled: false });
  assert.equal(disabled.statusCode, 200);
  assert.equal((await get("/api/site/meta")).json().ga4, null);
  assert.equal((await get("/api/admin/settings/ga4")).json().measurementId, "G-TEST1234AB");
});

test("disabled or unsupported sitemap submissions never claim success or send a request", async () => {
  stubFetch();
  config.indexNowSubmitEnabled = false;
  config.indexNowKey = "a".repeat(32);
  config.baiduPushEnabled = false;
  config.baiduPushToken = "secret-token-should-stay-server-side";

  const overview = (await get("/api/admin/settings/search")).json();
  assert.equal(JSON.stringify(overview).includes("secret-token-should-stay-server-side"), false);
  assert.equal(overview.submissions.baidu.configured, true);
  assert.equal(overview.submissions.baidu.enabled, false);

  const google = await post("/api/admin/settings/search/submit", { engine: "google" });
  assert.equal(google.statusCode, 400);
  assert.match(google.json().detail ?? google.body, /Google/);

  const indexNow = await post("/api/admin/settings/search/submit", { engine: "indexnow" });
  assert.equal(indexNow.statusCode, 200, indexNow.body);
  assert.equal(indexNow.json().submitted, false);
  assert.equal(indexNow.json().status, "disabled");

  const baidu = await post("/api/admin/settings/search/submit", { engine: "baidu" });
  assert.equal(baidu.statusCode, 200);
  assert.equal(baidu.json().submitted, false);
  assert.equal(baidu.json().status, "disabled");
  assert.equal(fetchCalls.length, 0, "disabled or unsupported submits must not hit the network");
});

test("an explicit IndexNow trigger uses the official endpoint when the valve is on", async () => {
  stubFetch();
  config.indexNowSubmitEnabled = true;
  config.indexNowKey = "b".repeat(32);
  const result = await post("/api/admin/settings/search/submit", { engine: "indexnow" });
  assert.equal(result.statusCode, 200, result.body);
  // A first inventory may be empty (no discovery changes) or sent; either way the only allowed host is IndexNow.
  if (result.json().submitted) {
    assert.ok(fetchCalls.length >= 1);
    assert.ok(fetchCalls.every((c) => c.url === "https://api.indexnow.org/indexnow"));
  } else {
    assert.equal(result.json().status, "empty");
    assert.equal(fetchCalls.length, 0);
  }
});
});
