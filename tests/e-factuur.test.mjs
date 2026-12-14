import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {loadApp,financialNames} from './production-code.mjs';
import {validateUblSemantics} from '../supabase/functions/financial-automation/lib/ubl.mjs';
import {companyPayload,documentIdentity,normalizePeppolId,errorList,DOCTYPE} from '../supabase/functions/peppol/lib/peppol.mjs';

// E-factuur (Peppol BIS 3.0 UBL) from the app's own totals, and the helpers of the peppol edge function.
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const require=createRequire(import.meta.url);
const ef=require(path.join(root,'kwinest/app-assets/e-factuur.js'));
const app=loadApp([...financialNames,'invoiceVatBreakdown','invoiceCreditOrigin','applySourceDiscountToCredit','creditedQtyForLine','creditTotalUsed']);
const calc={lineNetAmount:app.lineNetAmount,discountedLineNet:app.discountedLineNet,invoiceVatBreakdown:app.invoiceVatBreakdown,invoiceNet:app.invoiceNet,invoiceVat:app.invoiceVat,invoiceGross:app.invoiceGross,invoiceCreditOrigin:app.invoiceCreditOrigin};

// Small XML reader, enough for UBL (no mixed content): same shape as fast-xml-parser with removeNSPrefix.
function parseXml(xml){
  const stack=[{node:{}}];const re=/<(\/?)([A-Za-z0-9_:.-]+)((?:\s+[A-Za-z0-9_:.-]+="[^"]*")*)\s*(\/?)>|([^<]+)/g;let m;
  const unesc=s=>s.replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&amp;/g,'&');
  xml=xml.replace(/<\?xml[^>]*\?>/,'');
  while((m=re.exec(xml))){
    if(m[5]!==undefined){const t=m[5].trim();if(t)stack[stack.length-1].text=(stack[stack.length-1].text||'')+unesc(t);continue}
    const name=m[2].replace(/^[^:]+:/,'');
    if(m[1]){const done=stack.pop(),parent=stack[stack.length-1].node;let value=done.node;if(done.text!=null){value=Object.keys(done.node).length?{...done.node,'#text':done.text}:done.text}const prev=parent[name];parent[name]=prev===undefined?value:[].concat(prev,value);continue}
    const node={};for(const a of m[3].matchAll(/([A-Za-z0-9_:.-]+)="([^"]*)"/g))if(!a[1].startsWith('xmlns'))node['@_'+a[1]]=unesc(a[2]);
    if(m[4]){const parent=stack[stack.length-1].node,prev=parent[name];parent[name]=prev===undefined?node:[].concat(prev,node)}else stack.push({node,name});
  }
  return stack[0].node;
}
const company={name:'Kwin Studio',tradeName:'Kwin',contactName:'Kwin',kvk:'12345678',vat:'NL123456789B01',address:'Teststraat 1',postal:'3011 AA',city:'Rotterdam',country:'Nederland',iban:'NL91 ABNA 0417 1643 00',email:'factuur@example.test'};
const klant={id:'c1',name:'Klant B.V.',kvk:'87654321',vat:'NL987654321B01',address:'Klantweg 2',postal:'2511 BB',city:'Den Haag',email:'ap@example.test'};
const tag=(xml,t)=>[...xml.matchAll(new RegExp('<cbc:'+t+'[^>]*>([^<]*)</cbc:'+t+'>','g'))].map(x=>x[1]);
function check(i,label,ignore=[]){
  app.state.invoices=[...app.state.invoices.filter(x=>x.id!==i.id),i];
  const out=ef.buildUbl(i,company,klant,calc);
  const sem=validateUblSemantics(parseXml(out.xml),out.xml);
  assert.deepEqual(sem.errors.filter(e=>!ignore.includes(e.code)),[],label+': UBL errors '+JSON.stringify(sem.errors));
  assert.deepEqual(sem.peppol.errors,[],label+': Peppol errors '+JSON.stringify(sem.peppol.errors));
  const s=sem.financial_snapshot;
  assert.equal(s.gross_cents,Math.round(Math.abs(app.invoiceGross(i))*100),label+': gross equals the app');
  assert.equal(s.vat_cents,Math.round(Math.abs(app.invoiceVat(i))*100),label+': VAT equals the app');
  assert.equal(s.net_cents,Math.round(Math.abs(app.invoiceNet(i))*100),label+': net equals the app');
  // BR-CO-10/13: line total minus allowances equals the tax-exclusive total.
  const total=v=>Math.round(Number(v)*100);
  const lineSum=[...out.xml.matchAll(/<cac:(?:Invoice|CreditNote)Line>.*?<cbc:LineExtensionAmount[^>]*>([^<]*)</g)].reduce((a,x)=>a+total(x[1]),0);
  const allowance=total(tag(out.xml,'AllowanceTotalAmount')[0]||0);
  assert.equal(lineSum,total(out.xml.match(/<cac:LegalMonetaryTotal><cbc:LineExtensionAmount[^>]*>([^<]*)</)[1]),label+': BR-CO-10 line sum');
  assert.equal(total(out.xml.match(/<cac:LegalMonetaryTotal><cbc:LineExtensionAmount[^>]*>([^<]*)</)[1])-allowance,s.net_cents,label+': BR-CO-13');
  // Prices are never negative (BR-27); payment code 58 has an IBAN (BR-61).
  for(const p of tag(out.xml,'PriceAmount'))assert.ok(Number(p)>=0,label+': negative price '+p);
  if(out.kind==='invoice')assert.ok(out.xml.includes('<cbc:PaymentMeansCode>58</cbc:PaymentMeansCode><cbc:PaymentID>')&&out.xml.includes('<cbc:ID>NL91ABNA0417164300</cbc:ID>'),label+': SEPA payment');
  // Dutch rules: KVK (0106) as legal id and Peppol address for both parties, full addresses.
  assert.ok(out.xml.includes('<cbc:EndpointID schemeID="0106">12345678</cbc:EndpointID>'),label+': supplier endpoint');
  assert.ok(out.xml.includes('<cbc:EndpointID schemeID="0106">87654321</cbc:EndpointID>'),label+': customer endpoint');
  assert.equal((out.xml.match(/<cbc:CompanyID schemeID="0106">/g)||[]).length,2,label+': KVK legal ids');
  assert.equal(out.supplier,'0106:12345678');assert.equal(out.recipient,'0106:87654321');
  const id=documentIdentity(parseXml(out.xml));
  assert.deepEqual([id.kind,id.supplier,id.customer],[out.kind,'0106:12345678','0106:87654321'],label+': server reads sender and receiver');
  assert.equal(out.doctypeId,DOCTYPE[out.kind]);
  if(process.env.EFACTUUR_DUMP)fs.writeFileSync(path.join(process.env.EFACTUUR_DUMP,i.id+'.xml'),out.xml);
  return out;
}

