// App motion (motion.js/.css): page entrance, counting totals, success check, "Betaald" pop.
// Motion is off for automated browsers; ?motion=1 turns it on here. Runs in Chromium and WebKit.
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
const motionDay=new Date().toISOString().slice(0,10);
state.invoices=[{id:'i1',number:'2026-0001',customerId:'c1',status:'sent',kind:'invoice',issueDate:motionDay,dueDate:motionDay,lines:[{desc:'Fictieve dienst',qty:12,unit:100,unitLabel:'uur',vat:21}],payments:[]}];
state.expenses=[{id:'e1',date:motionDay,vendor:'Kantoorwinkel',category:'office',exVat:50,vatRate:21}];
documentProcessingJobs=[];documentProcessingInitialized=true;documentProcessingConnectivityLost=false;documentProcessingFetchError=false;window.confirm=()=>true;enterApp();`;
const html=generated.replace('const TEST_MODE_NO_AUTH=false;','const TEST_MODE_NO_AUTH=true;').replace(/initAuth\(\);(?![\s\S]*initAuth\(\);)/,boot);
const types={'.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.woff2':'font/woff2','.ttf':'font/ttf'};
const server=http.createServer((req,res)=>{
  const p=new URL(req.url,'http://localhost').pathname;
  if(p.startsWith('/assets/')){const f=path.resolve('dist/app'+p);if(fs.existsSync(f)){res.setHeader('Content-Type',types[path.extname(f)]||'image/png');return res.end(fs.readFileSync(f))}res.writeHead(404);return res.end()}
  res.setHeader('Content-Type','text/html');res.end(html);
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const url='http://127.0.0.1:'+server.address().port;
const browser=await (browserName==='webkit'?webkit:chromium).launch();
const errors=[];

async function openApp({width=1440,height=900,motion=true,reducedMotion='no-preference'}={}){
  const context=await browser.newContext({viewport:{width,height},locale:'nl-NL',reducedMotion});
  const page=await context.newPage();
  page.on('pageerror',e=>errors.push(String(e)));
  page.setDefaultTimeout(5000);
  await page.goto(url+(motion?'/?motion=1':'/'),{waitUntil:'domcontentloaded'});
  await page.locator('#mainApp').waitFor();
  return {context,page};
}
const kpis=page=>page.evaluate(()=>[...document.querySelectorAll('#content .metric-value')].map(e=>e.textContent));

try{
  // Tests and screenshots see the still app.
  const still=await openApp({motion:false});
  assert.equal(await still.page.evaluate(()=>document.documentElement.classList.contains('boekuna-motion')),false,'No motion for automated browsers');
  const finalValues=await kpis(still.page);
  assert.ok(finalValues.some(v=>/1\.200,00/.test(v)),'Fixture shows a real total: '+finalValues.join(' | '));
  await still.context.close();

  // Desktop: totals count up and end on exactly the same text; a new page eases in once.
  const {context,page}=await openApp();
  assert.equal(await page.evaluate(()=>document.documentElement.classList.contains('boekuna-motion')),true);
  await page.waitForFunction(values=>JSON.stringify([...document.querySelectorAll('#content .metric-value')].map(e=>e.textContent))===JSON.stringify(values),finalValues,{timeout:3000});
  await page.evaluate(()=>navigate('invoices'));
  assert.equal(await page.locator('#content.motion-enter').count(),1,'New page eases in');
  await page.waitForFunction(()=>!document.getElementById('content').classList.contains('motion-enter'),null,{timeout:3000});
  await page.evaluate(()=>render());
  assert.equal(await page.locator('#content.motion-enter').count(),0,'Re-rendering the same page stays still');

  // Registering a payment pops the status that just became "Betaald"; the toast gets a check mark.
  await page.evaluate(()=>{const i=state.invoices[0];i.payments=[{id:'p1',date:i.issueDate,amount:1452,method:'bank'}];i.status='paid';render();toast('Betaling opgeslagen')});
  assert.ok(await page.locator('#content .badge.motion-paid',{hasText:'Betaald'}).count()>=1,'Paid status pops');
  assert.equal(await page.locator('#toastRoot .toast.motion-success .motion-check').count(),1,'Success toast has a check');
  await page.evaluate(()=>toast('Kon niet opslaan'));
  assert.equal(await page.locator('#toastRoot .toast.motion-success').count(),1,'Error toasts get no check');
  await context.close();

  // Overview stays calm: one trend line on profit, quiet mini-charts, no ring or split bar.
  {
    const {context,page}=await openApp();
    await page.waitForTimeout(900);
    assert.ok(await page.locator('.dashboard-kpi-profit .motion-kpi-extra .motion-trend').count()===1,'Profit shows a trend');
    assert.equal(await page.locator('#content .motion-trend').count(),1,'Only profit shows a trend');
    assert.equal(await page.locator('#content .motion-ring, #content .motion-split').count(),0,'No ring or split bar');
    assert.ok(await page.locator('.dashboard-kpi .motion-spark-wrap').count()>=3,'Mini-charts on profit, revenue and costs');
    await page.evaluate(()=>{state.expenses.push({id:'e-new',date:new Date().toISOString().slice(0,10),vendor:'Nieuwe kosten',category:'office',exVat:100,vatRate:21});render()});
    assert.ok(await page.locator('.motion-delta',{hasText:'100,00'}).count()>=1,'Changed total shows the difference');
    // A new row lights up where it landed; a removed row slides out and leaves no ghost behind.
    await page.evaluate(()=>navigate('expenses'));
    await page.waitForTimeout(900);
    await page.evaluate(()=>{state.expenses.push({id:'e-new2',date:new Date().toISOString().slice(0,10),vendor:'Tankstation',category:'travel',exVat:60,vatRate:21});render()});
    assert.ok(await page.locator('#content tr.motion-new').count()>=1,'New row is marked');
    await page.waitForTimeout(400);
    await page.evaluate(()=>{state.expenses=state.expenses.filter(e=>e.id!=='e-new2');render()});
    assert.ok(await page.locator('#content .motion-ghost').count()>=1,'Removed row slides out');
    await page.waitForTimeout(700);
    assert.equal(await page.locator('#content .motion-ghost').count(),0,'Ghost row is cleaned up');
    assert.equal(await page.locator('#content tbody tr',{hasText:'Tankstation'}).count(),0);
    await context.close();
  }
  {
    // Phone: tabs slide in from their side; a tapped row opens its details from that row.
    const {context,page}=await openApp({width:390,height:844});
    await page.evaluate(()=>navigate('expenses'));
    assert.equal(await page.locator('#content.motion-dir-right').count(),1,'Tab to the right slides in from the right');
    await page.waitForTimeout(400);
    await page.evaluate(()=>navigate('dashboard'));
    assert.equal(await page.locator('#content.motion-dir-left').count(),1,'Tab to the left slides in from the left');
    await page.evaluate(()=>navigate('invoices'));
    await page.waitForTimeout(900);
    await page.locator('#content .mobile-card-row .mobile-card-main').first().click();
    await page.locator('#modalRoot .modal').waitFor();
    // On a phone every sheet comes up from below, the invoice screen too (Kwin 2026-12-13: near the top of a list it came from above).
    assert.equal(await page.locator('#modalRoot .modal.motion-from-row').count(),0,'On a phone details do not grow from the tapped row');
    assert.equal(await page.locator('#modalRoot .modal').evaluate(e=>getComputedStyle(e).animationName),'boekuna-sheet-up','Details slide up from below');
    await context.close();
  }

  // Phone (Kwin 2026-10-21, voorstel A): Nieuw is a sheet from the bottom; it must fit the screen.
  const phone=await openApp({width:390,height:844});
  await phone.page.locator('#quickNew').click();
  await phone.page.locator('#modalRoot .quick-action-modal').waitFor();
  // Kwin 2026-10-26 (roast room M1): the sheet slides up from below.
  // Jump the slide to its end, then give it a few frames to land: the WebKit build on CI (Playwright 1.56) can report
  // a half-way position for a frame or two after finish().
  await phone.page.evaluate(()=>document.querySelector('#modalRoot .quick-action-modal').getAnimations().forEach(a=>a.finish()));
  await phone.page.waitForFunction(()=>Math.abs(document.querySelector('#modalRoot .quick-action-modal').getBoundingClientRect().bottom-innerHeight)<=2,null,{timeout:3000}).catch(()=>{});
  const box=await phone.page.evaluate(()=>{const r=document.querySelector('#modalRoot .quick-action-modal').getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height}});
  assert.ok(box.y>40&&Math.abs(box.y+box.height-844)<=2,'Nieuw sheet sits on the bottom edge: '+JSON.stringify(box));
  assert.equal(await phone.page.evaluate(()=>getComputedStyle(document.querySelector('#modalRoot .quick-action-modal')).animationName.includes('boekuna-motion')),false,'No motion animation on the pop-up');
  assert.equal(await phone.page.evaluate(()=>document.documentElement.scrollWidth-document.documentElement.clientWidth),0);
  await phone.context.close();

  // Reduced motion: no counting, values are final straight away.
  const calm=await openApp({reducedMotion:'reduce'});
  assert.deepEqual(await kpis(calm.page),finalValues,'Reduced motion shows final totals at once');
  assert.equal(await calm.page.evaluate(()=>getComputedStyle(document.getElementById('content')).animationName),'none');
  await calm.context.close();

  assert.deepEqual(errors,[]);
  console.log('Motion browser test passed ('+browserName+')');
}finally{
  await browser.close();
  server.close();
}
