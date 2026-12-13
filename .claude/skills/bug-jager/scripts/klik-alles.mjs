// Bug-jager "klik alles": taps EVERY button, link, tab, switch, checkbox, select and summary on every Boekuna screen,
// and inside every sheet those taps open (depth 2 by default), on a fresh app each time. Per tap it records:
//  - JavaScript errors (pageerror, console.error)
//  - dead buttons: nothing happened at all (no new screen, sheet, toast, text, state, focus, download, share, print…)
//  - taps that cannot land (something lies on top, or the element is off screen)
//  - raw NaN / undefined / null / [object Object] / Invalid Date that appear after the tap
//  - new UI_AUDIT findings in what the tap opened (clipped text, uneven rows, small targets, overflow)
// and saves a screenshot of every finding. It complements sweep.mjs (static look) and the flow scripts (real tasks).
//
//   node .claude/skills/bug-jager/scripts/klik-alles.mjs [output-dir] [--only=phone|desktop] [--scheme=light|dark]
//        [--depth=2] [--pages=dashboard,invoices] [--webkit] [--no-build]
//
// Run from the repository root with BOEKUNA_RELEASE_PROFILE=full. Output: <dir>/klik.json, <dir>/klik/*.png and a
// summary on stdout. Run the four device/scheme combinations as separate processes to use all cores.
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';

const root=process.cwd();
if(!fs.existsSync(path.join(root,'tests/lib/app-fixture.mjs')))throw new Error('Run this from the boekuna repository root');
const load=p=>import(pathToFileURL(path.join(root,p)).href);
const {buildApp,startAppServer}=await load('tests/lib/app-fixture.mjs');
const {UI_AUDIT}=await load('tests/lib/ui-audit.mjs');
const require=createRequire(path.join(root,'tests/package.json'));
const {chromium,webkit}=require('playwright');

const args=process.argv.slice(2);
const opt=k=>(args.find(a=>a.startsWith('--'+k+'='))||'').split('=')[1];
const out=path.resolve(args.find(a=>!a.startsWith('--'))||'bug-jager-uitvoer');
const engine=args.includes('--webkit')?webkit:chromium;
const maxDepth=Number(opt('depth')||2);
fs.mkdirSync(path.join(out,'klik'),{recursive:true});

const ALL_PAGES=['dashboard','invoices','expenses','documents','bank','contacts','services','vat','reports','cashflow','insights','control','bookings','trips','hours','settings'];
const PAGES=opt('pages')?opt('pages').split(','):ALL_PAGES;
const SHEETS={nieuw:'quickMenu()',account:'accountMenu()',zoeken:'openHeaderSearch()'};
const DEVICES={phone:{viewport:{width:390,height:844},isMobile:engine===chromium,hasTouch:true},desktop:{viewport:{width:1280,height:800}}};
const devices=Object.keys(DEVICES).filter(d=>!opt('only')||opt('only')===d);
const schemes=['light','dark'].filter(s=>!opt('scheme')||opt('scheme')===s);

// Stubs: record what a tap did that leaves no trace in the DOM (clipboard, share, print, window.open, downloads, file pickers, mail).
const BOOT=`window.confirm=()=>{(window.__bj=window.__bj||[]).push('confirm');return true};
window.alert=m=>{(window.__bj=window.__bj||[]).push('alert:'+m)};window.prompt=()=>{(window.__bj=window.__bj||[]).push('prompt');return null};
window.print=()=>{(window.__bj=window.__bj||[]).push('print')};
window.open=(u)=>{(window.__bj=window.__bj||[]).push('open:'+u);return {document:{write(){},close(){}},close(){},focus(){},print(){}}};
try{Object.defineProperty(navigator,'share',{value:async d=>{(window.__bj=window.__bj||[]).push('share')},configurable:true});Object.defineProperty(navigator,'canShare',{value:()=>true,configurable:true})}catch(e){}
try{Object.defineProperty(navigator,'clipboard',{value:{writeText:async t=>{(window.__bj=window.__bj||[]).push('clipboard')},write:async()=>{(window.__bj=window.__bj||[]).push('clipboard')},readText:async()=>''},configurable:true})}catch(e){}
const __ao=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){(window.__bj=window.__bj||[]).push('anchor:'+(this.download?'download:':'')+String(this.href).slice(0,60));if(/^(mailto|tel|sms|https?:\\/\\/(?!127\\.0\\.0\\.1))/i.test(this.href)||this.download)return;return __ao.call(this)};
const __ic=HTMLInputElement.prototype.click;HTMLInputElement.prototype.click=function(){if(this.type==='file'){(window.__bj=window.__bj||[]).push('filepicker');return}return __ic.call(this)};`;