const plain={id:'i1',number:'2026-001',status:'sent',issueDate:'2026-12-01',dueDate:'2026-12-15',taxTreatment:'standard',lines:[{desc:'Advies',qty:3,unit:95,vat:21,unitLabel:'uur'},{desc:'Boek & <pen>',qty:1,unit:12.5,vat:9},{desc:'Fooi',qty:1,unit:5,vat:0}]};
let out=check(plain,'mixed rates');
assert.ok(out.xml.includes('unitCode="HUR"')&&out.xml.includes('Boek &amp; &lt;pen&gt;'),'units and escaping');
assert.ok(out.xml.includes('<cbc:ID>Z</cbc:ID><cbc:Percent>0</cbc:Percent>'),'0% at normal treatment is category Z');
assert.ok(out.xml.includes('<cbc:BuyerReference>2026-001</cbc:BuyerReference>'),'BR: buyer reference falls back to the invoice number');

check({id:'i2',number:'2026-002',status:'sent',issueDate:'2026-12-01',dueDate:'2026-12-15',taxTreatment:'standard',reference:'PO-77',discountType:'percent',discountValue:10,lines:[{desc:'Uren',qty:3,unit:33.33,vat:21},{desc:'Boek',qty:2,unit:19.99,vat:9}]},'percent discount');
out=check({id:'i3',number:'2026-003',status:'sent',issueDate:'2026-12-01',dueDate:'2026-12-15',taxTreatment:'standard',discountType:'fixed',discountValue:50,lines:[{desc:'Pakket',qty:2,unit:100,vat:21},{desc:'Korting oude klant',qty:1,unit:-20,vat:21}]},'fixed discount and minus line',['UBL_LINE_QUANTITY']); // Peppol allows a negative quantity; Boekuna's import check is stricter.
assert.ok(out.xml.includes('<cbc:InvoicedQuantity unitCode="C62">-1</cbc:InvoicedQuantity><cbc:LineExtensionAmount currencyID="EUR">-20.00</cbc:LineExtensionAmount>'),'minus line keeps a positive price');

