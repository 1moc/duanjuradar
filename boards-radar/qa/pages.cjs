const { chromium } = require('playwright-core');
const qaRoot = __dirname;
const siteDir = require('node:path').resolve(qaRoot, '../_site');
const captureDir = require('node:path').join(qaRoot, 'captures');
require('node:fs').mkdirSync(captureDir, { recursive: true });
const {pathToFileURL}=require('node:url'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
const b=await chromium.launch({headless:true});
try{
const c=await b.newContext({viewport:{width:1440,height:950},offline:true});
const p=await c.newPage(),errors=[];
p.on('pageerror',e=>errors.push(e.message));
const site=pathToFileURL(siteDir+'/').href;
const names={index:'01-总览面板',boards:'02-榜单',movers:'03-飙升',potential:'04-潜力新剧',tags:'05-题材',structure:'06-内容结构',library:'07-剧集库',downloads:'08-数据下载'};
for(const [key,name] of Object.entries(names)){
 await p.goto(site+key+'.html');await p.locator('h1').waitFor({timeout:4000});assert.equal(await p.locator('nav [aria-current]').count(),1);
 assert(await p.locator('img').evaluateAll(imgs=>imgs.every(i=>i.complete&&i.naturalWidth>0)));
 await p.screenshot({path:captureDir+'/viewport-'+key+'.png'});
 await p.screenshot({path:captureDir+'/'+name+'.png',fullPage:true});
 await p.setViewportSize({width:390,height:844});
 assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'mobile '+key);
 await p.setViewportSize({width:1440,height:950});
 if(key!=='downloads'){await p.locator('a.drama').first().click();await p.locator('canvas').waitFor();await p.locator('.crumb a').click();assert.equal(new URL(p.url()).pathname.split('/').at(-1),key+'.html');}
 console.log('Offline navigation, mobile bounds, screenshot:',key);
}
await p.goto(site+'boards.html');await p.getByRole('button',{name:'真人榜',exact:true}).click();await p.getByRole('searchbox').fill('少夫人');await p.locator('tbody .drama').first().click();await p.locator('.crumb a').click();assert.equal(await p.getByRole('searchbox').inputValue(),'少夫人');
await p.goto(site+'movers.html');for(const v of await p.locator('[data-key="metric"] option').evaluateAll(a=>a.map(o=>o.value))){await p.locator('select[data-key="metric"]').selectOption(v);assert(await p.locator('tbody tr').count()>0);}
await p.goto(site+'potential.html');await p.getByRole('button',{name:'漫剧',exact:true}).click();assert.match(await p.locator('tbody tr').first().innerText(),/漫剧/);
await p.goto(site+'tags.html');await p.locator('select[data-key="tag"]').selectOption('都市');assert.match(await p.locator('.block').nth(2).innerText(),/本榜名次/);
await p.goto(site+'structure.html');await p.getByRole('button',{name:'按热度占比'}).click();assert.match(await p.locator('.bars').first().innerText(),/%/);
await p.goto(site+'library.html');await p.getByRole('button',{name:'当日未上榜',exact:true}).click();await p.getByRole('button',{name:'下一页'}).click();await p.locator('tbody .drama').first().click();await p.getByRole('button',{name:'名次',exact:true}).click();assert.match(await p.locator('#chartnote').innerText(),/期有名次/);await p.locator('.crumb a').click();assert.match(await p.locator('.pagination b').innerText(),/^2 /);
await p.goto(site+'detail.html?id=7704577081954274328&from=movers');await p.getByRole('button',{name:'名次',exact:true}).click();await p.locator('#rankboard select').selectOption('real');assert.match(await p.locator('#chartnote').innerText(),/真人榜/);await p.locator('#rankboard select').selectOption('hot');await p.screenshot({path:captureDir+'/09-名次趋势.png',fullPage:true});await p.getByRole('button',{name:'收藏',exact:true}).click();assert.match(await p.locator('#chartnote').innerText(),/观测值/);
assert.deepEqual(errors,[]);console.log('Data filters, metric switching, historic drama rank graph, detail return state passed.');
}finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
