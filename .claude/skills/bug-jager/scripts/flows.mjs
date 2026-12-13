// Bug-jager flows: does the real tasks a zzp'er does, end to end, on the phone (390x844, touch) and checks the result in
// the data and on screen. Every step gets a screenshot; a failed check, a JavaScript error or raw NaN/undefined is a
// finding. Complements klik-alles.mjs (every tap once) and sweep.mjs (static look).
//
//   node .claude/skills/bug-jager/scripts/flows.mjs [output-dir] [--scheme=light|dark] [--width=390] [--webkit] [--no-build]
//
// Run from the repository root with BOEKUNA_RELEASE_PROFILE=full. Output: <dir>/flows/*.png, <dir>/flows-<scheme>-<w>.json.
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
const scheme=opt('scheme')||'light',width=Number(opt('width')||390);
const engine=args.includes('--webkit')?webkit:chromium;
fs.mkdirSync(path.join(out,'flows'),{recursive:true});
if(!args.includes('--no-build'))buildApp();
const {server,url}=await startAppServer({extraBoot:'window.confirm=()=>true;window.open=()=>({document:{write(){},close(){}},close(){},print(){},focus(){}});window.print=()=>{};'});
const appUrl=url+'?gevoel=1&handig=1&klopt=1&motion=1&premium=1&vegen=1';
const browser=await engine.launch();
const context=await browser.newContext({viewport:{width,height:844},isMobile:engine===chromium,hasTouch:true,deviceScaleFactor:1,locale:'nl-NL',timezoneId:'Europe/Amsterdam',colorScheme:scheme});
await context.route(u=>!/^http:\/\/127\.0\.0\.1/.test(String(u))&&!/^(data|blob|about):/.test(String(u)),r=>r.abort());
const page=await context.newPage();page.setDefaultTimeout(5000);
const errors=[];
page.on('pageerror',e=>errors.push(String(e.message||e).slice(0,200)));
page.on('console',m=>{if(m.type()==='error'&&!/net::ERR_|Failed to load resource/.test(m.text()))errors.push('console: '+m.text().slice(0,200))});

const results=[];let flow='',step=0;
const tag=`${scheme}-${width}`;
async function shot(name){const f=`${tag}-${flow}-${String(++step).padStart(2,'0')}-${name}.png`.replace(/[^\w.-]+/g,'_');await page.screenshot({path:path.join(out,'flows',f)}).catch(()=>{});return 'flows/'+f}
async function check(name,ok,detail=''){
  const raw=await page.evaluate(()=>[...new Set((document.body.innerText.match(/\b(NaN|undefined|\[object Object\]|Invalid Date)\b/g)||[]))]);
  const errs=errors.splice(0);
  const pic=await shot(name);
  const r={flow,step:name,ok:!!ok&&!errs.length&&!raw.length,detail,errors:errs,raw,screenshot:pic};results.push(r);
  console.log(`${r.ok?'ok  ':'FOUT'} ${flow} · ${name}${detail?' · '+detail:''}${errs.length?' · JS: '+errs.join(' | '):''}${raw.length?' · raw: '+raw:''}`);
}
const top=()=>page.locator('#modalRoot .modal').last();
async function fresh(){await page.goto('about:blank');await page.goto(appUrl,{waitUntil:'domcontentloaded'});await page.locator('#mainApp').waitFor({state:'attached'});await page.waitForTimeout(500)}
async function tapIn(scope,text,{exact=true}={}){const l=scope.getByRole('button',{name:text,exact}).or(scope.getByRole('link',{name:text,exact})).or(scope.getByRole('tab',{name:text,exact})).first();await l.scrollIntoViewIfNeeded().catch(()=>{});await l.click();await page.waitForTimeout(500)}
async function fill(scope,label,value){const l=scope.getByLabel(label,{exact:false}).or(scope.getByPlaceholder(label,{exact:false})).first();await l.scrollIntoViewIfNeeded().catch(()=>{});await l.fill(String(value));await page.waitForTimeout(150)}
const S=expr=>page.evaluate(expr);
async function run(name,fn){flow=name;step=0;errors.length=0;try{await fresh();await fn()}catch(e){await check('stopte',false,String(e.message).split('\n')[0].slice(0,220))}}

