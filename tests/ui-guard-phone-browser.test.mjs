// UI guard for the phone app (Kwin 2026-12-13: "app test skills" round, picks 1 + 3).
// Every main iPhone screen and the most used sheets, in light and dark, get three checks:
//  1. Automatic UI checks (tests/lib/ui-audit.mjs): text cut off, things on top of each other, tap targets under
//     24 px, content wider than the screen, NaN/undefined on screen, buttons without a name, uneven button rows.
//  2. Accessibility with axe-core (WCAG 2.1 A/AA: contrast, labels, names, ARIA).
//  3. Chromium only: a pixel comparison with the approved screenshot in tests/visual-baselines/phone/. A button that
//     moves a few pixels or a colour that changes makes this red, with the new picture and a red diff picture in
//     tests/artifacts/ui-guard/ (uploaded by CI).
//
// Changed the look on purpose? Approve the new pictures from CI: text is rasterised a little differently on every
// machine, so only pictures made by the CI runner itself match. Take the actual-*.png files from the CI artifact
// "ui-guard" of the PR's run and copy them over tests/visual-baselines/phone/*.png (look at each one first):
//   id=$(gh api repos/kwinstudio/boekuna/actions/runs/<run>/artifacts --jq '.artifacts[]|select(.name=="ui-guard")|.id')
//   gh api repos/kwinstudio/boekuna/actions/artifacts/$id/zip > ui-guard.zip
// UPDATE_UI_BASELINES=1 writes local pictures instead (only useful on the CI image itself). Run with
// BOEKUNA_RELEASE_PROFILE=full like CI, otherwise some menu items are missing.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
import {buildApp,startAppServer} from './lib/app-fixture.mjs';
import {UI_AUDIT,AXE_SOURCE,comparePng} from './lib/ui-audit.mjs';

const browserName=process.env.BOOKUNA_BROWSER||'chromium';
const update=process.env.UPDATE_UI_BASELINES==='1';
const pixels=browserName==='chromium';
const baselineDir=path.resolve('tests/visual-baselines/phone');
const outDir=path.resolve('tests/artifacts/ui-guard',browserName);
fs.mkdirSync(outDir,{recursive:true});
if(update)fs.mkdirSync(baselineDir,{recursive:true});

// A changed pixel is one with a channel more than 40 levels off; antialias noise stays well under that. More than
// 150 changed pixels (0.05 % of the screen) is a real change: a 1 px shift of one button edge is already ~200.
const MAX_CHANGED_PIXELS=150;

const SCREENS=[
  ['overzicht',()=>navigate('dashboard')],
  ['overzicht-december',()=>navigate('dashboard'),null,'2026-12-20T10:00:00+01:00'], // with the "Jouw jaar" card
  ['inkomsten',()=>navigate('invoices')],
  ['kosten',()=>navigate('expenses')],
  ['bonnen',()=>navigate('documents')],
  ['bank',()=>navigate('bank')],
  ['relaties',()=>navigate('contacts')],
  ['btw',()=>navigate('vat')],
  ['rapportages',()=>navigate('reports')],
  ['ritten',()=>navigate('trips')],
  ['instellingen',()=>navigate('settings')],
  ['sheet-nieuw',()=>quickMenu()],
  ['sheet-factuur',()=>newInvoice()],
  ['sheet-kosten',()=>newExpense()],
  ['sheet-relatie',()=>newContact()],
  ['zoeken',()=>openHeaderSearch(),'#headerSearchPanel']
];

buildApp();
const {server,url}=await startAppServer({extraBoot:'window.confirm=()=>true;'});
// The real app with all its layers on, like a signed-in user sees it.
const appUrl=url+'?gevoel=1&handig=1&klopt=1&motion=1&premium=1&vegen=1';
const browser=await (browserName==='webkit'?webkit:chromium).launch();
const problems=[],changed=[],created=[];
let checked=0;

