/* Boekuna e-factuur (Kwin 2026-12-14, "Fix peppol").
 *
 * 1. Every final invoice or credit note can be downloaded as an e-factuur: UBL 2.1 in the
 *    Peppol BIS Billing 3.0 format, with the Dutch rules (KVK as Peppol address 0106, credit
 *    note refers to its invoice, SEPA payment code 58). Amounts come from the app's own
 *    invoice functions, so the e-factuur always says the same as the PDF.
 * 2. Versturen via Peppol: the same XML goes through the Supabase function "peppol" to the
 *    Peppol access point (Recommand). The function answers configured:false until the
 *    Recommand key is set, and then the send row stays hidden.
 *
 * The XML builder is plain JS so tests can run it outside the app (module.exports).
 */
(function(root){
  'use strict';

  var CUSTOMIZATION='urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0';
  var PROFILE='urn:fdc:peppol.eu:2017:poacc:billing:01:1.0';
  var DOCTYPE={
    invoice:'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2::Invoice##'+CUSTOMIZATION+'::2.1',
    creditnote:'urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2::CreditNote##'+CUSTOMIZATION+'::2.1'
  };
  var UNIT={uur:'HUR',dag:'DAY',maand:'MON',week:'WEE',km:'KMT',stuk:'H87',kg:'KGM',m2:'MTK',m:'MTR',liter:'LTR'};
  var COUNTRY={nederland:'NL',nl:'NL','the netherlands':'NL',netherlands:'NL',holland:'NL','belgië':'BE','belgie':'BE',belgium:'BE','belgique':'BE',duitsland:'DE',germany:'DE',deutschland:'DE',frankrijk:'FR',france:'FR',luxemburg:'LU',luxembourg:'LU',oostenrijk:'AT',austria:'AT',spanje:'ES',italië:'IT',italie:'IT',ierland:'IE',denemarken:'DK',zweden:'SE',noorwegen:'NO','verenigd koninkrijk':'GB'};
  var EXEMPT={
    reverse:{code:'AE',reason:'Btw verlegd',reasonCode:'VATEX-EU-AE'},
    icp:{code:'K',reason:'Intracommunautaire levering of dienst',reasonCode:'VATEX-EU-IC'},
    exempt:{code:'E',reason:'Btw-vrijstelling van toepassing'},
    kor:{code:'E',reason:'Kleineondernemersregeling (KOR), geen btw in rekening gebracht'}
  };

  function x(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]})}
  function cents(v){var n=Number(v||0);return Math.round(Math.abs(n)*100+1e-7)*(n<0?-1:1)}
  function amt(c){var neg=c<0,a=Math.abs(c);return (neg?'-':'')+Math.floor(a/100)+'.'+String(a%100).padStart(2,'0')}
  function dec(v){var s=String(Number(v||0));if(/e/i.test(s))s=Number(v||0).toFixed(6);return s.replace(/(\.\d*?)0+$/,'$1').replace(/\.$/,'')}
  function el(tag,value,attrs){if(value==null||value==='')return '';var a='';if(attrs)Object.keys(attrs).forEach(function(k){if(attrs[k]!=null&&attrs[k]!=='')a+=' '+k+'="'+x(attrs[k])+'"'});return '<'+tag+a+'>'+x(value)+'</'+tag+'>'}
  function money(tag,c){return el(tag,amt(c),{currencyID:'EUR'})}
  function digits(v){return String(v||'').replace(/\D/g,'')}
  function countryCode(v){var s=String(v||'').trim().toLowerCase();if(!s)return 'NL';if(COUNTRY[s])return COUNTRY[s];if(/^[a-z]{2}$/.test(s))return s.toUpperCase();return ''}
  function cleanVat(v){return String(v||'').replace(/[\s.\-]/g,'').toUpperCase()}

  // A Peppol address is "scheme:value", e.g. 0106:12345678 (KVK) or 0190:00000001234567890000 (OIN).
  function parsePeppolId(v){var m=String(v||'').trim().match(/^(?:iso6523-actorid-upis::)?(\d{4}|[A-Z]{2})\s*:\s*(\S+)$/i);return m?{scheme:m[1].toUpperCase(),value:m[2]}:null}
  function kvkOf(v){var d=digits(v);return d.length===8?d:''}
  function partyPeppolId(p){
    var own=parsePeppolId(p&&p.peppolId);if(own)return own;
    var kvk=kvkOf(p&&p.kvk);if(kvk)return {scheme:'0106',value:kvk};
    var vat=cleanVat(p&&p.vat);if(/^NL\d{9}B\d{2}$/.test(vat))return {scheme:'9944',value:vat};
    return null;
  }
  function peppolIdText(id){return id?id.scheme+':'+id.value:''}

  // What is missing before an invoice can become an e-factuur. Short Dutch sentences for the user.
  function problems(i,company,contact){
    var out=[];
    if(!i)return ['Deze factuur bestaat niet meer.'];
    if(i.status==='draft'||!String(i.number||'').trim()||(typeof root.isManagedDraftNumber==='function'&&root.isManagedDraftNumber(i.number)))out.push('Maak de factuur eerst definitief.');
    if(i.importedTotals&&!(i.lines||[]).length)out.push('Een geïmporteerde factuur zonder regels kan geen e-factuur worden.');
    if(String(i.currency||'EUR').toUpperCase()!=='EUR')out.push('E-facturen gaan alleen in euro.');
    if(!String(company.name||'').trim())out.push('Vul je bedrijfsnaam in bij Instellingen.');
    if(!kvkOf(company.kvk))out.push('Vul je KVK-nummer (8 cijfers) in bij Instellingen.');
    if(!String(company.address||'').trim()||!String(company.postal||'').trim()||!String(company.city||'').trim())out.push('Vul je adres, postcode en plaats in bij Instellingen.');
    if(!String(contact.name||'').trim())out.push('De klant heeft geen naam.');
    var cc=countryCode(contact.country);
    if(!cc)out.push('Het land van de klant is onbekend.');
    if(cc==='NL'){
      if(!String(contact.address||'').trim()||!String(contact.postal||'').trim()||!String(contact.city||'').trim())out.push('Vul het adres, de postcode en de plaats van de klant in.');
      var pid=partyPeppolId(contact);
      if(!kvkOf(contact.kvk)&&!(pid&&pid.scheme==='0190'))out.push('Vul het KVK-nummer van de klant in (8 cijfers).');
    }else if(!partyPeppolId(contact)){out.push('Vul het Peppol-adres van de klant in.')}
    if(i.kind==='credit'&&!(i.creditFor||i.creditForNumber))out.push('Een creditfactuur moet naar de originele factuur verwijzen.');
    return out;
  }

  function partyXml(p,opts){
    var cc=countryCode(p.country)||'NL',id=opts.endpoint,vat=cleanVat(p.vat),kvk=kvkOf(p.kvk),name=String(p.name||'').trim();
    var legalId=kvk?{scheme:'0106',value:kvk}:(id&&id.scheme==='0190'?id:null);
    var hasVat=/^[A-Z]{2}[0-9A-Z]{2,13}$/.test(vat)&&!opts.noVatId;
    return '<cac:Party>'
      +(id?el('cbc:EndpointID',id.value,{schemeID:id.scheme}):'')
      +(opts.tradeName&&opts.tradeName!==name?'<cac:PartyName>'+el('cbc:Name',opts.tradeName)+'</cac:PartyName>':'')
      +'<cac:PostalAddress>'+el('cbc:StreetName',String(p.address||'').trim())+el('cbc:CityName',String(p.city||'').trim())+el('cbc:PostalZone',String(p.postal||'').trim())+'<cac:Country>'+el('cbc:IdentificationCode',cc)+'</cac:Country></cac:PostalAddress>'
      +(hasVat?'<cac:PartyTaxScheme>'+el('cbc:CompanyID',vat)+'<cac:TaxScheme>'+el('cbc:ID','VAT')+'</cac:TaxScheme></cac:PartyTaxScheme>':'')
      +'<cac:PartyLegalEntity>'+el('cbc:RegistrationName',name)+(legalId?el('cbc:CompanyID',legalId.value,{schemeID:legalId.scheme}):'')+'</cac:PartyLegalEntity>'
      +((opts.contactName||p.phone||p.email)?'<cac:Contact>'+el('cbc:Name',opts.contactName)+el('cbc:Telephone',String(p.phone||'').trim())+el('cbc:ElectronicMail',String(p.email||'').trim())+'</cac:Contact>':'')
      +'</cac:Party>';
  }

  // calc: the app's own invoice money functions, so the XML always matches the PDF.
  function buildUbl(i,company,contact,calc,extra){
    extra=extra||{};
    var bad=problems(i,company,contact);if(bad.length){var e=new Error(bad[0]);e.problems=bad;throw e}
    var credit=i.kind==='credit',kind=credit?'creditnote':'invoice',root=credit?'CreditNote':'Invoice',lineTag=credit?'CreditNoteLine':'InvoiceLine',qtyTag=credit?'cbc:CreditedQuantity':'cbc:InvoicedQuantity';
    var treatment=String(i.taxTreatment||'standard'),exempt=EXEMPT[treatment]||null;
    var lines=(i.lines||[]).filter(function(l){return l&&(Number(l.qty||0)!==0||Number(l.unit||0)!==0||String(l.desc||'').trim())});
    // Tax category per line: S with its rate, Z for 0% at normal treatment, or the exemption category.
    function cat(l){if(exempt)return {id:exempt.code,rate:0};var r=Number(l.vat||0);return r>0?{id:'S',rate:r}:{id:'Z',rate:0}}
    var groups={},order=[];
    lines.forEach(function(l,ix){var c=cat(l),key=c.id+'|'+c.rate;if(!groups[key]){groups[key]={id:c.id,rate:c.rate,base:0,net:0,vat:0};order.push(key)}var g=groups[key];g.base+=cents(calc.lineNetAmount(l));g.net+=cents(calc.discountedLineNet(i,l))});
    var vatRows=calc.invoiceVatBreakdown(i)||{};
    order.forEach(function(k){var g=groups[k];if(g.id==='S'){var v=vatRows[g.rate]!=null?vatRows[g.rate]:vatRows[String(g.rate)];g.vat=Math.abs(cents(v||0))}});
    var lineTotal=order.reduce(function(s,k){return s+groups[k].base},0),allowance=order.reduce(function(s,k){return s+(groups[k].base-groups[k].net)},0);
    var net=Math.abs(cents(calc.invoiceNet(i))),vat=Math.abs(cents(calc.invoiceVat(i))),gross=Math.abs(cents(calc.invoiceGross(i)));
    // Pennies from imported totals or old rounding would make a broken e-factuur: refuse instead.
    if(lineTotal-allowance!==net)throw new Error('De regels tellen niet op tot het totaal van deze factuur. Maak een nieuwe versie van de factuur.');
    var vatSum=order.reduce(function(s,k){return s+groups[k].vat},0);
    if(vatSum!==vat||net+vat!==gross)throw new Error('De btw van deze factuur klopt niet met de regels. Maak een nieuwe versie van de factuur.');
    var supplierId=partyPeppolId({kvk:company.kvk,peppolId:company.peppolId,vat:company.vat}),customerId=partyPeppolId(contact);
    var buyerRef=String(i.reference||'').trim()||String(i.number||'');
    var origin=credit?(calc.invoiceCreditOrigin?calc.invoiceCreditOrigin(i):null):null;
    var iban=String(company.iban||'').replace(/\s+/g,'').toUpperCase(),bic=String(company.bic||'').replace(/\s+/g,'').toUpperCase();
    var notes=[];var tn=exempt?exempt.reason:'';if(tn)notes.push(tn);if(String(i.notes||'').trim())notes.push(String(i.notes).trim());
    var xml='<?xml version="1.0" encoding="UTF-8"?>\n'
      +'<'+root+' xmlns="urn:oasis:names:specification:ubl:schema:xsd:'+root+'-2" xmlns:cac="urn:oasis:names:specification:ubl:schema:xsd:CommonAggregateComponents-2" xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">'
      +el('cbc:CustomizationID',CUSTOMIZATION)+el('cbc:ProfileID',PROFILE)
      +el('cbc:ID',String(i.number||''))+el('cbc:IssueDate',String(i.issueDate||'').slice(0,10))
      +(credit?'':el('cbc:DueDate',String(i.dueDate||'').slice(0,10)))
      +el(credit?'cbc:CreditNoteTypeCode':'cbc:InvoiceTypeCode',credit?'381':'380')
      +notes.map(function(n){return el('cbc:Note',n.slice(0,1000))}).join('')
      +(i.supplyDate&&i.supplyDate!==i.issueDate?el('cbc:TaxPointDate',String(i.supplyDate).slice(0,10)):'')
      +el('cbc:DocumentCurrencyCode','EUR')
      +el('cbc:BuyerReference',buyerRef.slice(0,200))
      +(origin&&origin.number?'<cac:BillingReference><cac:InvoiceDocumentReference>'+el('cbc:ID',origin.number)+(origin.issueDate?el('cbc:IssueDate',String(origin.issueDate).slice(0,10)):'')+'</cac:InvoiceDocumentReference></cac:BillingReference>':'')
      +(extra.pdfBase64?'<cac:AdditionalDocumentReference>'+el('cbc:ID',String(i.number||''))+'<cac:Attachment>'+el('cbc:EmbeddedDocumentBinaryObject',extra.pdfBase64,{mimeCode:'application/pdf',filename:extra.pdfName||'factuur.pdf'})+'</cac:Attachment></cac:AdditionalDocumentReference>':'')
      +'<cac:AccountingSupplierParty>'+partyXml(company,{endpoint:supplierId,tradeName:String(company.tradeName||'').trim(),contactName:String(company.contactName||'').trim(),noVatId:!!company.kor&&!cleanVat(company.vat)})+'</cac:AccountingSupplierParty>'
      +'<cac:AccountingCustomerParty>'+partyXml(contact,{endpoint:customerId,contactName:String(contact.contactPerson||'').trim()})+'</cac:AccountingCustomerParty>'
      +(i.supplyDate?'<cac:Delivery>'+el('cbc:ActualDeliveryDate',String(i.supplyDate).slice(0,10))+'</cac:Delivery>':'')
      +(!credit&&iban?'<cac:PaymentMeans>'+el('cbc:PaymentMeansCode','58')+el('cbc:PaymentID',String(i.paymentReference||i.number||''))+'<cac:PayeeFinancialAccount>'+el('cbc:ID',iban)+el('cbc:Name',String(company.bankAccountName||company.name||'').trim())+(bic?'<cac:FinancialInstitutionBranch>'+el('cbc:ID',bic)+'</cac:FinancialInstitutionBranch>':'')+'</cac:PayeeFinancialAccount></cac:PaymentMeans>':'')
      +(!credit&&i.dueDate?'<cac:PaymentTerms>'+el('cbc:Note','Betalen uiterlijk '+String(i.dueDate).slice(0,10))+'</cac:PaymentTerms>':'');
    function taxCat(tag,g,withReason){return '<cac:'+tag+'>'+el('cbc:ID',g.id)+el('cbc:Percent',dec(g.rate))+(withReason&&exempt&&g.id!=='S'&&g.id!=='Z'?(exempt.reasonCode?el('cbc:TaxExemptionReasonCode',exempt.reasonCode):'')+el('cbc:TaxExemptionReason',exempt.reason):'')+'<cac:TaxScheme>'+el('cbc:ID','VAT')+'</cac:TaxScheme></cac:'+tag+'>'}
    order.forEach(function(k){var g=groups[k],a=g.base-g.net;if(a>0)xml+='<cac:AllowanceCharge>'+el('cbc:ChargeIndicator','false')+el('cbc:AllowanceChargeReason','Korting')+money('cbc:Amount',a)+taxCat('TaxCategory',g,false)+'</cac:AllowanceCharge>'});
    xml+='<cac:TaxTotal>'+money('cbc:TaxAmount',vat);
    order.forEach(function(k){var g=groups[k];xml+='<cac:TaxSubtotal>'+money('cbc:TaxableAmount',g.net)+money('cbc:TaxAmount',g.vat)+taxCat('TaxCategory',g,true)+'</cac:TaxSubtotal>'});
    xml+='</cac:TaxTotal>'
      +'<cac:LegalMonetaryTotal>'+money('cbc:LineExtensionAmount',lineTotal)+money('cbc:TaxExclusiveAmount',net)+money('cbc:TaxInclusiveAmount',gross)+(allowance?money('cbc:AllowanceTotalAmount',allowance):'')+money('cbc:PayableAmount',gross)+'</cac:LegalMonetaryTotal>';
    lines.forEach(function(l,ix){
      var q=Number(l.qty||0),u=Number(l.unit||0),neg=q*u<0,c=cat(l);
      // A price is never negative in Peppol: a minus line gets a negative quantity instead.
      var qty=neg?-Math.abs(q):Math.abs(q),price=Math.abs(u),lineAmt=cents(calc.lineNetAmount(l));
      var unit=UNIT[String(l.unitLabel||'').toLowerCase()]||'C62',name=String(l.desc||'').trim()||'Regel '+(ix+1);
      xml+='<cac:'+lineTag+'>'+el('cbc:ID',String(ix+1))+el(qtyTag,dec(qty),{unitCode:unit})+money('cbc:LineExtensionAmount',lineAmt)
        +'<cac:Item>'+el('cbc:Name',name.slice(0,200))+(name.length>200?el('cbc:Description',name):'')+taxCat('ClassifiedTaxCategory',c,false)+'</cac:Item>'
        +'<cac:Price>'+el('cbc:PriceAmount',dec(price),{currencyID:'EUR'})+'</cac:Price></cac:'+lineTag+'>';
    });
    xml+='</'+root+'>\n';
    return {xml:xml,kind:kind,doctypeId:DOCTYPE[kind],supplier:peppolIdText(supplierId),recipient:peppolIdText(customerId)};
  }

  var api={buildUbl:buildUbl,problems:problems,parsePeppolId:parsePeppolId,partyPeppolId:partyPeppolId,peppolIdText:peppolIdText,countryCode:countryCode,DOCTYPE:DOCTYPE};
  if(typeof module!=='undefined'&&module.exports){module.exports=api;return}
  root.BoekunaEFactuur=api;

  // ---------- In the app ----------
  if(typeof root.document==='undefined')return;
  function appCalc(){return {lineNetAmount:root.lineNetAmount,discountedLineNet:root.discountedLineNet,invoiceVatBreakdown:root.invoiceVatBreakdown,invoiceNet:root.invoiceNet,invoiceVat:root.invoiceVat,invoiceGross:root.invoiceGross,invoiceCreditOrigin:root.invoiceCreditOrigin}}
  function findInvoice(id){return (state.invoices||[]).find(function(i){return i.id===id})}
  function esc(v){return typeof root.esc==='function'?root.esc(v):x(v)}
  function toast(m){if(typeof root.toast==='function')root.toast(m)}
  function dNL(v){return typeof dateNL==='function'?dateNL(v):String(v||'')}
  function fileName(i,contact){var clean=function(v){return String(v||'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-zA-Z0-9_-]+/g,'-').replace(/^-+|-+$/g,'').slice(0,60)};return ['E-factuur',clean(i.number)||'factuur',clean(contact.name)].filter(Boolean).join('-')+'.xml'}
  function build(id){var i=findInvoice(id),contact=root.getContact(i&&i.customerId);return {invoice:i,contact:contact,out:buildUbl(i,state.company||{},contact,appCalc())}}

  function downloadEFactuur(id){
    try{
      var r=build(id),file=new File([r.out.xml],fileName(r.invoice,r.contact),{type:'application/xml'});
      if(typeof root.downloadInvoiceShareFile==='function')root.downloadInvoiceShareFile(file);
      else{var a=document.createElement('a');a.href=URL.createObjectURL(file);a.download=file.name;a.click();setTimeout(function(){URL.revokeObjectURL(a.href)},1500)}
      if(typeof root.logEvent==='function')root.logEvent('E-factuur gedownload',String(r.invoice.number||''),'invoice',r.invoice.id);
      toast('E-factuur gedownload');
    }catch(err){problemSheet(id,err)}
  }

  function problemSheet(id,err){
    var list=(err&&err.problems)||[err&&err.message||'De e-factuur kon niet worden gemaakt.'];
    var i=findInvoice(id),fixContact=i&&list.some(function(p){return /klant/.test(p)});
    root.modal('E-factuur nog niet mogelijk','<ul class="efactuur-problems">'+list.map(function(p){return '<li>'+esc(p)+'</li>'}).join('')+'</ul>',
      (fixContact&&typeof root.editContact==='function'?'<button class="btn primary" type="button" onclick="closeModal();editContact(\''+esc(i.customerId)+'\')">Klant aanpassen</button>':'')+'<button class="btn" type="button" onclick="closeModal()">Sluiten</button>');
  }

  // ---------- Peppol over the server ----------
  var status=null,statusAt=0,statusBusy=null;
  async function call(action,payload){
    var sb=await root.getSupabase();
    var res=await sb.functions.invoke('peppol',{body:Object.assign({action:action},payload||{})});
    if(res.error){var body=null;try{body=res.error.context&&typeof res.error.context.json==='function'?await res.error.context.json():null}catch(_e){}var e=new Error(body&&body.message||'Peppol is nu niet bereikbaar. Probeer het later opnieuw.');e.code=body&&body.error&&body.error.code||body&&body.code||'';e.details=body&&body.details||[];throw e}
    return res.data||{};
  }
  async function peppolStatus(force){
    // Local test mode has no server; a browser test can stand in for it with __boekunaPeppolTest.
    if(typeof TEST_MODE_NO_AUTH!=='undefined'&&TEST_MODE_NO_AUTH&&!root.__boekunaPeppolTest)return {configured:false};
    if(!force&&status&&Date.now()-statusAt<5*60*1000)return status;
    if(statusBusy)return statusBusy;
    statusBusy=call('status').then(function(s){status=s;statusAt=Date.now();return s},function(){status={configured:false};statusAt=Date.now();return status}).finally(function(){statusBusy=null});
    return statusBusy;
  }

  function sentViaPeppol(i){return (i.sendHistory||[]).filter(function(h){return h&&h.channel==='peppol'}).pop()||null}

  function sheet(title,body,foot){root.modal(title,'<div class="peppol-sheet">'+body+'</div>',foot||'<button class="btn" type="button" onclick="closeModal()">Sluiten</button>')}
  function busy(text){sheet('Versturen via Peppol','<p class="help">'+esc(text)+'</p>','')}

  async function openPeppolSend(id){
    var i=findInvoice(id);if(!i)return;
    var contact=root.getContact(i.customerId);
    var bad=problems(i,state.company||{},contact);
    if(bad.length)return problemSheet(id,{problems:bad});
    busy('Even kijken of alles klaarstaat…');
    var s;try{s=await peppolStatus(true)}catch(_e){s={configured:false}}
    if(!s.configured)return sheet('Versturen via Peppol','<p>Versturen via Peppol staat nog niet aan. Download de e-factuur en stuur hem zelf mee.</p>','<button class="btn primary" type="button" onclick="closeModal();downloadEFactuur(\''+esc(id)+'\')">E-factuur downloaden</button><button class="btn" type="button" onclick="closeModal()">Sluiten</button>');
    if(!s.company)return sheet('Eenmalig aanmelden voor Peppol','<p>Om via Peppol te versturen meldt Boekuna je bedrijf één keer aan op het Peppol-netwerk, met je KVK-nummer '+esc(digits(state.company.kvk))+'.</p><p class="help">Daarna bevestig je één keer wie je bent. Dat duurt een paar minuten.</p>','<button class="btn primary" type="button" onclick="registerPeppol(\''+esc(id)+'\')">Aanmelden</button><button class="btn" type="button" onclick="closeModal()">Niet nu</button>');
    if(!s.company.is_verified)return verifySheet(id,s.company.verification_url||'');
    var r;try{r=build(id).out}catch(err){return problemSheet(id,err)}
    busy('Kijken of '+(contact.name||'de klant')+' e-facturen ontvangt…');
    var look;try{look=await call('lookup',{peppol_id:r.recipient})}catch(err){return sheet('Versturen via Peppol','<p>'+esc(err.message)+'</p>')}
    if(!look.reachable)return sheet('Klant niet bereikbaar via Peppol','<p>'+esc(contact.name||'Deze klant')+' ontvangt (nog) geen e-facturen op '+esc(r.recipient)+'. Stuur de factuur gewoon per e-mail.</p>','<button class="btn primary" type="button" onclick="closeModal();openSendInvoice(\''+esc(id)+'\')">Per e-mail versturen</button><button class="btn" type="button" onclick="closeModal()">Sluiten</button>');
    var earlier=sentViaPeppol(i);
    sheet('Versturen via Peppol','<p>De factuur gaat als e-factuur rechtstreeks naar de boekhouding van <strong>'+esc(look.company_name||contact.name||'de klant')+'</strong>.</p>'+(earlier?'<p class="help">Al eerder via Peppol verstuurd op '+esc(dNL(String(earlier.sentAt).slice(0,10)))+'.</p>':''),
      '<button class="btn primary" type="button" id="peppolSendBtn" onclick="sendPeppolNow(\''+esc(id)+'\')">'+(earlier?'Opnieuw versturen':'Versturen')+'</button><button class="btn" type="button" onclick="closeModal()">Annuleren</button>');
  }

  function verifySheet(id,url){
    sheet('Bevestig wie je bent','<p>Peppol wil één keer zeker weten dat jij bij dit bedrijf hoort. Open de link, vul je naam in en doe de korte identiteitscheck.</p><p class="help">Klaar? Tik dan op Opnieuw controleren.</p>',
      (url?'<a class="btn primary" href="'+esc(url)+'" target="_blank" rel="noopener">Identiteit bevestigen</a>':'<button class="btn primary" type="button" onclick="peppolVerifyLink(\''+esc(id)+'\')">Identiteit bevestigen</button>')+'<button class="btn" type="button" onclick="openPeppolSend(\''+esc(id)+'\')">Opnieuw controleren</button>');
  }

  async function registerPeppol(id){
    busy('Je bedrijf aanmelden…');
    try{var r=await call('register');status=null;if(r.company&&r.company.is_verified)return openPeppolSend(id);verifySheet(id,r.verification_url||'')}
    catch(err){sheet('Aanmelden lukte niet','<p>'+esc(err.message)+'</p>'+(err.details&&err.details.length?'<ul>'+err.details.map(function(d){return '<li>'+esc(d)+'</li>'}).join('')+'</ul>':''))}
  }
  async function peppolVerifyLink(id){
    try{var r=await call('verify_link');if(r.verification_url){root.open(r.verification_url,'_blank','noopener');verifySheet(id,r.verification_url)}}
    catch(err){toast(err.message)}
  }

  var sending=false;
  async function sendPeppolNow(id){
    if(sending)return;sending=true;
    var btn=document.getElementById('peppolSendBtn');if(btn){btn.disabled=true;btn.textContent='Versturen…'}
    try{
      if(typeof root.ensureInvoiceSavedForDelivery==='function')await root.ensureInvoiceSavedForDelivery(id);
      var b=build(id),r=await call('send',{xml:b.out.xml,kind:b.out.kind,invoice_ref:b.invoice.id,invoice_number:String(b.invoice.number||'')});
      var i=findInvoice(id),at=new Date().toISOString();
      i.lastSentAt=at;i.lastSentTo=b.out.recipient;i.lastShareChannel='peppol';
      i.sendHistory=(i.sendHistory||[]).concat([{sentAt:at,to:b.out.recipient,subject:'E-factuur '+String(i.number||''),provider:'peppol',channel:'peppol',providerId:r.document_id||'',deliveryStatus:r.delivery_status||''}]);
      if(typeof root.logEvent==='function')root.logEvent('Factuur verstuurd via Peppol',String(i.number||'')+' · '+b.out.recipient,'invoice',i.id);
      if(typeof root.save==='function')root.save();
      root.closeModal();toast('Verstuurd via Peppol');
      if(typeof root.render==='function')root.render();
    }catch(err){
      sheet('Versturen lukte niet','<p>'+esc(err.message)+'</p>'+(err.details&&err.details.length?'<ul class="efactuur-problems">'+err.details.slice(0,6).map(function(d){return '<li>'+esc(d)+'</li>'}).join('')+'</ul>':''));
    }finally{sending=false}
  }

  // Two rows in the invoice sheet: Peppol in the main list (when it is on), the download under Meer.
  function addRows(id){
    var i=findInvoice(id);if(!i||i.status==='draft'||(typeof root.isManagedDraftNumber==='function'&&root.isManagedDraftNumber(i.number)))return;
    var more=document.querySelector('#modalRoot .invoice-action-more .action-list')||document.querySelector('#modalRoot .action-list');
    if(more&&!document.querySelector('#modalRoot .efactuur-action'))more.insertAdjacentHTML('beforeend','<button class="action-row efactuur-action" type="button" onclick="closeModal();downloadEFactuur(\''+esc(id)+'\')"><div class="action-text"><strong>E-factuur downloaden</strong><span>UBL-bestand voor de boekhouding van je klant</span></div></button>');
    peppolStatus(false).then(function(s){
      if(!s||!s.configured)return;
      var list=document.querySelector('#modalRoot .action-list');
      if(!list||document.querySelector('#modalRoot .peppol-action')||!findInvoice(id))return;
      var sent=sentViaPeppol(i),detail=sent?'Verstuurd op '+dNL(String(sent.sentAt).slice(0,10)):'Rechtstreeks in de boekhouding van je klant';
      var anchor=[].slice.call(list.querySelectorAll('.action-row')).find(function(b){return /openSendInvoice/.test(b.getAttribute('onclick')||'')});
      var html='<button class="action-row peppol-action" type="button" onclick="closeModal();openPeppolSend(\''+esc(id)+'\')"><div class="action-text"><strong>'+(sent?'Opnieuw via Peppol':'Versturen via Peppol')+'</strong><span>'+esc(detail)+'</span></div></button>';
      if(anchor)anchor.insertAdjacentHTML('afterend',html);else list.insertAdjacentHTML('beforeend',html);
    });
  }
  var baseActions=root.invoiceActions;
  if(typeof baseActions==='function'){
    root.invoiceActions=function(id){var out=baseActions.apply(this,arguments);try{addRows(id)}catch(_e){}return out};
  }

  root.downloadEFactuur=downloadEFactuur;
  root.openPeppolSend=openPeppolSend;
  root.registerPeppol=registerPeppol;
  root.peppolVerifyLink=peppolVerifyLink;
  root.sendPeppolNow=sendPeppolNow;
  root.boekunaPeppolStatus=peppolStatus;
  root.resetPeppolStatus=function(){status=null;statusAt=0};
})(typeof window!=='undefined'?window:globalThis);