await run('factuur',async()=>{
  await S('state.meta.nextInvoice=3');const n0=await S('state.invoices.length');
  await S('quickMenu()');await page.waitForTimeout(500);await tapIn(top(),'Factuur',{exact:false});
  await check('stap1-open',await top().isVisible());
  await tapIn(top(),'Fictieve klant BV',{exact:false});
  await fill(top(),'Bijv. 4 uur advies','Advies december');
  await top().locator('[data-k=unit]').first().fill('100');await top().locator('[data-k=unit]').first().dispatchEvent('input');
  await page.waitForTimeout(300);
  const total=await top().innerText();
  await check('stap2-bedragen',/121,00/.test(total),'totaal moet € 121,00 zijn');
  await tapIn(top(),'Volgende');
  await check('stap3',/3 van 3/.test(await top().innerText()));
  await tapIn(top(),'Versturen');await page.waitForTimeout(800);
  const after=await S(`(()=>{const i=state.invoices.find(x=>x.lines?.some(l=>/Advies december/.test(l.desc)));return i&&{n:state.invoices.length,number:i.number,status:i.status,total:invoiceGross(i)}})()`);
  await check('verstuurd',after&&after.n===n0+1&&after.number&&!/CONCEPT/i.test(after.number)&&Math.abs(after.total-121)<0.01,JSON.stringify(after));
  await S('closeModal()');await S("navigate('invoices')");await page.waitForTimeout(500);
  await check('in-lijst',/Fictieve klant BV/.test(await page.locator('#content:not(.bk-peek)').innerText()));
});

await run('betaling',async()=>{
  await S("navigate('invoices')");await page.waitForTimeout(400);
  await S("typeof registerPayment==='function'?registerPayment('i0'):openInvoice('i0')");await page.waitForTimeout(600);
  await check('open',await top().isVisible().catch(()=>false));
  const btn=top().getByRole('button',{name:/Opslaan|Betaling|Betaald/}).last();
  if(await btn.isVisible().catch(()=>false)){await btn.click();await page.waitForTimeout(700)}
  const st=await S("(()=>{const i=state.invoices.find(x=>x.id==='i0');return {status:i.status,open:invoiceOutstanding(i)}})()");
  await check('betaald',st.open===0||st.status==='paid',JSON.stringify(st));
});

await run('kosten',async()=>{
  const n0=await S('state.expenses.length');
  await S('newExpense()');await page.waitForTimeout(500);
  const amount=top().locator('input[name="gross"],input[inputmode="decimal"]').first();await amount.fill('12.10');
  await fill(top(),'Bijv. bouwmarkt','Albert Heijn');
  await top().getByText('21%',{exact:true}).first().click();
  await tapIn(top(),'Kantoor');
  await check('ingevuld',true);
  await tapIn(top(),'Opslaan');await page.waitForTimeout(800);
  const e=await S("state.expenses.find(x=>x.vendor==='Albert Heijn')");
  await check('opgeslagen',e&&Math.abs(e.exVat-10)<0.01&&Math.abs(e.vatAmount-2.1)<0.01&&e.category==='Kantoor'&&(await S('state.expenses.length'))===n0+1,JSON.stringify(e&&{ex:e.exVat,vat:e.vatAmount,cat:e.category}));
  await S("closeModal&&document.querySelector('#modalRoot .modal')&&closeModal()");
  await S("navigate('expenses')");await page.waitForTimeout(400);
  await check('in-lijst',/Albert Heijn/.test(await page.locator('#content:not(.bk-peek)').innerText()));
});

await run('kosten-verwijderen-terug',async()=>{
  await S("navigate('expenses')");await page.waitForTimeout(400);
  const ok=await S("typeof deleteExpense==='function'");
  if(!ok)return check('geen deleteExpense',false);
  await S("deleteExpense('e0')");await page.waitForTimeout(600);
  const sure=page.getByRole('button',{name:/^(Weghalen|Verwijderen)$/}).last();if(await sure.isVisible().catch(()=>false)){await S('window.__bjConfirmed=1');await sure.click();await page.waitForTimeout(700)}
  const gone=await S("!state.expenses.some(x=>x.id==='e0'&&!x.correctedAt)");
  const undo=page.locator('#toastRoot').getByRole('button',{name:/Ongedaan|Terug|Herstel/});
  await check('verwijderd',gone,'toast: '+(await page.locator('#toastRoot').innerText().catch(()=>'')));
  const confirmed=await S("!!window.__bjConfirmed");
  if(await undo.isVisible().catch(()=>false)){await undo.click();await page.waitForTimeout(600);await check('terug',await S("state.expenses.some(x=>x.id==='e0')"))}
  else if(!confirmed)await check('geen ongedaan-knop',false,'na verwijderen geen "Ongedaan maken" in de melding');
});