try{
  for(const scheme of ['light','dark']){
    const context=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1,isMobile:browserName==='chromium',hasTouch:true,locale:'nl-NL',timezoneId:'Europe/Amsterdam',colorScheme:scheme,reducedMotion:'reduce'});
    const page=await context.newPage();
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on('pageerror',e=>errors.push(String(e)));
    for(const [name,open,root,date] of SCREENS){
      const label=browserName+' '+scheme+' '+name;
      await page.clock.setFixedTime(new Date(date||'2026-10-20T10:00:00+02:00'));
      await page.goto(appUrl,{waitUntil:'domcontentloaded'});
      await page.locator('#mainApp').waitFor();
      await page.evaluate(open);
      await page.evaluate(async()=>{await document.fonts.ready;await new Promise(r=>setTimeout(r,450));await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))});
      const opts=JSON.stringify(root?{root}:{});

      // 1 + 2 at the top of the screen, then 1 again at the bottom of long pages.
      for(const f of await page.evaluate(UI_AUDIT+'('+opts+')'))problems.push(label+' · '+f.check+' · '+f.where+' · '+f.text);
      await page.addScriptTag({content:AXE_SOURCE});
      const axe=await page.evaluate(async()=>(await window.axe.run([...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].pop()||document.body,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}})).violations);
      for(const v of axe)problems.push(label+' · axe '+v.id+' · '+v.nodes.slice(0,3).map(n=>n.target.join(' ')).join(' | ')+' · '+v.help);

      // 3. Pixels (Chromium only: WebKit renders text a little differently on every machine).
      if(pixels){
        const file=scheme+'-'+name+'.png';
        const shot=await page.screenshot({animations:'disabled',caret:'hide',scale:'css'});
        fs.writeFileSync(path.join(outDir,'actual-'+file),shot);
        const baseline=path.join(baselineDir,file);
        if(update){fs.writeFileSync(baseline,shot);created.push(file)}
        else if(!fs.existsSync(baseline))changed.push(file+': no approved screenshot yet (tests/visual-baselines/phone/'+file+')');
        else{
          const r=await comparePng(page,fs.readFileSync(baseline),shot);
          if(!r.sameSize||r.diffPixels>MAX_CHANGED_PIXELS){
            if(r.diff)fs.writeFileSync(path.join(outDir,'diff-'+file),r.diff);
            changed.push(file+': '+(r.sameSize?r.diffPixels+' pixels changed (max '+MAX_CHANGED_PIXELS+')':'different size'));
          }else if(r.diffPixels)console.log('  antialias noise '+file+': '+r.diffPixels+' pixels');
        }
      }

      const tall=await page.evaluate(()=>document.documentElement.scrollHeight>innerHeight+40&&!document.querySelector('.modal-backdrop'));
      if(tall){
        await page.evaluate(()=>window.scrollTo({top:document.documentElement.scrollHeight,behavior:'instant'}));
        await page.evaluate(()=>new Promise(r=>setTimeout(r,250)));
        for(const f of await page.evaluate(UI_AUDIT+'('+opts+')'))problems.push(label+' (bottom) · '+f.check+' · '+f.where+' · '+f.text);
      }
      checked++;
    }
    for(const e of errors)problems.push(browserName+' '+scheme+' · page error · '+e);
    await context.close();
  }
}finally{
  await browser.close();
  server.close();
}

const report=['UI guard '+browserName+': '+checked+' screens',...problems.map(p=>'PROBLEM '+p),...changed.map(c=>'PICTURE '+c)].join('\n');
fs.writeFileSync(path.join(outDir,'report.txt'),report+'\n');
if(update)console.log('Approved '+created.length+' screenshots in tests/visual-baselines/phone/');
assert.deepEqual(problems,[],'UI checks found problems:\n'+problems.join('\n'));
assert.deepEqual(changed,[],'Screens look different from the approved screenshots (see tests/artifacts/ui-guard/'+browserName+'/diff-*.png):\n'+changed.join('\n')+'\nIntended? Copy the actual-*.png from the CI artifact "ui-guard" over tests/visual-baselines/phone/ (see the top of this file).');
console.log('UI guard '+browserName+': PASS ('+checked+' screens, light + dark'+(pixels?', pixels equal to the approved screenshots':'')+')');