out=check({id:'i4',number:'2026-004',status:'sent',issueDate:'2026-12-01',dueDate:'2026-12-15',taxTreatment:'reverse',lines:[{desc:'Bouw',qty:1,unit:1000,vat:21}]},'reverse charge');
assert.ok(out.xml.includes('<cbc:ID>AE</cbc:ID><cbc:Percent>0</cbc:Percent><cbc:TaxExemptionReasonCode>VATEX-EU-AE</cbc:TaxExemptionReasonCode>'),'AE with reason');
out=check({id:'i5',number:'2026-005',status:'sent',issueDate:'2026-12-01',dueDate:'2026-12-15',taxTreatment:'kor',lines:[{desc:'Les',qty:2,unit:40,vat:21}]},'KOR');
assert.ok(out.xml.includes('<cbc:ID>E</cbc:ID><cbc:Percent>0</cbc:Percent><cbc:TaxExemptionReason>'),'E with reason');

const src={id:'i6',number:'2026-006',status:'sent',issueDate:'2026-11-20',dueDate:'2026-12-04',taxTreatment:'standard',discountType:'percent',discountValue:10,lines:[{desc:'Uren',qty:3,unit:33.33,vat:21}]};
app.state.invoices.push(src);
const credit={id:'cr1',number:'2026-007',kind:'credit',creditFor:'i6',status:'sent',issueDate:'2026-12-02',dueDate:'2026-12-02',taxTreatment:'standard',lines:[{...src.lines[0],qty:1,sourceLineIndex:0}]};
app.applySourceDiscountToCredit(src,credit);
out=check(credit,'credit note');
assert.ok(out.xml.startsWith('<?xml')&&out.xml.includes('<CreditNote xmlns="urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2"'),'credit note root');
assert.ok(out.xml.includes('<cbc:CreditNoteTypeCode>381</cbc:CreditNoteTypeCode>')&&!out.xml.includes('<cbc:DueDate>'),'credit type, no due date');
assert.ok(out.xml.includes('<cac:BillingReference><cac:InvoiceDocumentReference><cbc:ID>2026-006</cbc:ID><cbc:IssueDate>2026-11-20</cbc:IssueDate>'),'NL-R-001 credit note refers to its invoice');
assert.ok(!/currencyID="EUR">-/.test(out.xml.replace(/<cac:CreditNoteLine>.*$/s,'')),'credit note totals are positive');

// Problems are told in plain Dutch, before anything is built.
assert.match(ef.problems({...plain,status:'draft'},company,klant)[0],/definitief/);
assert.match(ef.problems(plain,{...company,kvk:''},klant).join(' '),/KVK-nummer \(8 cijfers\) in bij Instellingen/);
assert.match(ef.problems(plain,company,{...klant,kvk:''}).join(' '),/KVK-nummer van de klant/);
assert.deepEqual(ef.problems(plain,company,{...klant,kvk:'',peppolId:'0190:00000001003214345000'}),[],'Government buyer with an OIN needs no KVK');
assert.throws(()=>ef.buildUbl({...plain,importedTotals:{net:1,vat:1,gross:2},lines:[]},company,klant,calc),/geïmporteerde/);
assert.equal(ef.peppolIdText(ef.partyPeppolId({peppolId:'iso6523-actorid-upis::0208:0123456749'})),'0208:0123456749');

// Edge function helpers.
const reg=companyPayload(company);
assert.equal(reg.peppolId,'0106:12345678');
assert.deepEqual([reg.payload.enterpriseNumberScheme,reg.payload.country,reg.payload.vatNumber,reg.payload.isSmpRecipient],['0106','NL','NL123456789B01',false]);
assert.match(companyPayload({...company,kvk:'123'}).problems.join(' '),/KVK/);
assert.match(companyPayload({...company,country:'Duitsland'}).problems.join(' '),/Nederland/);
assert.equal(normalizePeppolId(' 0106 : 12345678 '),'0106:12345678');
assert.equal(normalizePeppolId('0106:12 34'),'');
assert.deepEqual(errorList({success:false,errors:{root:['Document validation failed'],'/Invoice/cac:AccountingCustomerParty/cac:Party':['[BR-10] Buyer postal address missing']}}),['Document validation failed','cac:AccountingCustomerParty/cac:Party: [BR-10] Buyer postal address missing']);

// The app loads the e-factuur layer last, and the timeline says Peppol when it went over Peppol.
const build=fs.readFileSync(path.join(root,'scripts/build-app.mjs'),'utf8');
assert.ok(build.includes('/assets/e-factuur.js?v=')&&build.includes("'e-factuur.js'])fs.copyFileSync"),'build ships e-factuur.js');
assert.ok(fs.readFileSync(path.join(root,'kwinest/index.html'),'utf8').includes("i.lastShareChannel==='peppol'?'Verstuurd via Peppol'"),'timeline label');
console.log('e-factuur: ok');
