// Opens the site's main pages and machine exits and checks each answers: the whole-site check after a
// deploy, and CI's check of the built site on an empty database.
//   node scripts/smoke.ts [--base http://localhost:3000]
import { SITE } from "@aihot/site";

const at = process.argv.indexOf("--base");
const base = (at > 0 ? process.argv[at + 1] : process.env.SITE_URL) ?? "http://localhost:3000";

const PAGES = ["/", "/all", "/hot", "/daily", "/daily/archive", "/topics", "/starred", "/agent", "/about", "/changelog", "/feedback", "/terms", "/privacy", "/more", "/admin/login", "/boards", "/boards/lists", "/boards/actors", "/boards/movers", "/boards/potential", "/boards/tags", "/boards/structure", "/boards/library", "/boards/journal", "/boards/downloads", "/boards-app/index.html"];
const MACHINE: Array<[path: string, type: RegExp]> = [
  ["/api/health", /json/],
  ["/api/drama-boards/overview", /json/],
  ["/api/v1/items", /json/],
  ["/api/v1/hot-topics", /json/],
  ["/api/v1/selected/snapshot", /json/],
  ["/feed.xml", /xml/],
  ["/feed/all.xml", /xml/],
  ["/llms.txt", /text\/plain/],
  ["/robots.txt", /text\/plain/],
  ["/sitemap.xml", /xml/],
  ["/manifest.webmanifest", /manifest/],
  ["/openapi-v1.json", /json/],
  ["/og/site.png", /image\/png/],
  ["/icon.png", /image\/png/],
  ["/favicon.ico", /icon/],
];

let failed = 0;
async function check(path: string, expect: (res: Response, body: string) => string | null) {
  try {
    const res = await fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(30_000) });
    const body = res.headers.get("content-type")?.startsWith("image/") ? "" : await res.text();
    const problem = res.status !== 200 ? `HTTP ${res.status}` : expect(res, body);
    console.log(`${problem ? "✗" : "✓"} ${path}${problem ? `  ${problem}` : ""}`);
    if (problem) failed += 1;
  } catch (error) {
    console.log(`✗ ${path}  ${String(error)}`);
    failed += 1;
  }
}

// Pages write the name as HTML text: a name such as "MyF&B" appears as "MyF&amp;B".
const htmlName = SITE.name.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
for (const path of PAGES) await check(path, (_res, body) => (body.includes(SITE.name) || body.includes(htmlName) ? null : `the page does not name ${SITE.name}`));
// Embedded workspace pages must render in an iframe: text/html, never attachment or octet-stream.
// Earlier production smoke only checked that the body mentioned the site name, and missed this.
const EMBED_HTML = [
  "/boards-app/index.html",
  "/boards-app/boards.html",
  "/boards-app/actors.html",
  "/boards-app/movers.html",
  "/boards-app/potential.html",
  "/boards-app/tags.html",
  "/boards-app/structure.html",
  "/boards-app/library.html",
  "/boards-app/journal.html",
  "/boards-app/downloads.html",
];
function embedHtmlProblem(res: Response, body: string): string | null {
  const type = res.headers.get("content-type") ?? "";
  if (!/^\s*text\/html\s*(?:;|$)/i.test(type)) return `content-type ${type || "(missing)"}`;
  const disposition = res.headers.get("content-disposition") ?? "";
  if (/^\s*attachment\b/i.test(disposition)) return `content-disposition ${disposition}`;
  if (!(body.includes(SITE.name) || body.includes(htmlName))) return `the page does not name ${SITE.name}`;
  return null;
}
for (const path of EMBED_HTML) await check(path, embedHtmlProblem);
// Generated boards-app data is not part of the source snapshot. A deploy that has published it
// must still serve JSON with latest_date; a source tree answers 404.
{
  const path = "/boards-app/data/manifest.json";
  try {
    const res = await fetch(base + path, { redirect: "manual", signal: AbortSignal.timeout(30_000) });
    const body = await res.text();
    let problem: string | null = null;
    if (res.status === 404) problem = null;
    else if (res.status !== 200) problem = `HTTP ${res.status}`;
    else if (!/application\/json/i.test(res.headers.get("content-type") ?? "")) problem = `content-type ${res.headers.get("content-type") || "(missing)"}`;
    else {
      try {
        const data = JSON.parse(body) as { sources?: Array<{ latest_date?: string }> };
        if (!data.sources?.[0]?.latest_date) problem = "manifest missing latest_date";
      } catch {
        problem = "manifest is not JSON";
      }
    }
    console.log(`${problem ? "✗" : "✓"} ${path}${problem ? `  ${problem}` : ""}`);
    if (problem) failed += 1;
  } catch (error) {
    console.log(`✗ ${path}  ${String(error)}`);
    failed += 1;
  }
}

// Desktop sidebar sections are rendered in the document even when CSS hides them on phones.
// Section titles follow apps/web/app/components/shell/nav.ts (阅读与查数, then 我的与站点).
const navPaths = ["/", "/boards"];
function navOrderProblem(body: string): string | null {
  const titles: string[] = [];
  const re = /px-2\.5 pb-1 pt-3\.5 text-ui-caption-sm text-ink-4">([^<]+)<\/div>/g;
  for (const m of body.matchAll(re)) titles.push(m[1]!.trim());
  const workspace = titles.indexOf("阅读与查数");
  const more = titles.indexOf("我的与站点");
  if (workspace < 0 || more < 0) return `sidebar sections ${titles.join(" | ") || "(none)"}`;
  if (!(workspace < more)) return `order ${titles.join(" → ")}`;
  return null;
}
for (const path of navPaths) await check(path, (_res, body) => navOrderProblem(body));

for (const [path, type] of MACHINE) await check(path, (res) => (type.test(res.headers.get("content-type") ?? "") ? null : `content-type ${res.headers.get("content-type")}`));
// MCP: the handshake answers with the site's server name.
const mcp = await fetch(`${base}/api/mcp`, {
  method: "POST",
  headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "smoke", version: "1" } } }),
}).then((r) => r.text()).catch((e) => String(e));
const mcpOk = mcp.includes(`"name":"${SITE.mcpPrefix}"`);
console.log(`${mcpOk ? "✓" : "✗"} /api/mcp initialize${mcpOk ? "" : `  ${mcp.slice(0, 200)}`}`);
if (!mcpOk) failed += 1;

console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
process.exit(failed ? 1 : 0);
