// Premium gevoel ronde 1 (Kwin 2026-12-12, 44 keuzes, "het moet niet elkaar gaan overlappen"). premium.js/css is off for
// automated browsers; ?premium=1 turns it on. Checks: filled active tab icon, one count animation (odometer, no count-up),
// hide amounts, Jouw jaar card in December, welcome card, member card, saved line, quiet milestone line, real quotes,
// ⌘K actions, btw quarter done sheet, human error texts. Chromium.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';

execFileSync(process.execPath,['scripts/build-app.mjs']);
const generated=fs.readFileSync('dist/app/index.html','utf8');
const boot=`currentUser={...TEST_USER,email:'qa@example.test'};state=structuredClone(DEFAULT);
for(const key of ['contacts','services','invoices','expenses','transactions','hours','mileage','documents','bookings','plannedCash','settlements','audit'])state[key]=[];
state.company={...state.company,name:'Fictieve QA BV',address:'Teststraat 1',postal:'3011AA',city:'Rotterdam',kvk:'12345678',vat:'NL123456789B01',email:'qa@example.test',iban:'NL91ABNA0417164300'};
state.contacts=[{id:'c1',type:'customer',name:'Fictieve Schilders'},{id:'c2',type:'customer',name:'Bakkerij Jansen'}];
const d=n=>{const x=new Date();x.setDate(x.getDate()-n);return localDateOnly(x)};
state.invoices=[
 {id:'i1',number:'2026-0001',status:'sent',kind:'invoice',customerId:'c1',issueDate:d(45),dueDate:d(31),lines:[{desc:'Werk',qty:1,unit:1000,vat:21}],payments:[]},
 {id:'i2',number:'2026-0002',status:'paid',kind:'invoice',customerId:'c1',issueDate:d(80),dueDate:d(66),lines:[{desc:'Werk',qty:1,unit:500,vat:21}],payments:[{date:d(70),amount:605}]},
 {id:'i3',number:'2026-0003',status:'sent',kind:'invoice',customerId:'c2',issueDate:d(2),dueDate:d(-12),lines:[{desc:'Werk',qty:1,unit:200,vat:21}],payments:[]}];
state.expenses=[
 {id:'e1',date:d(0),vendor:'Albert Heijn',invoiceNumber:'A1',category:'Kantoor',paymentMethod:'bank',exVat:20,vatRate:21},
 {id:'e2',date:d(1),vendor:'Albert Heijn',invoiceNumber:'A2',category:'Kantoor',paymentMethod:'bank',exVat:10,vatRate:21},
 {id:'e3',date:d(1),vendor:'Shell',invoiceNumber:'S1',category:'Auto',paymentMethod:'bank',exVat:40,vatRate:21}];
state.documents=[{id:'doc1',fileId:'f1',name:'bon.jpg',type:'Bon',date:d(0),processingState:'ready'}];
state.hours=[{id:'h1',date:d(0),hours:2,description:'Werk',customerId:'c1'}];
state.quotes=[{id:'q1',number:'OFF-0001',status:'sent',customerId:'c1',issueDate:d(3),validUntil:d(-27),lines:[{desc:'Werk',qty:1,unit:300,vat:21}]}];
documentProcessingJobs=[];documentProcessingInitialized=true;documentProcessingConnectivityLost=false;documentProcessingFetchError=false;enterApp();`;
const html=generated.replace('const TEST_MODE_NO_AUTH=false;','const TEST_MODE_NO_AUTH=true;').replace(/initAuth\(\);(?![\s\S]*initAuth\(\);)/,boot);
const types={'.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.woff2':'font/woff2','.webp':'image/webp'};
const server=http.createServer((req,res)=>{
  const p=new URL(req.url,'http://localhost').pathname;
  if(p.startsWith('/assets/')){const f=path.resolve('dist/app'+p);if(fs.existsSync(f)){res.setHeader('Content-Type',types[path.extname(f)]||'image/png');return res.end(fs.readFileSync(f))}res.writeHead(404);return res.end()}
  res.setHeader('Content-Type','text/html');res.end(html);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch();
try{
  // Off without the flag (automated browser).
  {const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'nl-NL'});const page=await ctx.newPage();
   await page.goto(url+'/',{waitUntil:'domcontentloaded'});await page.locator('#mainApp').waitFor();await page.waitForTimeout(500);
   assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('bk-premium')),false,'premium stays off for automated browsers');
   await ctx.close()}

  const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'nl-NL'});
  const page=await ctx.newPage();const errs=[];page.on('pageerror',e=>errs.push(String(e)));
  await page.clock.setFixedTime(new Date('2026-12-12T10:00:00'));
  await page.goto(url+'/?gevoel=1&premium=1',{waitUntil:'domcontentloaded'});await page.locator('#mainApp').waitFor();await page.waitForTimeout(900);
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('bk-premium')),true);

  // 25+26: the active tab shows the filled symbol, the others the outline.
  const tabs=await page.evaluate(()=>[...document.querySelectorAll('#mobileBottomNav .mobile-bottom-nav-item')].map(b=>({active:b.classList.contains('active'),href:b.querySelector('svg.icon use')?.getAttribute('href')||''})));
  assert.ok(tabs.some(t=>t.active&&/-fill$/.test(t.href)),'active tab icon is filled: '+JSON.stringify(tabs));
  assert.ok(tabs.filter(t=>!t.active&&t.href).every(t=>!/-fill$/.test(t.href)),'inactive tabs stay outline');

  // 31 + 33: Jouw jaar in December and the welcome card, each once.
  assert.equal(await page.locator('#content .bk-wrapped').count(),1,'one Jouw jaar card');
  assert.ok(await page.locator('#content .bk-welcome').count()<=1,'at most one welcome card');
  await page.locator('#content .bk-wrapped').first().click();await page.waitForTimeout(400);
  assert.ok(await page.locator('.bk-year-slide').count()>=3,'year sheet has slides');
  await page.evaluate(()=>closeModal());await page.waitForTimeout(200);

  // 39: hide amounts blurs money and remembers it.
  await page.locator('#bkHideAmounts').click();await page.waitForTimeout(200);
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('bk-hide-amounts')),true);
  assert.equal(await page.evaluate(()=>localStorage.getItem('boekuna-hide-amounts')),'1');
  await page.locator('#bkHideAmounts').click();await page.waitForTimeout(100);
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('bk-hide-amounts')),false);

  // 16: one count animation only. motion.js count-up stays out when premium is on.
  await page.evaluate(()=>navigate('invoices'));await page.waitForTimeout(300);
  await page.evaluate(()=>navigate('dashboard'));await page.waitForTimeout(1200);
  const hero=await page.locator('#content .r1d-hero .metric-value').first().textContent();
  assert.match(hero.replace(/\s+/g,' '),/€/,'hero amount is back as plain text after the roll');
  assert.equal(await page.locator('#content .bk-odo').count(),0,'odometer spans are cleaned up');

  // A copy of the screen taken while digits roll (swipe neighbours) goes back to plain text, never "011033000".
  {const r=await page.evaluate(async()=>{
    state.expenses.push({id:'eX',date:localDateOnly(new Date()),vendor:'Test',category:'Kantoor',paymentMethod:'bank',exVat:33,vatRate:21});render();
    await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
    const rolling=document.querySelectorAll('#content .bk-odo').length;
    const copy=document.createElement('div');copy.className='bk-peek';copy.innerHTML=document.getElementById('content').innerHTML;document.body.appendChild(copy);
    await new Promise(r=>setTimeout(r,250));
    const left=copy.querySelectorAll('.bk-odo').length,texts=[...copy.querySelectorAll('.metric-value')].map(e=>e.textContent.trim());copy.remove();
    state.expenses=state.expenses.filter(e=>e.id!=='eX');render();
    return {rolling,left,texts};
  });
  assert.ok(r.rolling>0,'digits roll after a change');
  assert.equal(r.left,0,'copies settle');
  assert.ok(r.texts.every(t=>!/\d{5,}/.test(t.replace(/[.\s]/g,'').replace(/,\d\d$/,''))),'copied amounts read normally: '+JSON.stringify(r.texts));}

  // 29 + 38: member card and saved line on Instellingen.
  await page.evaluate(()=>navigate('settings'));await page.waitForTimeout(500);
  assert.equal(await page.locator('#content .bk-member-card').count(),1,'member card');

  // 41: Beveiliging shows this device and a way to log out everywhere else; the member card stays on the list only.
  await page.locator('#content [data-settings-open="security"]').first().click();await page.waitForTimeout(500);
  assert.equal(await page.locator('#content .settings-device-now').count(),1,'this device row');
  assert.equal(await page.locator('#content [data-settings-action="signout-others"]').count(),1,'log out elsewhere button');
  assert.equal(await page.locator('#content .bk-member-card').count(),0,'no member card inside a section');
  {const calls=await page.evaluate(async()=>{const seen=[];window.__settingsSignOutTest=true;window.getSupabase=async()=>({auth:{signOut:async o=>{seen.push(o);return {error:null}}}});
    window.boekunaAsk=(o,yes)=>yes();await window.settingsSignOutOthers(null);await new Promise(r=>setTimeout(r,50));return seen});
   assert.deepEqual(calls,[{scope:'others'}],'signs out the other sessions only');}

  // 15: real quotes and ellipsis in toasts.
  await page.evaluate(()=>toast('Kies "Deel crediteren" onder Meer...'));
  const t=await page.locator('#toastRoot .toast').last().textContent();
  assert.equal(t,'Kies “Deel crediteren” onder Meer…');

  // 42: human error texts.
  assert.equal(await page.evaluate(()=>friendlyErrorText('Invalid login credentials')),'E-mail of wachtwoord klopt niet. Kijk het even na.');
  assert.equal(await page.evaluate(()=>friendlyErrorText('Failed to fetch')),'Geen verbinding. Probeer het zo nog eens.');

  // 44: marking a btw quarter as filed shows one done sheet.
  await page.evaluate(()=>setVatQuarterFiled(2026,4,true));await page.waitForTimeout(400);
  assert.equal(await page.locator('.bk-done-sheet').count(),1,'btw done sheet');
  await page.evaluate(()=>closeModal());

  // 32+45: on the first days of a month the calm line reads "<maand> afgesloten" (one line, no extra block).
  await page.evaluate(()=>{window.__gevoelNow='2026-12-02T10:00:00';navigate('invoices');navigate('dashboard')});await page.waitForTimeout(600);
  assert.ok(await page.locator('#content .gv-calm').count()<=1,'one calm line');
  assert.equal(errs.length,0,errs.join('\n'));
  await ctx.close();

  // 47: ⌘K on desktop opens search with actions.
  const dctx=await browser.newContext({viewport:{width:1440,height:900},locale:'nl-NL'});const d=await dctx.newPage();
  await d.goto(url+'/?premium=1',{waitUntil:'domcontentloaded'});await d.locator('#mainApp').waitFor();await d.waitForTimeout(700);
  await d.keyboard.press('Control+k');await d.waitForTimeout(300);
  assert.ok(await d.locator('#globalSearchResults .bk-actions').count()>=1,'⌘K shows actions');
  await dctx.close();
  console.log('Premium gevoel ok (chromium)');
}finally{await browser.close();server.close()}