// In-page helpers: list tappables of the surface the user looks at, and a fingerprint of the screen.
const HELPERS=`window.__bjList=function(){
  const dialogs=[...document.querySelectorAll('#modalRoot [role="dialog"],#modalRoot .modal,[role="dialog"][aria-modal="true"],#headerSearchPanel:not([hidden])')].filter(d=>{const r=d.getBoundingClientRect();return r.height>0&&getComputedStyle(d).visibility!=='hidden'});
  const scope=dialogs.pop()||document.querySelector('#mainApp')||document.body;
  const vw=innerWidth;
  const shown=el=>{if(el.closest('[hidden],[aria-hidden="true"],[inert],.sr-only,details:not([open]) > :not(summary)'))return false;const r=el.getBoundingClientRect();if(r.width<2||r.height<2)return false;for(let n=el;n&&n.nodeType===1;n=n.parentElement){const s=getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||Number(s.opacity)<0.05||s.clipPath==='inset(50%)'||s.clipPath==='inset(100%)')return false}return r.right>0&&r.left<vw};
  const sel='button,a[href],[role="button"],[role="tab"],[role="switch"],[role="menuitem"],[role="option"],[onclick],summary,input[type="checkbox"],input[type="radio"],select,label.switch,.chip';
  const els=[...scope.querySelectorAll(sel)].filter(el=>shown(el)&&!el.disabled&&el.getAttribute('aria-disabled')!=='true');
  // keep the outermost tappable (a button inside an [onclick] card is its own target, a span inside a button is not)
  const list=els.filter(el=>!(el.tagName==='LABEL'&&el.querySelector('input')&&els.includes(el.querySelector('input'))));
  const seen=new Map();
  return list.map(el=>{
    const text=(el.getAttribute('aria-label')||el.innerText||el.value||el.title||'').replace(/\\s+/g,' ').trim().slice(0,50);
    const base=el.tagName.toLowerCase()+(el.id?'#'+el.id:'')+'|'+(el.getAttribute('onclick')||el.getAttribute('href')||'').slice(0,60)+'|'+text;
    const n=(seen.get(base)||0)+1;seen.set(base,n);
    el.dataset.bjKey=base+'|'+n;
    const r=el.getBoundingClientRect();
    return {key:base+'|'+n,tag:el.tagName.toLowerCase(),text,type:el.type||'',href:el.getAttribute('href')||'',h:Math.round(r.height),w:Math.round(r.width)};
  });
};
window.__bjFind=function(key){window.__bjList();return document.querySelector('[data-bj-key="'+CSS.escape(key)+'"]')};
window.__bjState=function(el){
  const top=[...document.querySelectorAll('#modalRoot [role="dialog"],#modalRoot .modal,[role="dialog"][aria-modal="true"]')].filter(d=>d.getBoundingClientRect().height>0).pop();
  const h=s=>{let x=0;for(let i=0;i<s.length;i++)x=(x*31+s.charCodeAt(i))|0;return x};
  const main=document.querySelector('#mainApp');
  const ae=document.activeElement;
  const attrs=el&&el.isConnected?['aria-expanded','aria-pressed','aria-checked','aria-selected','class','open'].map(a=>el.getAttribute(a)).join('|')+'|'+(el.checked??'')+'|'+(el.value??''):'gone';
  return {page:typeof page!=='undefined'?String(page):'',url:location.href,dialog:top?(top.querySelector('h1,h2,h3,.modal-title')?.innerText||top.getAttribute('aria-label')||'dialog').trim().slice(0,60):'',
    dialogs:document.querySelectorAll('#modalRoot [role="dialog"],#modalRoot .modal').length,
    text:h((main?main.innerText:'')+'#'+(top?top.innerText:'')+'#'+(document.querySelector('#headerSearchPanel')?.hidden===false?'search':'')),
    html:h(document.body.innerHTML.replace(/data-bj-key="[^"]*"/g,'')),
    toast:(document.querySelector('#toastRoot')?.innerText||'').trim().slice(0,120),
    focus:ae?(ae.tagName+(ae.id||'')+(ae.name||'')):'',scroll:Math.round(scrollY)+(top?Math.round(top.querySelector('.modal-body,.sheet-body')?.scrollTop||0):0),
    attrs,side:(window.__bj||[]).slice(),
    raw:[...new Set(((main?main.innerText:'')+' '+(top?top.innerText:'')).match(/\\b(NaN|undefined|null|\\[object Object\\]|Invalid Date|Infinity)\\b/g)||[])]};
};`;

