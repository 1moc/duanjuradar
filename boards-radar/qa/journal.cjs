const { chromium } = require('playwright-core');
const qaRoot = __dirname;
const siteDir = require('node:path').resolve(qaRoot, '../_site');
const captureDir = require('node:path').join(qaRoot, 'captures');
require('node:fs').mkdirSync(captureDir, { recursive: true });
const {pathToFileURL,fileURLToPath}=require('node:url'),path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
 const b=await chromium.launch({headless:true});
 try{
 const c=await b.newContext({viewport:{width:1440,height:1000},offline:true});const p=await c.newPage(),errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 const base=pathToFileURL(siteDir+'/').href;
 await p.goto(base+'index.html');await p.locator('nav a[href="journal.html"]').click();
 await p.locator('.journal-cover h2').waitFor({timeout:5000});
 const all=await p.evaluate(()=>window.ISSUES.map(i=>({id:i.id,type:i.type,head:i.headline})));
 assert.equal(all.length,47);
 for(const i of all){
 await p.goto(base+'journal.html?type='+i.type+'&issue='+i.id);
 assert.equal(await p.locator('.journal-cover h2').textContent(),i.head);
 const md=await p.locator('.issuelinks [download]').getAttribute('href');assert(fs.readFileSync(fileURLToPath(new URL(md,base)),'utf8').includes(i.head));
 }
 for(const [type,n] of [['day','日报'],['week','周报'],['month','月报']]){
 await p.getByRole('button',{name:n,exact:true}).click();
 await p.waitForURL(u=>u.searchParams.get('type')===type);await p.locator('.journal-cover h2').waitFor();
 await p.screenshot({path:captureDir+'/期刊-'+n+'.png'});
 const opts=await p.locator('#edition option').count();assert.equal(opts,{day:39,week:6,month:2}[type]);
 await p.locator('#edition').selectOption({index:opts-1});await p.waitForURL(u=>u.searchParams.get('issue')===all.filter(x=>x.type===type).at(-1).id);const head=await p.locator('.journal-cover h2').textContent();
 await p.locator('.reading a.drama').first().click();await p.getByText('返回观察期刊').click();
 assert.equal(await p.locator('.journal-cover h2').textContent(),head);
 await p.setViewportSize({width:390,height:844});assert(await p.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
 await p.setViewportSize({width:1440,height:1000});
 }
 assert.deepEqual(errors,[]);console.log('All 47 dated issues, archived files, edition switching, detail return, responsive layout and screenshots passed.');
 }finally{await b.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