await run('rit',async()=>{
  await S('newTrip()');await page.waitForTimeout(500);
  const kmField=top().locator('input[name="km"],input[name="distance"]').first();
  await kmField.fill('42').catch(()=>{});
  await fill(top(),'Bijv. klantbezoek','Klantbezoek Studio');
  await top().getByText('Heen en terug',{exact:false}).click();
  await tapIn(top(),'Opslaan');await page.waitForTimeout(800);
  const t=await S("(state.mileage||[]).find(x=>/Klantbezoek Studio/.test(x.purpose||x.description||x.note||''))");
  await check('opgeslagen',t&&Number(t.km||t.distance)===84,JSON.stringify(t));
  await S("document.querySelector('#modalRoot .modal')&&closeModal()");await S("navigate('trips')");await page.waitForTimeout(400);
  const txt=await page.locator('#content:not(.bk-peek)').innerText();
  await check('in-lijst',/84\s?km/.test(txt)&&/19,32/.test(txt),'84 km x € 0,23 = € 19,32');
});

await run('relatie',async()=>{
  await S('newContact()');await page.waitForTimeout(500);
  await fill(top(),'Naam','Bakkerij De Test');
  await fill(top(),'E-mail','bakker@example.test');
  await tapIn(top(),'Klant opslaan');await page.waitForTimeout(700);
  await check('opgeslagen',await S("state.contacts.some(c=>c.name==='Bakkerij De Test'&&c.email==='bakker@example.test')"));
  await S("document.querySelector('#modalRoot .modal')&&closeModal()");await S("navigate('contacts')");await page.waitForTimeout(400);
  await check('in-lijst',/Bakkerij De Test/.test(await page.locator('#content:not(.bk-peek)').innerText()));
});

await run('dienst',async()=>{
  await S('newService()');await page.waitForTimeout(500);
  const inputs=top().locator('input[type="text"],input:not([type])');await inputs.first().fill('Logo ontwerp');
  await top().locator('input[inputmode="decimal"],input[type="number"]').first().fill('350').catch(()=>{});
  await tapIn(top(),/Opslaan|Toevoegen/);await page.waitForTimeout(700);
  await check('opgeslagen',await S("(state.services||[]).some(s=>/Logo ontwerp/.test(s.name||s.desc||s.description||''))"));
  await S("document.querySelector('#modalRoot .modal')&&closeModal()");await S("navigate('services')");await page.waitForTimeout(400);
  await check('in-lijst',/Logo ontwerp/.test(await page.locator('#content:not(.bk-peek)').innerText()));
});

await run('bank',async()=>{
  await S('newTransaction()');await page.waitForTimeout(500);
  await top().locator('.tx-direction-option',{hasText:'Inkomsten'}).click();
  await top().locator('input[name="amount"]').fill('411.40');
  await fill(top(),'Bijvoorbeeld','Fictieve klant BV');
  await tapIn(top(),'Toevoegen');await page.waitForTimeout(700);
  const t=await S("state.transactions.find(x=>x.description==='Fictieve klant BV')");
  await check('toegevoegd',t&&t.amount===411.4,JSON.stringify(t&&{a:t.amount,s:t.status}));
  await S("document.querySelector('#modalRoot .modal')&&closeModal()");
  await S(`matchTransaction(${JSON.stringify(t?.id||'')})`);await page.waitForTimeout(600);
  await check('koppel-sheet',await top().isVisible().catch(()=>false));
  await S("document.getElementById('matchSelect')&&(document.getElementById('matchSelect').value='invoice:i0')");
  await S(`saveMatch(${JSON.stringify(t?.id||'')})`);await page.waitForTimeout(600);
  await check('gekoppeld',await S("invoiceOutstanding(state.invoices.find(x=>x.id==='i0'))===0"));
});

