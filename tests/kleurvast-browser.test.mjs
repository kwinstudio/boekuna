// Kleurvast: the app keeps ONE look (titanium.css: grey glass, one blue, green = money in, red = te laat) on every
// screen, phone and desktop, light and dark, and nothing of an older look creeps back in.
// Kwin 2026-12-14: "kleine dingetjes, zoals het logo, de plusknop die verkeerd staat, en dat er nog groen is in de app
// terwijl de app nu blauw moet zijn. Kan je een manier vinden om dat soort foutjes helemaal uit te halen?"
//
// Every page with all its fold-outs open, every main sheet, the login and sign-up screen and the phone menu go through
// three checks from tests/lib/kleur-audit.mjs:
//   kleur  every visible colour is grey or a titanium token (old greens, ambers, purples, teal shadows fail),
//   logo   every Boekuna wordmark is the real logo with the blue dot, no old logo file anywhere,
//   plus   on the phone the round + sits exactly in the middle of the tab bar, at 320, 390 and 430 px, also scrolled.
// A red run lists element + property + colour. Fix the colour at its source or in kleurvast.css with a token; only
// user content (logos, scans, the user's own invoice accent) may be added to FREE in kleur-audit.mjs.
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {buildApp,startAppServer} from './lib/app-fixture.mjs';
import {KLEUR_AUDIT,LOGO_AUDIT,PLUS_AUDIT,MIDDEN_AUDIT} from './lib/kleur-audit.mjs';
import {AXE_SOURCE} from './lib/ui-audit.mjs';

const browserName=process.env.BOOKUNA_BROWSER||'chromium';
const PAGES=['dashboard','invoices','expenses','documents','bank','contacts','services','vat','reports','cashflow','insights','control','bookings','trips','ledger','settings'];
const SHEETS={nieuw:'quickMenu()',factuur:'newInvoice()',kosten:'newExpense()',relatie:'newContact()',dienst:'newService()',rit:'newTrip()',banktransactie:'newTransaction()',zoeken:'openHeaderSearch()',account:'accountMenu()'};
const DEVICES={phone:{viewport:{width:390,height:844},isMobile:browserName==='chromium',hasTouch:true},desktop:{viewport:{width:1280,height:800}}};

buildApp();
const {server,url}=await startAppServer({extraBoot:'window.confirm=()=>true;'});
const appUrl=url+'?gevoel=1&handig=1&klopt=1&motion=1&premium=1&vegen=1';
const browser=await (browserName==='webkit'?webkit:chromium).launch();
const problems=[];let screens=0;
const settle=page=>page.evaluate(async()=>{await new Promise(r=>setTimeout(r,350));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
const run=async(page,label,{logo=true,plus=false}={})=>{
  screens++;
  for(const f of await page.evaluate(KLEUR_AUDIT+'({fullPage:true})'))problems.push(`${label} · kleur · ${f.where} · ${f.prop} ${f.colour}${f.text?' "'+f.text+'"':''}`);
  if(logo)for(const f of await page.evaluate(LOGO_AUDIT+'()'))problems.push(`${label} · logo · ${f.where} · ${f.text}`);
  for(const f of await page.evaluate(MIDDEN_AUDIT+'()'))problems.push(`${label} · midden · ${f.where} · ${f.text}`);
  if(plus)for(const f of await page.evaluate(PLUS_AUDIT+'()'))problems.push(`${label} · plus · ${f.text}`);
  // A recoloured button must still be readable: axe colour contrast (WCAG AA) on what is on screen.
  if(!await page.evaluate(()=>!!window.axe))await page.addScriptTag({content:AXE_SOURCE});
  const contrast=await page.evaluate(async()=>(await window.axe.run([...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].pop()||document.body,{runOnly:{type:'rule',values:['color-contrast']}})).violations.flatMap(v=>v.nodes.map(n=>n.target.join(' ')+' '+(n.any[0]?.message||'').slice(0,90))));
  for(const c of contrast)problems.push(`${label} · contrast · ${c}`);
};

try{
  for(const [device,dev] of Object.entries(DEVICES))for(const scheme of ['light','dark']){
    const context=await browser.newContext({...dev,deviceScaleFactor:1,locale:'nl-NL',timezoneId:'Europe/Amsterdam',colorScheme:scheme,reducedMotion:'reduce'});
    const page=await context.newPage();page.setDefaultTimeout(8000);
    const errors=[];page.on('pageerror',e=>errors.push(String(e)));
    const open=async fn=>{await page.goto(appUrl,{waitUntil:'domcontentloaded'});await page.locator('#mainApp').waitFor();await page.evaluate(fn);await settle(page)};
    for(const name of PAGES){
      const label=`${browserName} ${device} ${scheme} ${name}`;
      await open(`navigate(${JSON.stringify(name)})`);
      // Fold-outs ("Meer cijfers", Gevaarzone, filters) hold colours too.
      await page.evaluate(()=>document.querySelectorAll('#content details:not([open])').forEach(d=>d.open=true));
      await settle(page);
      await run(page,label,{plus:device==='phone'});
      if(device==='phone'){
        await page.evaluate(()=>{document.scrollingElement.scrollTo({top:600,behavior:'instant'});window.dispatchEvent(new Event('scroll'))});
        await settle(page);
        for(const f of await page.evaluate(PLUS_AUDIT+'()'))problems.push(`${label} scrolled · plus · ${f.text}`);
      }
    }
    for(const [name,fn] of Object.entries(SHEETS)){await open(fn);await run(page,`${browserName} ${device} ${scheme} sheet-${name}`,{logo:false})}
    if(device==='phone'){await open("document.querySelector('#mobileMenu').click()");await run(page,`${browserName} ${device} ${scheme} menu`)}
    for(const mode of ['login','register']){
      await page.goto(appUrl,{waitUntil:'domcontentloaded'});await page.locator('#mainApp').waitFor({state:'attached'});
      await page.evaluate(m=>showAuth(m),mode);await settle(page);
      await run(page,`${browserName} ${device} ${scheme} ${mode}`);
    }
    assert.deepEqual(errors,[],`${device} ${scheme}: no page errors`);
    await context.close();
  }
  // The + on small and large iPhones.
  for(const width of [320,430]){
    const context=await browser.newContext({viewport:{width,height:width===320?568:932},deviceScaleFactor:1,isMobile:browserName==='chromium',hasTouch:true,reducedMotion:'reduce'});
    const page=await context.newPage();
    for(const name of ['dashboard','invoices','settings']){
      await page.goto(appUrl,{waitUntil:'domcontentloaded'});await page.locator('#mainApp').waitFor();
      await page.evaluate(n=>navigate(n),name);await settle(page);
      for(const f of await page.evaluate(PLUS_AUDIT+'()'))problems.push(`${browserName} phone ${width} ${name} · plus · ${f.text}`);
    }
    await context.close();
  }
}finally{await browser.close();server.close()}

if(problems.length)console.log(problems.join('\n'));
assert.equal(problems.length,0,`${problems.length} look leftovers on ${screens} screens (see the list above)`);
console.log(`Kleurvast ${browserName}: ${screens} screens, colours, logo and + all match titanium.`);
