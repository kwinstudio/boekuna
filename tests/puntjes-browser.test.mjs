// Puntjes op de i (Kwin 2026-12-13): the top bar slides away when you scroll down and comes back when you scroll up; every
// pop-up comes up from below, the invoice screen too, and goes back down; the search bar is readable and the page behind the
// search results stands still; a tile under a finger that starts to swipe is not left pressed; the old "Uren & ritten" screen
// and the old green/dark leftovers are gone on a phone. Runs in Chromium and WebKit.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {chromium,webkit} from 'playwright';

execFileSync(process.execPath,['scripts/build-app.mjs']);
const generated=fs.readFileSync('dist/app/index.html','utf8');
const browserName=process.env.BOOKUNA_BROWSER||'chromium';
const boot=`currentUser={...TEST_USER,email:'qa@example.test'};state=structuredClone(DEFAULT);
for(const key of ['contacts','services','invoices','expenses','transactions','hours','mileage','documents','bookings','plannedCash','settlements','audit'])state[key]=[];
state.company={...state.company,name:'Fictieve QA BV',address:'Teststraat 1',postal:'3011AA',city:'Rotterdam',kvk:'12345678',vat:'NL123456789B01',email:'qa@example.test',iban:'NL91ABNA0417164300'};
state.contacts=[{id:'c1',type:'customer',name:'Fictieve klant',email:'klant@example.test',address:'Klantstraat 2',postal:'3011AB',city:'Rotterdam'}];
const dayAgo=n=>{const x=new Date();x.setDate(x.getDate()-n);return localDateOnly(x)};
state.invoices=[];for(let k=0;k<24;k++)state.invoices.push({id:'i'+k,number:'2026-00'+(10+k),customerId:'c1',status:'sent',kind:'invoice',issueDate:dayAgo(k%20),dueDate:dayAgo(-14),lines:[{desc:'Fictieve dienst',qty:1,unit:100+k,unitLabel:'uur',vat:21}],payments:[]});
state.invoices[0].issueDate=dayAgo(40);state.invoices[0].dueDate=dayAgo(20);
state.expenses=[{id:'e1',date:dayAgo(0),vendor:'Kantoorwinkel',category:'office',exVat:50,vatRate:21}];
state.hours=[{id:'h1',date:dayAgo(1),hours:2,project:'Fictief project',desc:'Advies'}];
documentProcessingJobs=[];documentProcessingInitialized=true;documentProcessingConnectivityLost=false;documentProcessingFetchError=false;window.confirm=()=>true;enterApp();`;
const html=generated.replace('const TEST_MODE_NO_AUTH=false;','const TEST_MODE_NO_AUTH=true;').replace(/initAuth\(\);(?![\s\S]*initAuth\(\);)/,boot);
const types={'.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.woff2':'font/woff2'};
const server=http.createServer((req,res)=>{
  const p=new URL(req.url,'http://localhost').pathname;
  if(p.startsWith('/assets/')){const f=path.resolve('dist/app'+p);if(fs.existsSync(f)){res.setHeader('Content-Type',types[path.extname(f)]||'image/png');return res.end(fs.readFileSync(f))}res.writeHead(404);return res.end()}
  res.setHeader('Content-Type','text/html');res.end(html);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const browser=await (browserName==='webkit'?webkit:chromium).launch();
const errors=[];
const rgb=s=>(s.match(/[\d.]+/g)||[]).slice(0,3).map(Number);
const dark=s=>{const [r,g,b]=rgb(s);return r+g+b<200};

try{
  const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true,locale:'nl-NL'});
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(String(e)));
  page.setDefaultTimeout(5000);
  await page.goto(url+'/?motion=1&klopt=1&vegen=1',{waitUntil:'domcontentloaded'});
  await page.locator('#mainApp').waitFor();
  const away=()=>page.evaluate(()=>document.documentElement.classList.contains('bk-bar-away'));
  const scrollTo=async y=>{await page.evaluate(y=>window.scrollTo({top:y,behavior:'instant'}),y);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))};

  // 1. The top bar: away on the way down, back on the way up, always there at the top.
  await page.evaluate(()=>navigate('invoices'));
  await page.locator('#content .mobile-card-main').first().waitFor();
  assert.equal(await away(),false,'The bar is there at the top of a page');
  for(const y of [60,140,220,300])await scrollTo(y);
  assert.equal(await away(),true,'Scrolling down puts the bar away');
  const menu=page.locator('#mobileMenu');
  await page.waitForFunction(()=>Number(getComputedStyle(document.getElementById('mobileMenu')).opacity)===0);
  assert.equal(await menu.evaluate(e=>getComputedStyle(e).pointerEvents),'none','A hidden bar takes no taps');
  assert.equal(await page.locator('#quickNew').evaluate(e=>{const r=e.getBoundingClientRect();return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===e||e.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2))}),true,'The + stays where it is and can be tapped');
  for(const y of [280,250,220])await scrollTo(y);
  assert.equal(await away(),false,'Scrolling up brings the bar back');
  for(const y of [300,380])await scrollTo(y);
  assert.equal(await away(),true);
  await scrollTo(0);
  assert.equal(await away(),false,'At the top the bar is always there');
  for(const y of [100,200,300])await scrollTo(y);
  await page.evaluate(()=>navigate('expenses'));
  await page.waitForFunction(()=>!document.documentElement.classList.contains('bk-bar-away'));
  await scrollTo(0);

  // 2. The invoice screen comes up from below like every sheet, and goes back down.
  await page.evaluate(()=>navigate('invoices'));
  const row=page.locator('#content:not(.bk-peek) .mobile-card-main').first();
  await row.waitFor();await row.tap();
  const dialog=page.locator('#modalRoot .modal.invoice-page');
  await dialog.waitFor();
  assert.equal(await dialog.evaluate(e=>getComputedStyle(e).animationName),'boekuna-sheet-up','The invoice screen slides up, it does not grow out of the row');
  assert.equal(await dialog.evaluate(e=>e.classList.contains('motion-from-row')),false);
  await page.waitForFunction(()=>{const m=document.querySelector('#modalRoot .modal.invoice-page');return m&&Math.abs(m.getBoundingClientRect().top)<1});
  assert.equal(dark(await dialog.locator('.modal-head h3').evaluate(e=>getComputedStyle(e).color)),!(await page.evaluate(()=>document.documentElement.dataset.theme==='dark')),'The invoice title is ink on the light page (no white on grey)');
  await dialog.locator('.modal-close').tap();
  const ghost=page.locator('#modalRoot .motion-sheet-ghost .modal.invoice-page');
  await ghost.waitFor();
  assert.equal(await ghost.evaluate(e=>getComputedStyle(e).animationName),'boekuna-sheet-down','It slides back down when it closes');
  await page.waitForFunction(()=>!document.querySelector('#modalRoot').children.length);

  // 3. Search: readable bar, and the page behind the results stands still.
  await page.evaluate(()=>navigate('dashboard'));
  await page.locator('#content .r1d-action').first().waitFor();
  await page.locator('#globalSearchButton').tap();
  const input=page.locator('#headerSearchInput');await input.waitFor();
  assert.equal(dark(await input.evaluate(e=>getComputedStyle(e).color)),true,'You can read what you type');
  assert.equal(dark(await page.locator('.header-search-close').evaluate(e=>getComputedStyle(e).color))||rgb(await page.locator('.header-search-close').evaluate(e=>getComputedStyle(e).color))[2]>150,true,'Annuleer is readable');
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('bk-search-lock')),true);
  assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).overflowY),'hidden','The page behind the results cannot scroll');
  await page.evaluate(()=>closeHeaderSearch());
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('bk-search-lock')),false,'Closing search lets the page scroll again');
  assert.notEqual(await page.evaluate(()=>getComputedStyle(document.documentElement).overflowY),'hidden');

  // 4. A finger that starts to swipe is not pressing.
  const tile=page.locator('#content:not(.bk-peek) .r1d-tile').first();
  await tile.waitFor();
  await tile.evaluate(e=>{
    const r=e.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
    e.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,pointerType:'touch',isPrimary:true,clientX:x,clientY:y}));
    const touch=dx=>{try{return [new Touch({identifier:1,target:e,clientX:x+dx,clientY:y})]}catch(_){return null}};
    const fire=(type,dx)=>{const t=touch(dx);if(!t){const ev=new Event(type,{bubbles:true});ev.touches=[{clientX:x+dx,clientY:y}];e.dispatchEvent(ev);return}e.dispatchEvent(new TouchEvent(type,{bubbles:true,touches:t,targetTouches:t,changedTouches:t}))};
    window.__pressedBefore=e.classList.contains('is-pressed');
    fire('touchstart',0);fire('touchmove',-30);
  });
  assert.equal(await page.evaluate(()=>window.__pressedBefore),true,'A finger down presses the tile');
  assert.equal(await tile.evaluate(e=>e.classList.contains('is-pressed')),false,'Moving the finger lets the tile go');

  // 5. Old leftovers: one place for hours on a phone, chosen chips are ink capsules.
  await page.evaluate(()=>navigate('hours'));
  assert.equal(await page.evaluate(()=>page),'trips','The old Uren & ritten screen is gone on a phone');
  await page.evaluate(()=>navigate('dashboard'));
  await page.locator('#content:not(.bk-peek) .r1d-alert').first().tap();
  const chosen=page.locator('#modalRoot .send-channel.on').first();
  await chosen.waitFor();
  const chip=await chosen.evaluate(e=>{const c=getComputedStyle(e);return {bg:c.backgroundColor,radius:parseFloat(c.borderTopLeftRadius),h:e.getBoundingClientRect().height}});
  assert.equal(dark(chip.bg),true,'The chosen chip is ink, not the old green: '+chip.bg);
  assert.ok(chip.radius>=22&&Math.round(chip.h)===44,'Chips are 44 px capsules');
  await page.evaluate(()=>closeModal());
  await context.close();
  assert.deepEqual(errors,[],'No script errors');
  console.log('puntjes-browser ok ('+browserName+')');
}finally{await browser.close();server.close()}