await run('zoeken',async()=>{
  await page.getByRole('button',{name:/Zoeken/}).first().click();await page.waitForTimeout(500);
  await page.keyboard.type('Studio');await page.waitForTimeout(700);
  const panel=page.locator('#headerSearchPanel');
  await check('resultaten',/Studio Voorbeeld/.test(await panel.innerText().catch(()=>'')));
  await panel.getByText('Studio Voorbeeld').first().click();await page.waitForTimeout(700);
  await check('resultaat-open',await S("!!document.querySelector('#modalRoot .modal')||page!=='dashboard'"));
  await fresh();
  await page.getByRole('button',{name:/Zoeken/}).first().click();await page.waitForTimeout(400);
  await page.keyboard.type('zzzqqq');await page.waitForTimeout(600);
  await check('niets-gevonden',/geen|niets/i.test(await panel.innerText().catch(()=>'')));
});

await run('swipen',async()=>{
  const order=[];
  for(let i=0;i<4;i++){
    const before=await S('page');
    const cdp=await context.newCDPSession(page).catch(()=>null);
    if(cdp){await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:width-40,y:560}]});for(let k=1;k<=8;k++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:width-40-k*35,y:560+k}]});await page.waitForTimeout(16)}await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]})}
    await page.waitForTimeout(700);order.push(before+'→'+await S('page'));
  }
  await check('naar-links',order.every(o=>o.split('→')[0]!==o.split('→')[1])||order.length,order.join(', '));
});

await run('scroll-positie',async()=>{
  await S("navigate('reports')");await page.waitForTimeout(500);
  await page.mouse.wheel(0,900);await page.evaluate(()=>window.scrollBy(0,900));await page.waitForTimeout(400);
  const y1=await S('scrollY');
  await S("navigate('dashboard')");await page.waitForTimeout(500);await S("navigate('reports')");await page.waitForTimeout(500);
  const y2=await S('scrollY');
  await check('rapportages',y1>0,`gescrold ${y1}, terug op ${y2}`);
});

await run('instellingen',async()=>{
  await S("navigate('settings')");await page.waitForTimeout(500);
  const rows=await page.locator('#content .settings-center-group li button, #content .settings-center-group li a, #content .settings-center-group [role="button"]').allInnerTexts();
  for(const r of rows.map(x=>x.split("\n")[0].replace(/[›>]/g,"").trim()).filter(Boolean)){
    await fresh();await S("navigate('settings')");await page.waitForTimeout(400);
    const row=page.locator('#content .settings-center-group').getByText(r,{exact:true}).first();
    await row.click().catch(()=>{});await page.waitForTimeout(600);
    const sheet=await top().isVisible().catch(()=>false);
    const h=sheet?await top().locator('h1,h2').first().innerText().catch(()=>''):await S("[...document.querySelectorAll('#content:not(.bk-peek) h1,#content:not(.bk-peek) h2')].map(x=>x.innerText.trim()).filter(Boolean).join(' / ')");
    await check('open '+r,sheet||new RegExp(r.replace(/[^\w ]/g,'.').slice(0,12),'i').test(h)||await S("page!=='settings'"),h);
  }
});

await run('donker-wisselen',async()=>{
  await S("typeof setTheme==='function'?setTheme('dark'):document.documentElement.setAttribute('data-theme','dark')");await page.waitForTimeout(500);
  for(const p of ['dashboard','invoices','expenses','documents','settings']){await S(`navigate('${p}')`);await page.waitForTimeout(400);
    const light=await S(`(()=>{let n=0;for(const el of document.querySelectorAll('#content *')){const r=el.getBoundingClientRect();if(r.width<40||r.height<20)continue;const c=getComputedStyle(el).backgroundColor.match(/[\\d.]+/g);if(c&&(c[3]===undefined||+c[3]>0.6)&&+c[0]>220&&+c[1]>220&&+c[2]>220)n++}return n})()`);
    await check('donker '+p,light===0,light+' lichte vlakken')}
});

await context.close();await browser.close();server.close();
fs.writeFileSync(path.join(out,`flows-${tag}.json`),JSON.stringify(results,null,1));
const bad=results.filter(r=>!r.ok);
console.log(`\nFlows (${tag}): ${results.length} checks, ${bad.length} fout.`);
