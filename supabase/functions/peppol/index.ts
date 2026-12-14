// Peppol e-facturen (Kwin 2026-12-14, "Fix peppol").
// The app builds the e-factuur (UBL, Peppol BIS 3.0) itself, from the same totals as the PDF.
// This function keeps the access point key on the server and does four things for the signed-in user:
//   status       is Peppol on, and is this account registered and verified?
//   register     register the account's company (KVK) with Recommand, sending only
//   verify_link  a fresh identity-check link
//   lookup       can this Peppol address receive invoices?
//   send         send the user's UBL over Peppol (sender must be the user's own registered address)
// Secrets: RECOMMAND_API_KEY, RECOMMAND_API_SECRET (and optionally RECOMMAND_API_URL).
// Without the key, status answers configured:false and the app hides "Versturen via Peppol".
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import {createClient} from "npm:@supabase/supabase-js@2";
import {XMLParser,XMLValidator} from "npm:fast-xml-parser@5.11.1";
import {companyPayload,documentIdentity,normalizePeppolId,errorList,DOCTYPE} from "./lib/peppol.mjs";

const URL=Deno.env.get("SUPABASE_URL")!,ANON=Deno.env.get("SUPABASE_ANON_KEY")!,SERVICE=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const KEY=Deno.env.get("RECOMMAND_API_KEY")||"",SECRET=Deno.env.get("RECOMMAND_API_SECRET")||"";
const API=(Deno.env.get("RECOMMAND_API_URL")||"https://app.recommand.eu").replace(/\/+$/,"");
const MONTHLY_LIMIT=Number(Deno.env.get("PEPPOL_MONTHLY_LIMIT")||50),MAX_XML=2*1024*1024;
const admin=createClient(URL,SERVICE,{auth:{persistSession:false,autoRefreshToken:false}});
const ORIGINS=new Set(["https://app.boekuna.nl","https://boekuna-boekhouding.onrender.com","https://kwinest-boekhouding.onrender.com","https://boekuna-qa-staging.onrender.com","http://localhost:3000","http://127.0.0.1:3000"]);

function cors(req:Request){const o=req.headers.get("origin")||"";return {"access-control-allow-origin":ORIGINS.has(o)?o:"https://app.boekuna.nl","access-control-allow-methods":"POST,OPTIONS","access-control-allow-headers":"authorization,apikey,content-type","vary":"Origin"}}
function out(req:Request,body:any,status=200){return new Response(JSON.stringify(body),{status,headers:{...cors(req),"content-type":"application/json","cache-control":"no-store"}})}
class Fail extends Error{constructor(public code:string,public status:number,message:string,public details:string[]=[]){super(message)}}
const configured=()=>!!(KEY&&SECRET);

async function recommand(path:string,method="GET",body?:any){
  const r=await fetch(API+path,{method,headers:{authorization:"Basic "+btoa(KEY+":"+SECRET),"content-type":"application/json",accept:"application/json"},body:body===undefined?undefined:JSON.stringify(body)});
  const data=await r.json().catch(()=>({}));
  return {ok:r.ok&&data?.success!==false,status:r.status,data};
}