if(!args.includes('--no-build'))buildApp();
const {server,url}=await startAppServer({extraBoot:''});
const appUrl=url+'?gevoel=1&handig=1&klopt=1&motion=1&premium=1&vegen=1';
const browser=await engine.launch();
const results=[];let shots=0;

async function fresh(page){
  await page.goto('about:blank');
  await page.goto(appUrl,{waitUntil:'domcontentloaded'});
  await page.locator('#mainApp').waitFor({state:'attached'});
  await page.evaluate(()=>{try{localStorage.removeItem('boekuna-bj')}catch(e){}});
}
// A path is a list of steps: {fn} runs code (navigate / open a sheet), {key} taps a remembered tappable.
async function replay(page,steps){
  await fresh(page);
  for(const s of steps){
    if(s.fn){await page.evaluate(s.fn);await page.waitForTimeout(450);continue}
    const ok=await tap(page,s.key,s);if(!ok)return false;await page.waitForTimeout(450);
  }
  return true;
}
async function tap(page,key,info){
  const handle=await page.evaluateHandle(k=>window.__bjFind(k),key);
  const el=handle.asElement();if(!el)return false;
  if(info.tag==='select'){
    const vals=await el.evaluate(s=>[...s.options].filter(o=>!o.disabled).map(o=>o.value));
    const cur=await el.evaluate(s=>s.value);const next=vals.find(v=>v!==cur);
    if(next===undefined)return 'same';
    await el.selectOption(next).catch(()=>{});return true;
  }
  try{await el.scrollIntoViewIfNeeded({timeout:1500})}catch(e){}
  try{await el.click({timeout:2500})}catch(e){
    const msg=String(e.message||e);
    return 'blocked:'+(msg.match(/<[^>]+> (?:from|subtree)[^\n]*intercepts pointer events/)?.[0]||msg.split('\n').find(l=>/intercepts|outside of the viewport|not visible|not stable/.test(l))||msg.split('\n')[0]).slice(0,180);
  }
  return true;
}

async function explore(page,ctx,steps,label,depth,seenDialogs,errors){
  if(!await replay(page,steps))return;
  const list=await page.evaluate(()=>window.__bjList());
  const baseAudit=new Set((await page.evaluate(UI_AUDIT+'({})')).map(f=>f.check+f.where));
  console.log(`${ctx.device} ${ctx.scheme} ${label}: ${list.length} tappables`);
  for(const item of list){
    errors.length=0;
    if(!await replay(page,steps)){results.push({...ctx,start:label,key:item.key,text:item.text,kind:'replay-failed'});continue}
    const before=await page.evaluate(k=>window.__bjState(window.__bjFind(k)),item.key);
    const r=await tap(page,item.key,item);
    if(r===false){continue} // tappable vanished after a fresh load (dynamic list); nothing to judge
    await page.waitForTimeout(item.tag==='select'?350:650);
    const after=await page.evaluate(k=>window.__bjState(window.__bjFind(k)),item.key).catch(()=>null);
    const issues=[];
    if(typeof r==='string'&&r.startsWith('blocked:'))issues.push({kind:'cannot-tap',detail:r.slice(8)});
    if(errors.length)issues.push({kind:'js-error',detail:[...new Set(errors)].join(' || ').slice(0,400)});
    if(after){
      const changed=['page','url','dialog','dialogs','text','html','toast','focus','attrs','scroll'].filter(k=>String(before[k])!==String(after[k]));
      const side=after.side.slice(before.side.length);
      if(r===true&&!changed.length&&!side.length&&!(item.href&&/^(mailto|tel|https?:)/.test(item.href)))issues.push({kind:'dead',detail:'nothing changed after the tap'});
      const newRaw=after.raw.filter(x=>!before.raw.includes(x));
      if(newRaw.length)issues.push({kind:'raw-text',detail:newRaw.join(', ')});
      if(/fout|mislukt|error|kan niet|niet gelukt/i.test(after.toast)&&after.toast!==before.toast)issues.push({kind:'error-toast',detail:after.toast});
      const audit=(await page.evaluate(UI_AUDIT+'({})')).filter(f=>!baseAudit.has(f.check+f.where)&&after.dialog);
      if(audit.length)issues.push({kind:'ui-audit',detail:audit.slice(0,6).map(f=>f.check+' · '+f.where+' · '+f.text).join(' || ')});
      results.push({...ctx,start:label,key:item.key,text:item.text,changed,side,dialog:after.dialog,issues});
      // A new sheet or pop-up opened: explore it once (per title), one level deeper.
      if(after.dialog&&after.dialog!==before.dialog&&depth<maxDepth&&!seenDialogs.has(after.dialog)){
        seenDialogs.add(after.dialog);ctx.queue.push({steps:[...steps,{key:item.key,tag:item.tag}],label:label+' › '+(item.text||item.tag)+' ['+after.dialog+']',depth:depth+1});
      }
    }
    if(issues.length){
      const file=`${ctx.device}-${ctx.scheme}-${String(++shots).padStart(4,'0')}.png`;
      await page.screenshot({path:path.join(out,'klik',file)}).catch(()=>{});
      results[results.length-1].screenshot='klik/'+file;
    }
  }
}

