// Bug-jager sweep: opens every Boekuna screen and the main sheets on an iPhone (390x844) and on desktop (1280x800),
// light and dark, runs the automatic UI checks + axe, and saves a screenshot of each. The result is the starting
// point for the bug hunt: look at every picture, then explore the flows by hand (see ../SKILL.md).
//
//   node .claude/skills/bug-jager/scripts/sweep.mjs [output-dir] [--webkit] [--only=phone|desktop]
//
// Run from the repository root. Output: <dir>/screens/*.png and <dir>/sweep.json (+ a short summary on stdout).
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';

const root=process.cwd();
if(!fs.existsSync(path.join(root,'tests/lib/app-fixture.mjs')))throw new Error('Run this from the boekuna repository root');
const load=p=>import(pathToFileURL(path.join(root,p)).href);
const {buildApp,startAppServer}=await load('tests/lib/app-fixture.mjs');
const {UI_AUDIT,AXE_SOURCE}=await load('tests/lib/ui-audit.mjs');
const {KLEUR_AUDIT,LOGO_AUDIT,PLUS_AUDIT}=await load('tests/lib/kleur-audit.mjs');
const require=createRequire(path.join(root,'tests/package.json'));
const {chromium,webkit}=require('playwright');

const args=process.argv.slice(2);
const out=path.resolve(args.find(a=>!a.startsWith('--'))||'bug-jager-uitvoer');
const engine=args.includes('--webkit')?webkit:chromium;
const only=(args.find(a=>a.startsWith('--only='))||'').split('=')[1];
fs.mkdirSync(path.join(out,'screens'),{recursive:true});

const PAGES=['dashboard','invoices','expenses','documents','bank','contacts','services','vat','reports','cashflow','insights','control','bookings','trips','settings'];
const SHEETS={
  'nieuw':'quickMenu()','factuur':'newInvoice()','kosten':'newExpense()','relatie':'newContact()','dienst':'newService()',
  'rit':'newTrip()','banktransactie':'newTransaction()','zoeken':'openHeaderSearch()','account':'accountMenu()'
};
const DEVICES={phone:{viewport:{width:390,height:844},isMobile:engine===chromium,hasTouch:true},desktop:{viewport:{width:1280,height:800}}};

buildApp();
const {server,url}=await startAppServer({extraBoot:'window.confirm=()=>true;'});
const appUrl=url+'?gevoel=1&handig=1&klopt=1&motion=1&premium=1&vegen=1';
const browser=await engine.launch();
const results=[];
try{
  for(const [device,dev] of Object.entries(DEVICES)){
    if(only&&only!==device)continue;
    for(const scheme of ['light','dark']){
      const context=await browser.newContext({...dev,deviceScaleFactor:1,locale:'nl-NL',timezoneId:'Europe/Amsterdam',colorScheme:scheme});
      const page=await context.newPage();page.setDefaultTimeout(8000);
      const errors=[];page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error'&&!/net::ERR_(TUNNEL|NAME|INTERNET|CONNECTION|PROXY)/.test(m.text()))errors.push('console: '+m.text())});
      const targets=[...PAGES.map(p=>[p,`navigate(${JSON.stringify(p)})`]),...Object.entries(SHEETS).map(([k,v])=>['sheet-'+k,v])];
      for(const [name,fn] of targets){
        errors.length=0;
        await page.goto(appUrl,{waitUntil:'domcontentloaded'});await page.locator('#mainApp').waitFor();
        try{await page.evaluate(fn)}catch(e){results.push({device,scheme,name,error:'could not open: '+e.message.split('\n')[0]});continue}
        await page.waitForTimeout(700);
        const opts=name==='sheet-zoeken'?{root:'#headerSearchPanel'}:{};
        const findings=await page.evaluate(UI_AUDIT+'('+JSON.stringify(opts)+')');
        // Look drift: colours outside titanium, a fake logo, a + that is off-centre (tests/lib/kleur-audit.mjs).
        for(const f of await page.evaluate(KLEUR_AUDIT+'()'))findings.push({check:'kleur',where:f.where,text:f.prop+' '+f.colour});
        for(const f of [...await page.evaluate(LOGO_AUDIT+'()'),...(device==='phone'?await page.evaluate(PLUS_AUDIT+'()'):[])])findings.push(f);
        await page.addScriptTag({content:AXE_SOURCE});
        const axe=(await page.evaluate(async()=>(await window.axe.run([...document.querySelectorAll('[role="dialog"][aria-modal="true"]')].pop()||document.body,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations)).map(v=>({id:v.id,help:v.help,nodes:v.nodes.slice(0,3).map(n=>n.target.join(' '))}));
        const shot=`${device}-${scheme}-${name}.png`;
        await page.screenshot({path:path.join(out,'screens',shot),fullPage:device==='desktop'});
        if(device==='phone')await page.screenshot({path:path.join(out,'screens',shot.replace('.png','-heel.png')),fullPage:true});
        results.push({device,scheme,name,screenshot:'screens/'+shot,findings,axe,errors:[...errors]});
      }
      await context.close();
    }
  }
}finally{await browser.close();server.close()}

fs.writeFileSync(path.join(out,'sweep.json'),JSON.stringify(results,null,1));
let n=0;
for(const r of results){
  const k=(r.findings||[]).length+(r.axe||[]).length+(r.errors||[]).length+(r.error?1:0);n+=k;
  if(k)console.log(`${r.device} ${r.scheme} ${r.name}: ${k}`+(r.error?' · '+r.error:''));
  for(const f of r.findings||[])console.log('   '+f.check+' · '+f.where+' · '+f.text);
  for(const a of r.axe||[])console.log('   axe '+a.id+' · '+a.nodes.join(' | '));
  for(const e of r.errors||[])console.log('   error · '+e.slice(0,160));
}
console.log(`\nSweep: ${results.length} screens, ${n} automatic findings. Pictures in ${path.relative(root,out)}/screens/ — now look at every picture yourself.`);
