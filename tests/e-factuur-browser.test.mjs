import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {chromium,webkit,devices} from 'playwright';

// E-factuur + Peppol (Kwin 2026-12-14): a final invoice can be downloaded as UBL (under Meer), and when the server
// says Peppol is on, "Versturen via Peppol" registers, checks the customer and sends; the invoice then shows it.
const root=process.cwd();
const build=spawnSync(process.execPath,['scripts/build-app.mjs'],{cwd:root,encoding:'utf8'});
assert.equal(build.status,0,'app build failed: '+(build.stderr||build.stdout));
const dist=path.join(root,'dist','app');

function replaceLast(text,needle,replacement){
  const i=text.lastIndexOf(needle);
  if(i<0)throw new Error('Missing fixture bootstrap marker: '+needle);
  return text.slice(0,i)+replacement+text.slice(i+needle.length);
}
let appHtml=fs.readFileSync(path.join(dist,'index.html'),'utf8').replace('const TEST_MODE_NO_AUTH=false;','const TEST_MODE_NO_AUTH=true;');
// The ledger survives a reload (like the real app), so the test can check that corrections persist.
appHtml=replaceLast(appHtml,'initAuth();',[
  "currentUser={...TEST_USER,email:'peppol@example.test'};",
  "sessionStorage.setItem(FINANCIAL_PERIOD_KEY,'all');",
  "const savedLedger=localStorage.getItem(userDataKey());",
  "if(savedLedger)state=normalizeState(JSON.parse(savedLedger));else{state=structuredClone(DEFAULT);for(const key of ['contacts','services','invoices','expenses','transactions','hours','mileage','documents','bookings','plannedCash','settlements','audit'])state[key]=[];",
  "state.company={...state.company,name:'Peppol QA BV',kvk:'12345678',vat:'NL123456789B01',address:'Teststraat 1',postal:'3011AA',city:'Rotterdam',email:'peppol@example.test',iban:'NL91ABNA0417164300',kor:false}}",
  "documentProcessingJobs=[];documentProcessingInitialized=true;documentProcessingConnectivityLost=false;documentProcessingFetchError=false;",
  "enterApp();"
].join('\n'));

const mime={'.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.ttf':'font/ttf','.webmanifest':'application/manifest+json'};
const server=http.createServer((req,res)=>{
  const pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);
  if(pathname.startsWith('/assets/')){
    const file=path.join(dist,pathname);
    if(fs.existsSync(file)){res.writeHead(200,{'content-type':mime[path.extname(file)]||'application/octet-stream','cache-control':'no-store'});return fs.createReadStream(file).pipe(res)}
  }
  if(pathname==='/manifest.webmanifest'){res.writeHead(200,{'content-type':mime['.webmanifest']});return fs.createReadStream(path.join(dist,'manifest.webmanifest')).pipe(res)}
  res.writeHead(200,{'content-type':'text/html; charset=utf-8','cache-control':'no-store'});
  res.end(appHtml);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const base='http://127.0.0.1:'+server.address().port;
const isWebkit=process.env.BOOKUNA_BROWSER==='webkit';
const browser=await (isWebkit?webkit:chromium).launch({headless:true});
const context=await browser.newContext(isWebkit?{...devices['iPhone 13'],reducedMotion:'reduce'}:{viewport:{width:1440,height:900},reducedMotion:'reduce'});
const page=await context.newPage();
const label=isWebkit?'webkit iPhone':'chromium desktop';
const errors=[],dialogs=[];
page.on('pageerror',e=>errors.push(String(e)));
page.on('dialog',d=>{dialogs.push(d.message());return d.accept()});
const cents=v=>Math.round(Number(v)*100);
async function waitIdle(){await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))}