try{
  for(const device of devices)for(const scheme of schemes){
    const context=await browser.newContext({...DEVICES[device],deviceScaleFactor:1,locale:'nl-NL',timezoneId:'Europe/Amsterdam',colorScheme:scheme,acceptDownloads:true});
    await context.addInitScript(BOOT+HELPERS);
    await context.route(u=>!/^http:\/\/127\.0\.0\.1/.test(String(u))&&!/^(data|blob|about):/.test(String(u)),r=>r.abort());
    const page=await context.newPage();page.setDefaultTimeout(6000);
    const errors=[];
    page.on('pageerror',e=>errors.push(String(e.message||e).slice(0,200)));
    page.on('console',m=>{if(m.type()==='error'&&!/net::ERR_|Failed to load resource|ERR_FAILED|blocked by CORS/.test(m.text()))errors.push('console: '+m.text().slice(0,200))});
    page.on('download',d=>page.evaluate(n=>(window.__bj=window.__bj||[]).push('download:'+n),d.suggestedFilename()).catch(()=>{}));
    page.on('filechooser',()=>page.evaluate(()=>(window.__bj=window.__bj||[]).push('filepicker')).catch(()=>{}));
    const ctx={device,scheme,queue:[]};const seenDialogs=new Set();
    for(const p of PAGES)ctx.queue.push({steps:[{fn:`navigate(${JSON.stringify(p)})`}],label:p,depth:1});
    for(const [k,fn] of Object.entries(SHEETS)){ctx.queue.push({steps:[{fn}],label:'sheet '+k,depth:2});}
    while(ctx.queue.length){const q=ctx.queue.shift();await explore(page,{device,scheme,queue:ctx.queue},q.steps,q.label,q.depth,seenDialogs,errors).catch(e=>console.log('  explore failed: '+q.label+' · '+String(e.message).split('\n')[0]))}
    await context.close();
  }
}finally{await browser.close();server.close()}

const tag=[opt('only')||'all',opt('scheme')||'all'].join('-');
fs.writeFileSync(path.join(out,`klik-${tag}.json`),JSON.stringify(results,null,1));
const bad=results.filter(r=>r.issues&&r.issues.length);
const byKind={};for(const r of bad)for(const i of r.issues)byKind[i.kind]=(byKind[i.kind]||0)+1;
for(const r of bad)console.log(`${r.device} ${r.scheme} ${r.start} › "${r.text}" ${r.screenshot||''}\n   `+r.issues.map(i=>i.kind+': '+i.detail).join('\n   '));
console.log(`\nKlik-alles: ${results.length} taps, ${bad.length} with findings ${JSON.stringify(byKind)}. Pictures in ${path.relative(root,out)}/klik/`);
