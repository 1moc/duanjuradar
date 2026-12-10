// Production SSR with a local health stub. Failure case: machine entry points for weekly and monthly
// reports exist but cannot be found from the access page.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import * as cheerio from 'cheerio';
import { MCP_TOOL_NAMES, mcpToolName } from '@aihot/contracts/mcp';
import { fakeApi, startWebServer, type WebServer } from './web-server.ts';

let web: WebServer;
const api = fakeApi((url) => (url.pathname === '/api/health' ? { ok: true } : undefined));
before(async () => { web = await startWebServer(api); });
after(() => web.stop());

for (const [tab, names] of [
  ['rss', ['/feed/daily.xml', '/feed/weekly.xml', '/feed/monthly.xml']],
  ['api', ['/api/v1/dailies/latest', '/api/v1/weeklies/latest', '/api/v1/monthlies/latest']],
  ['mcp', [MCP_TOOL_NAMES.daily, MCP_TOOL_NAMES.weekly, MCP_TOOL_NAMES.monthly]],
] as const) {
  test(`the ${tab} panel exposes all report entry points`, async () => {
    const response = await fetch(`${web.origin}/agent?tab=${tab}`);
    assert.equal(response.status, 200, web.logs());
    const panel = cheerio.load(await response.text())('#agent-panel').text();
    for (const name of names) assert.ok(panel.includes(name), `${tab} panel omits ${name}`);
  });
}

test('the agent page names short-drama boards on MCP, RSS and API', async () => {
  const pages = [
    ['/agent', [mcpToolName('get_boards'), '8 个工具', '周报、月报和短剧榜单']],
    ['/agent?tab=rss', ['/feed/boards.xml', '短剧榜单', '按来源顺序', '周报、月报和短剧榜单']],
    ['/agent?tab=api', ['/api/drama-boards/lists', '短剧榜单的路径是 /api/drama-boards', 'topic=专题名', '周报、月报和短剧榜单']],
  ] as const;
  for (const [path, names] of pages) {
    const response = await fetch(`${web.origin}${path}`);
    assert.equal(response.status, 200, web.logs());
    const html = await response.text();
    for (const name of names) assert.ok(html.includes(name), `${path} omits ${name}`);
  }
});