async function auth(req:Request){
  const h=req.headers.get("Authorization")||"";if(!h.startsWith("Bearer "))return null;
  const userClient=createClient(URL,ANON,{global:{headers:{Authorization:h}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data,error}=await userClient.auth.getUser();if(error||!data.user)return null;
  return {user:data.user,userClient};
}
async function canOperate(sb:any){const {data,error}=await sb.rpc("can_operate_bookkeeping");if(error)throw new Fail("ENTITLEMENT_CHECK_FAILED",503,"Je abonnement kon niet worden gecontroleerd. Probeer het zo opnieuw.");return data===true}
async function row(userId:string){const {data,error}=await admin.from("peppol_companies").select("provider_company_id,peppol_id,is_verified").eq("user_id",userId).maybeSingle();if(error)throw error;return data}
function shown(r:any,url=""){return r?{peppol_id:r.peppol_id,is_verified:!!r.is_verified,verification_url:url||undefined}:null}

// Recommand is the source of truth for verification; remember it once it is true.
async function refreshVerified(userId:string,r:any){
  if(!r||r.is_verified)return r;
  const res=await recommand("/api/v1/companies/"+encodeURIComponent(r.provider_company_id));
  if(res.ok&&res.data?.company?.isVerified===true){await admin.from("peppol_companies").update({is_verified:true,updated_at:new Date().toISOString()}).eq("user_id",userId);return {...r,is_verified:true}}
  return r;
}

async function register(userId:string,sb:any){
  const existing=await row(userId);
  if(existing){const r=await refreshVerified(userId,existing);if(r.is_verified)return {company:shown(r)};const v=await recommand("/api/v1/companies/"+encodeURIComponent(r.provider_company_id)+"/verify","POST");return {company:shown(r,v.data?.verificationUrl||""),verification_url:v.data?.verificationUrl||""}}
  const {data,error}=await sb.from("ledger_state").select("state").eq("user_id",userId).maybeSingle();if(error)throw error;
  const built=companyPayload(data?.state?.company);
  if(built.problems)throw new Fail("COMPANY_INCOMPLETE",422,built.problems[0],built.problems);
  const res=await recommand("/api/v1/companies","POST",built.payload);
  if(!res.ok){const details=errorList(res.data);console.warn("peppol_register_failed",{status:res.status,details});throw new Fail("REGISTER_FAILED",502,"Aanmelden bij Peppol lukte niet. "+(details[0]||"Probeer het later opnieuw."),details)}
  const company=res.data.company||{};
  const rec={user_id:userId,provider:"recommand",provider_company_id:String(company.id||""),peppol_id:built.peppolId,is_verified:company.isVerified===true};
  if(!rec.provider_company_id)throw new Fail("REGISTER_FAILED",502,"Aanmelden bij Peppol lukte niet. Probeer het later opnieuw.");
  const ins=await admin.from("peppol_companies").insert(rec);if(ins.error)throw ins.error;
  return {company:shown(rec,res.data.verificationUrl||""),verification_url:res.data.verificationUrl||""};
}

async function verifyLink(userId:string){
  const r=await row(userId);if(!r)throw new Fail("NOT_REGISTERED",409,"Meld je bedrijf eerst aan voor Peppol.");
  const v=await recommand("/api/v1/companies/"+encodeURIComponent(r.provider_company_id)+"/verify","POST");
  if(!v.ok||!v.data?.verificationUrl)throw new Fail("VERIFY_LINK_FAILED",502,"Er kon geen bevestigingslink worden gemaakt. Probeer het later opnieuw.");
  return {verification_url:v.data.verificationUrl};
}

async function lookup(b:any){
  const id=normalizePeppolId(b.peppol_id);if(!id)throw new Fail("PEPPOL_ID_INVALID",400,"Dit Peppol-adres klopt niet.");
  const res=await recommand("/api/v1/verify","POST",{peppolAddress:id,includeBusinessCard:true});
  if(!res.ok)throw new Fail("LOOKUP_FAILED",502,"Peppol kon niet worden gecontroleerd. Probeer het later opnieuw.");
  return {peppol_id:id,reachable:res.data?.isValid===true,company_name:res.data?.companyName||null};
}

async function send(userId:string,b:any){
  const r=await refreshVerified(userId,await row(userId));
  if(!r)throw new Fail("NOT_REGISTERED",409,"Meld je bedrijf eerst aan voor Peppol.");
  if(!r.is_verified)throw new Fail("NOT_VERIFIED",409,"Bevestig eerst wie je bent via de link van Peppol.");
  const xml=String(b.xml||""),bytes=new TextEncoder().encode(xml).byteLength;
  if(!bytes||bytes>MAX_XML)throw new Fail("XML_INVALID",400,"De e-factuur is leeg of te groot.");
  if(/<!DOCTYPE|<!ENTITY/i.test(xml)||XMLValidator.validate(xml)!==true)throw new Fail("XML_INVALID",400,"De e-factuur is geen geldig bestand.");
  const parsed=new XMLParser({ignoreAttributes:false,attributeNamePrefix:"@_",removeNSPrefix:true,processEntities:false,parseTagValue:false}).parse(xml);
  const doc=documentIdentity(parsed);
  if(!doc||!doc.customer)throw new Fail("XML_INVALID",400,"De e-factuur mist het Peppol-adres van de klant.");
  // The sender in the XML must be this account's own registered address: nobody sends in another company's name.
  if(doc.supplier!==r.peppol_id)throw new Fail("SENDER_MISMATCH",403,"Het KVK-nummer op de factuur hoort niet bij je Peppol-aanmelding. Controleer je KVK-nummer bij Instellingen.");
  const since=new Date(Date.now()-30*24*3600*1000).toISOString();
  const {count,error:cErr}=await admin.from("peppol_documents").select("id",{count:"exact",head:true}).eq("user_id",userId).gte("sent_at",since);if(cErr)throw cErr;
  if((count||0)>=MONTHLY_LIMIT)throw new Fail("MONTHLY_LIMIT",429,"Je hebt deze maand al "+MONTHLY_LIMIT+" e-facturen via Peppol verstuurd. Stuur deze per e-mail of neem contact op.");
  const res=await recommand("/api/v1/"+encodeURIComponent(r.provider_company_id)+"/send","POST",{recipient:doc.customer,documentType:"xml",document:xml,doctypeId:DOCTYPE[doc.kind as "invoice"|"creditnote"]});
  if(!res.ok){
    const details=errorList(res.data);console.warn("peppol_send_failed",{status:res.status,details});
    const invalid=details.some(d=>/validation/i.test(d));
    throw new Fail(invalid?"DOCUMENT_INVALID":"SEND_FAILED",invalid?422:502,invalid?"De e-factuur werd geweigerd. Dit moet er nog kloppen:":"Versturen via Peppol lukte niet. Probeer het later opnieuw of stuur de factuur per e-mail.",details);
  }
  const d=res.data||{};
  if(d.sentOverPeppol===false)throw new Fail("NOT_DELIVERED",502,"De klant kon niet worden bereikt via Peppol. Stuur de factuur per e-mail.");
  const ins=await admin.from("peppol_documents").insert({user_id:userId,invoice_ref:String(b.invoice_ref||"").slice(0,120),invoice_number:String(b.invoice_number||doc.id||"").slice(0,80),kind:doc.kind,recipient:doc.customer,provider_document_id:d.id||null,delivery_status:d.deliveryStatus||null});
  if(ins.error)console.warn("peppol_log_failed",{message:ins.error.message});
  return {document_id:d.id||null,delivery_status:d.deliveryStatus||"pending",recipient:doc.customer};
}

Deno.serve(async(req:Request)=>{
  const ref=crypto.randomUUID();
  try{
    if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors(req)});
    const origin=req.headers.get("origin")||"";if(origin&&!ORIGINS.has(origin))return out(req,{ok:false,code:"PERMISSION_DENIED"},403);
    if(req.method!=="POST")return out(req,{ok:false,code:"METHOD_NOT_ALLOWED"},405);
    const ctx=await auth(req);if(!ctx)return out(req,{ok:false,code:"AUTH_SESSION_EXPIRED",message:"Log opnieuw in."},401);
    const b=await req.json().catch(()=>({}));const action=String(b?.action||"");
    if(action==="status"){
      if(!configured())return out(req,{ok:true,configured:false,company:null});
      const r=await refreshVerified(ctx.user.id,await row(ctx.user.id));
      return out(req,{ok:true,configured:true,company:shown(r)});
    }
    if(!configured())throw new Fail("NOT_CONFIGURED",503,"Versturen via Peppol staat nog niet aan.");
    if(!["register","verify_link","lookup","send"].includes(action))throw new Fail("INVALID_ACTION",400,"Onbekende actie.");
    if(!(await canOperate(ctx.userClient)))throw new Fail("ACCOUNT_READ_ONLY",403,"Je account staat op alleen-lezen. Verleng je abonnement om te versturen.");
    let result:any;
    if(action==="register")result=await register(ctx.user.id,ctx.userClient);
    else if(action==="verify_link")result=await verifyLink(ctx.user.id);
    else if(action==="lookup")result=await lookup(b);
    else result=await send(ctx.user.id,b);
    console.info("peppol",{action,user_ref:ctx.user.id,ok:true});
    return out(req,{ok:true,...result});
  }catch(e:any){
    if(e instanceof Fail)return out(req,{ok:false,code:e.code,message:e.message,details:e.details,reference_id:ref},e.status);
    console.error("peppol_error",{ref,message:String(e?.message||e).slice(0,300)});
    return out(req,{ok:false,code:"UNKNOWN",message:"Er ging iets mis met Peppol. Probeer het later opnieuw.",reference_id:ref},500);
  }
});
