// Pure helpers for the peppol edge function (tested in tests/peppol.test.mjs).

const COUNTRY={nederland:'NL',nl:'NL',netherlands:'NL','the netherlands':'NL',holland:'NL','belgië':'BE',belgie:'BE',belgium:'BE'};

export function countryCode(v){const s=String(v||'').trim().toLowerCase();if(!s)return 'NL';if(COUNTRY[s])return COUNTRY[s];return /^[a-z]{2}$/.test(s)?s.toUpperCase():''}
export function cleanKvk(v){const d=String(v||'').replace(/\D/g,'');return d.length===8?d:''}
export function cleanVat(v){return String(v||'').replace(/[\s.\-]/g,'').toUpperCase()}

// The Recommand company for a Boekuna account, from the company details in the user's own ledger.
// Returns {payload, peppolId} or {problems:[...]} with short Dutch sentences for the app.
export function companyPayload(company){
  const c=company||{},problems=[];
  const name=String(c.name||'').trim(),address=String(c.address||'').trim(),postal=String(c.postal||'').trim(),city=String(c.city||'').trim();
  const country=countryCode(c.country),kvk=cleanKvk(c.kvk),vat=cleanVat(c.vat);
  if(!name)problems.push('Vul je bedrijfsnaam in bij Instellingen.');
  if(!address||!postal||!city)problems.push('Vul je adres, postcode en plaats in bij Instellingen.');
  if(country!=='NL')problems.push('Versturen via Peppol kan nu alleen voor bedrijven in Nederland.');
  if(!kvk)problems.push('Vul je KVK-nummer (8 cijfers) in bij Instellingen.');
  if(vat&&!/^NL\d{9}B\d{2}$/.test(vat))problems.push('Je btw-id moet eruitzien als NL123456789B01.');
  if(problems.length)return {problems};
  const email=String(c.email||'').trim();
  return {peppolId:'0106:'+kvk,payload:{
    name:name.slice(0,200),address:address.slice(0,200),postalCode:postal.slice(0,20),city:city.slice(0,100),country:'NL',
    enterpriseNumber:kvk,enterpriseNumberScheme:'0106',vatNumber:vat||null,
    email:/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?email:null,phone:String(c.phone||'').trim().slice(0,40)||null,
    // Sending only: receiving would take over a company's existing Peppol inbox elsewhere.
    isSmpRecipient:false
  }};
}

export function normalizePeppolId(v){const m=String(v||'').trim().match(/^(?:iso6523-actorid-upis::)?(\d{4})\s*:\s*([A-Za-z0-9]{1,50})$/);return m?m[1]+':'+m[2]:''}

function one(v){return Array.isArray(v)?v[0]:v}
function text(v){v=one(v);if(v==null)return '';if(typeof v==='object')return String(v['#text']??'').trim();return String(v).trim()}
function attr(v,n){v=one(v);return v&&typeof v==='object'?String(v['@_'+n]??'').trim():''}
function endpoint(party){const e=one(one(one(party)?.Party)?.EndpointID);const value=text(e),scheme=attr(e,'schemeID');return value&&scheme?normalizePeppolId(scheme+':'+value):''}

// Sender, receiver and kind of a parsed UBL document (fast-xml-parser, removeNSPrefix, attributes "@_").
export function documentIdentity(parsed){
  const root=parsed?.Invoice?{kind:'invoice',d:parsed.Invoice}:parsed?.CreditNote?{kind:'creditnote',d:parsed.CreditNote}:null;
  if(!root)return null;
  const d=one(root.d);
  return {kind:root.kind,id:text(d?.ID),supplier:endpoint(d?.AccountingSupplierParty),customer:endpoint(d?.AccountingCustomerParty),customization:text(d?.CustomizationID)};
}

export const DOCTYPE={
  invoice:'urn:oasis:names:specification:ubl:schema:xsd:Invoice-2::Invoice##urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0::2.1',
  creditnote:'urn:oasis:names:specification:ubl:schema:xsd:CreditNote-2::CreditNote##urn:cen.eu:en16931:2017#compliant#urn:fdc:peppol.eu:2017:poacc:billing:3.0::2.1'
};

// Recommand answers {success:false, errors:{root:[...], "/Invoice/...":[...]}}: a short list for the user.
export function errorList(body){
  const errors=body&&body.errors,out=[];
  if(errors&&typeof errors==='object'){
    for(const [key,value] of Object.entries(errors)){
      for(const m of (Array.isArray(value)?value:[value])){const s=String(m??'').replace(/\s+/g,' ').trim();if(s)out.push((key==='root'?'':key.split('/').filter(Boolean).slice(-2).join('/')+': ')+s)}
    }
  }else if(body&&body.message)out.push(String(body.message));
  return out.slice(0,8).map(s=>s.slice(0,300));
}
