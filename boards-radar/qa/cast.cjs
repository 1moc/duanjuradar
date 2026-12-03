const { chromium } = require('playwright-core');
const qaRoot = __dirname;
const siteDir = require('node:path').resolve(qaRoot, '../_site');
const captureDir = require('node:path').join(qaRoot, 'captures');
require('node:fs').mkdirSync(captureDir, { recursive: true });
const {pathToFileURL}=require('node:url'),path=require('node:path'),assert=require('node:assert/strict');
const base=pathToFileURL(siteDir+'/').href;
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
 const ctx=await browser.newContext({offline:true,viewport:{width:1440,height:970}});
 const p=await ctx.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 async function checkPage(){
  await p.locator('h1').waitFor();
  const imgs=await p.locator('img').evaluateAll(async imgs=>{await Promise.all(imgs.map(i=>i.decode().catch(()=>{})));return imgs.every(i=>i.naturalWidth);});assert(imgs);
  await p.setViewportSize({width:390,height:844});assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'mobile '+p.url());await p.setViewportSize({width:1440,height:970});
 }
 await p.goto(base+'actors.html');await checkPage();
 await p.screenshot({path:captureDir+'/10-演员榜.png',fullPage:true});
 await p.getByRole('searchbox').fill('李柯以');
 await p.locator('tbody .personname').getByText('李柯以',{exact:true}).or(p.locator('tbody .personname').filter({hasText:'李柯以'})).first().click();
 await checkPage();assert.equal(await p.locator('h1').textContent(),'李柯以');
 assert.deepEqual((await p.locator('article.film p:first-of-type').allTextContents()).sort(),['饰 容遇','饰 姜岁','饰 江春水','饰 许愿愿'].sort());
 await p.screenshot({path:captureDir+'/11-演员档案-李柯以.png',fullPage:true});
 await p.locator('.film .drama').first().click();await p.locator('.crumb a').click();assert.equal(await p.locator('h1').textContent(),'李柯以');
 await p.locator('.profilecrumb a').click();assert.equal(await p.getByRole('searchbox').inputValue(),'李柯以');
 await p.goto(base+'detail.html?id=7694653385668037657');await checkPage();
 assert.equal(await p.locator('.rank-record tbody tr').count(),4);assert.equal(await p.locator('.watch').first().getAttribute('href'),'https://hongguoduanju.com/player/7694653385668037657');
 assert.equal(await p.locator('.credit-entry').count(),15);assert.match(await p.locator('.credit-entry').first().innerText(),/王志欣\s*饰 王妈/);
 await p.getByRole('button',{name:'名次',exact:true}).click();assert.match(await p.locator('#chartnote').innerText(),/期有名次/);
 await p.screenshot({path:captureDir+'/12-剧集详情-王妈.png',fullPage:true});
 await p.locator('.credit-entry').first().click();assert.equal(await p.locator('h1').textContent(),'王志欣');await p.locator('.profilecrumb a').click();assert.match(await p.locator('h1').textContent(),/王妈/);
 await p.goto(base+'journal.html');const check=await p.evaluate(()=>ISSUES.flatMap(i=>i.picks.map(x=>[x.plot,x.highlight,x.reason,x.verdict].every(Boolean))));assert(check.every(Boolean));assert.equal(check.length,55);
 const editorial=p.locator('.reading').first();await editorial.scrollIntoViewIfNeeded();await editorial.screenshot({path:captureDir+'/13-期刊选读.png'});
 assert.deepEqual(errors,[]);console.log('Actors, profiles, episode entry, historical rank panels, cast navigation, 55 editorial entries and mobile layouts passed.');
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