try{
  await page.goto(base+'/app',{waitUntil:'networkidle'});
  await page.waitForFunction(()=>typeof downloadEFactuur==='function'&&typeof openPeppolSend==='function');
  await page.evaluate(()=>{
    state.contacts=[{id:'c1',type:'customer',name:'Klant BV',email:'klant@example.test',kvk:'87654321',address:'Weg 1',postal:'1000AA',city:'Amsterdam'}];
    state.invoices=[
      {id:'01',number:'2026-0001',kind:'invoice',customerId:'c1',issueDate:'2026-12-01',supplyDate:'2026-12-01',dueDate:'2026-12-15',status:'sent',taxTreatment:'standard',paymentReference:'2026-0001',lines:[{desc:'Werk',qty:2,unit:50,vat:21,unitLabel:'uur'}]},
      {id:'02',number:'CONCEPT-1',kind:'invoice',customerId:'c1',issueDate:'2026-12-01',dueDate:'2026-12-15',status:'draft',taxTreatment:'standard',lines:[{desc:'Werk',qty:1,unit:50,vat:21}]}
    ];
    save();render();
  });
  // Download sits under Meer for a final invoice, never for a concept.
  await page.evaluate(()=>invoiceActions('01'));
  const row=page.locator('#modalRoot .efactuur-action');
  assert.equal(await row.count(),1,label+': download row');
  assert.equal(await page.locator('#modalRoot .peppol-action').count(),0,label+': no Peppol row while Peppol is off');
  await page.locator('#modalRoot .invoice-action-more summary').click();
  const [download]=await Promise.all([page.waitForEvent('download'),row.click()]);
  assert.equal(download.suggestedFilename(),'E-factuur-2026-0001-Klant-BV.xml',label+': file name');
  const xml=fs.readFileSync(await download.path(),'utf8');
  for(const part of ['<cbc:CustomizationID>urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0</cbc:CustomizationID>','<cbc:EndpointID schemeID="0106">12345678</cbc:EndpointID>','<cbc:EndpointID schemeID="0106">87654321</cbc:EndpointID>','<cbc:PayableAmount currencyID="EUR">121.00</cbc:PayableAmount>','unitCode="HUR"'])assert.ok(xml.includes(part),label+': XML has '+part);
  await page.evaluate(()=>closeModal());
  await page.evaluate(()=>invoiceActions('02'));
  assert.equal(await page.locator('#modalRoot .efactuur-action').count(),0,label+': no e-factuur for a concept');
  await page.evaluate(()=>closeModal());

  // A missing customer KVK is told in plain Dutch, with a way to fix it.
  await page.evaluate(()=>{state.contacts[0].kvk='';downloadEFactuur('01')});
  assert.match(await page.locator('#modalRoot').innerText(),/KVK-nummer van de klant/,label+': problem sheet');
  assert.equal(await page.locator('#modalRoot button',{hasText:'Klant aanpassen'}).count(),1,label+': fix button');
  await page.evaluate(()=>{closeModal();state.contacts[0].kvk='87654321';save()});

  // Peppol on (server stub): register -> verify -> lookup -> send.
  await page.evaluate(()=>{
    window.__boekunaPeppolTest=true;resetPeppolStatus();
    window.__peppolCalls=[];window.__peppolCompany=null;
    window.getSupabase=async()=>({functions:{invoke:async(name,{body})=>{
      window.__peppolCalls.push({name,action:body.action,body});
      if(body.action==='status')return {data:{ok:true,configured:true,company:window.__peppolCompany}};
      if(body.action==='register'){window.__peppolCompany={peppol_id:'0106:12345678',is_verified:false};return {data:{ok:true,company:window.__peppolCompany,verification_url:'https://example.test/verify'}}}
      if(body.action==='lookup')return {data:{ok:true,peppol_id:body.peppol_id,reachable:true,company_name:'Klant BV'}};
      if(body.action==='send')return {data:{ok:true,document_id:'doc_1',delivery_status:'pending',recipient:'0106:87654321'}};
      return {data:{ok:true}};
    }}});
    window.ensureInvoiceSavedForDelivery=async id=>state.invoices.find(i=>i.id===id);
  });
  await page.evaluate(()=>invoiceActions('01'));
  await page.locator('#modalRoot .peppol-action').waitFor();
  assert.match(await page.locator('#modalRoot .peppol-action').innerText(),/Versturen via Peppol/,label+': Peppol row when on');
  await page.locator('#modalRoot .peppol-action').click();
  await page.locator('#modalRoot button',{hasText:'Aanmelden'}).click();
  await page.locator('#modalRoot a',{hasText:'Identiteit bevestigen'}).waitFor();
  assert.equal(await page.locator('#modalRoot a',{hasText:'Identiteit bevestigen'}).getAttribute('href'),'https://example.test/verify',label+': verification link');
  await page.evaluate(()=>{window.__peppolCompany.is_verified=true});
  await page.locator('#modalRoot button',{hasText:'Opnieuw controleren'}).click();
  await page.locator('#peppolSendBtn').waitFor();
  assert.match(await page.locator('#modalRoot').innerText(),/boekhouding van Klant BV/,label+': confirm sheet names the customer');
  await page.locator('#peppolSendBtn').click();
  await page.waitForFunction(()=>state.invoices[0].lastShareChannel==='peppol');
  const sent=await page.evaluate(()=>({inv:state.invoices[0],calls:window.__peppolCalls}));
  assert.equal(sent.inv.lastSentTo,'0106:87654321',label+': sent to the customer KVK');
  assert.equal(sent.inv.sendHistory.at(-1).providerId,'doc_1',label+': provider id kept');
  const sendCall=sent.calls.find(c=>c.action==='send');
  assert.ok(sendCall&&sendCall.body.xml.includes('<cbc:ID>2026-0001</cbc:ID>')&&sendCall.body.kind==='invoice',label+': UBL sent to the server');
  assert.ok(sent.calls.some(c=>c.action==='lookup'&&c.body.peppol_id==='0106:87654321'),label+': customer checked first');
  await page.evaluate(()=>viewInvoice('01'));
  assert.match(await page.locator('#modalRoot').innerText(),/Verstuurd via Peppol/,label+': timeline says Peppol');
  assert.deepEqual(errors,[],label+': page errors');
  console.log('e-factuur ('+label+'): ok');
}finally{
  await browser.close();server.close();
}
