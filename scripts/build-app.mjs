import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync} from 'node:child_process';
import {resolveReleaseProfile,isReleaseFeatureEnabled} from './release-profile.mjs';
import {generateDarkTheme,appCssSources} from './theme-dark-generate.mjs';

const here=path.dirname(fileURLToPath(import.meta.url));
const root=path.resolve(here,'..');
const target=path.join(root,'dist','app');
const appSource=path.join(root,'kwinest','index.html');
const manifestSource=path.join(root,'public','manifest.webmanifest');
const assetsSource=path.join(root,'public','assets');
const releaseProfile=resolveReleaseProfile();
const releaseFeatures=releaseProfile.features;
const assistantFlag=String(process.env.BOEKUNA_ASSISTANT_ENABLED??'true').trim().toLowerCase();
const assistantRequested=!['0','false','no','off'].includes(assistantFlag);
const assistantEnabled=isReleaseFeatureEnabled(releaseFeatures,'personalAssistant')&&assistantRequested;

const appAssets=[
  'boekuna-app-icon-180.png',
  'boekuna-app-icon-192.png',
  'boekuna-app-icon-512.png',
  'boekuna-app-icon-maskable-512.png',
  'boekuna-app-icon.svg',
  'boekuna-symbol-reversed.svg',
  'boekuna-symbol.svg',
  'brand-v2.css',
  'favicon-32.png',
  'financial-correction.js',
  'document-intelligence.js',
  ...(assistantEnabled?['personal-insights.js','personal-assistant-qna.js','personal-insights-ui.js']:[]),
  'personal-insights.css',
  'document-review-v2.js',
  'document-review-v2.css',
  'kvk-company-lookup.js',
  'kvk-company-lookup.css',
  'mobile-polish-round-2.css',
  'mobile-polish-round-2.js',
  'mobile-product.css',
  'mobile-product.js',
  ...(isReleaseFeatureEnabled(releaseFeatures,'developerMode')?['developer-mode.js']:[])
];

for(const file of [appSource,manifestSource,assetsSource]){
  if(!fs.existsSync(file))throw new Error('Missing app build source: '+path.relative(root,file));
}

// App fonts: Latin subsets with only the weight axis (Inter 87 kB, Space Grotesk 33 kB instead of 344 + 134 kB).
const appFonts=['app-inter-var.woff2','app-space-grotesk-var.woff2'].map(name=>path.join(root,'kwinest','app-assets',name));
for(const file of appFonts)if(!fs.existsSync(file))throw new Error('Missing app font source: '+path.relative(root,file));

let appHtml=fs.readFileSync(appSource,'utf8');

const devFlag=String(process.env.BOEKUNA_DEV_MODE||'').trim().toLowerCase();
const developerModeEnabled=isReleaseFeatureEnabled(releaseFeatures,'developerMode')&&['1','true','yes','on'].includes(devFlag);
const deploymentEnvironment=String(process.env.BOEKUNA_DEPLOYMENT_ENV||'production').trim().toLowerCase();
const developerAllowedOrigins=String(process.env.BOEKUNA_DEV_ALLOWED_ORIGINS||'').split(',').map(v=>v.trim().replace(/\/$/,'')).filter(Boolean);
const productionOrigins=new Set([
  'https://app.boekuna.nl',
  'https://boekuna.nl',
  'https://www.boekuna.nl',
  'https://boekuna-boekhouding.onrender.com',
  'https://kwinest-boekhouding.onrender.com'
]);
const kvkPreview=process.env.BOEKUNA_KVK_PREVIEW==='true';
// KVK search needs a paid KVK API key; it stays hidden unless a build turns it on.
const kvkLookup=kvkPreview||process.env.BOEKUNA_KVK_LOOKUP==='true';
if(kvkLookup){
  const lookupMarker='window.BOEKUNA_KVK_LOOKUP=false;';
  if(!appHtml.includes(lookupMarker))throw new Error('KVK lookup marker missing');
  appHtml=appHtml.replace(lookupMarker,'window.BOEKUNA_KVK_LOOKUP=true;');
}
// Brandfetch Logo API: the Client ID is publishable (it is part of every logo URL), so it is baked into the page at build time.
// A secret Brandfetch API key must never end up here; anything that does not look like a Client ID is skipped. The value is never printed.
const brandfetchClientId=String(process.env.BOEKUNA_BRANDFETCH_CLIENT_ID||process.env.BRANDFETCH_CLIENT_ID||'').trim();
if(brandfetchClientId){
  const marker="window.BOEKUNA_BRANDFETCH_CLIENT_ID='';";
  if(!appHtml.includes(marker))throw new Error('Brandfetch client id marker missing');
  if(/^[A-Za-z0-9_-]{8,80}$/.test(brandfetchClientId)){
    appHtml=appHtml.replace(marker,'window.BOEKUNA_BRANDFETCH_CLIENT_ID='+JSON.stringify(brandfetchClientId)+';');
    console.log('Brandfetch logos: on (Client ID set)');
  }else console.warn('Brandfetch logos: off (the configured value does not look like a Client ID; logos fall back to the relation\'s own site)');
}
if(kvkPreview){
  if(developerModeEnabled||!['preview','staging'].includes(deploymentEnvironment))throw new Error('KVK preview requires an isolated preview build without Developer Mode');
  const previewUrl=String(process.env.BOEKUNA_SUPABASE_URL||'').replace(/\/$/,'');
  const previewKey=String(process.env.BOEKUNA_SUPABASE_PUBLISHABLE_KEY||'');
  if(previewUrl!=='https://ozisiotrzeubwbffnxyr.supabase.co'||!previewKey)throw new Error('KVK preview requires the approved isolated Supabase project and publishable key');
  const marker='window.BOEKUNA_KVK_PREVIEW=false;';
  if(!appHtml.includes(marker))throw new Error('KVK preview marker missing');
  appHtml=appHtml.replace(marker,'window.BOEKUNA_KVK_PREVIEW=true;');
  appHtml=appHtml.replace("const SUPABASE_URL='https://vuwfyhtejsxhdfyvkkeq.supabase.co';",'const SUPABASE_URL='+JSON.stringify(previewUrl)+';');
  appHtml=appHtml.replace("const SUPABASE_PUBLISHABLE_KEY='sb_publishable_miAZ6CBZShVcmmNwlnEDgA_aGw1X4aP';",'const SUPABASE_PUBLISHABLE_KEY='+JSON.stringify(previewKey)+';');
}
if(developerModeEnabled){
  if(!['development','preview','staging'].includes(deploymentEnvironment)){
    throw new Error('Refusing Developer Mode for production or unknown environment: '+deploymentEnvironment);
  }
  if(!developerAllowedOrigins.length||developerAllowedOrigins.some(origin=>productionOrigins.has(origin))){
    throw new Error('Developer Mode requires an explicit non-production origin allowlist');
  }
  const devSupabaseUrl=String(process.env.BOEKUNA_SUPABASE_URL||'').trim().replace(/\/$/,'');
  const devSupabaseKey=String(process.env.BOEKUNA_SUPABASE_PUBLISHABLE_KEY||'').trim();
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(devSupabaseUrl)||devSupabaseUrl==='https://vuwfyhtejsxhdfyvkkeq.supabase.co'){
    throw new Error('Developer Mode requires an explicit non-production Supabase project');
  }
  if(!devSupabaseKey)throw new Error('Developer Mode requires BOEKUNA_SUPABASE_PUBLISHABLE_KEY');
  const defaultConfig="window.BOEKUNA_DEV_MODE_CONFIG=Object.freeze({enabled:false,environment:'production',allowedOrigins:[]});";
  if(!appHtml.includes(defaultConfig))throw new Error('Developer Mode source marker missing');
  appHtml=appHtml.replace(defaultConfig,
    "window.BOEKUNA_DEV_MODE_CONFIG=Object.freeze({enabled:true,environment:"+JSON.stringify(deploymentEnvironment)+",allowedOrigins:"+JSON.stringify(developerAllowedOrigins)+"});");
  const prodUrl="const SUPABASE_URL='https://vuwfyhtejsxhdfyvkkeq.supabase.co';";
  const prodKey="const SUPABASE_PUBLISHABLE_KEY='sb_publishable_miAZ6CBZShVcmmNwlnEDgA_aGw1X4aP';";
  if(!appHtml.includes(prodUrl)||!appHtml.includes(prodKey))throw new Error('Supabase source markers changed');
  appHtml=appHtml.replace(prodUrl,"const SUPABASE_URL="+JSON.stringify(devSupabaseUrl)+";");
  appHtml=appHtml.replace(prodKey,"const SUPABASE_PUBLISHABLE_KEY="+JSON.stringify(devSupabaseKey)+";");
}

// Strangler step: keep the legacy combined source available for rollback while
// producing an app-only deploy artifact. These markers are intentionally strict:
// if the legacy document changes, fail the build rather than silently ship a
// partially stripped surface.
const marketingStart="let lastMarketingPage='home';";
const authStart="function showAuth(mode='login',prefillEmail=''){";
const start=appHtml.indexOf(marketingStart);
const end=appHtml.indexOf(authStart,start);
if(start<0||end<0||end<=start)throw new Error('Legacy marketing/auth boundary markers changed');
appHtml=appHtml.slice(0,start)+appHtml.slice(end);

// Product-host auth must link back to the public site, never re-render marketing.
appHtml=appHtml.replaceAll(
  'onclick="goMarketingPage(lastMarketingPage||\'home\')"',
  'onclick="location.href=\'https://boekuna.nl/\'"'
);

// Public/legal/product-information links leave the app origin.
const publicLinkMap=new Map([
  ['/privacy/','https://boekuna.nl/privacy/'],
  ['/voorwaarden/','https://boekuna.nl/voorwaarden/'],
  ['/support/','https://boekuna.nl/support/'],
  ['/account-verwijderen/','https://boekuna.nl/account-verwijderen/'],
  ['/prijzen/','https://boekuna.nl/prijzen/'],
  ['/hoe-het-werkt/','https://boekuna.nl/hoe-het-werkt/']
]);
for(const [from,to] of publicLinkMap){
  appHtml=appHtml.replaceAll('href="'+from+'"','href="'+to+'"');
  appHtml=appHtml.replaceAll("location.href='"+from+"'","location.href='"+to+"'");
}

// The same map, for runtime code in app assets that builds public links itself.
const publicLinksMarker='<meta name="theme-color" content="#FFFFFF" />';
if(!appHtml.includes(publicLinksMarker))throw new Error('Public links marker changed');
appHtml=appHtml.replace(publicLinksMarker,publicLinksMarker+'\n<script>window.BOEKUNA_PUBLIC_LINKS=Object.freeze('+JSON.stringify(Object.fromEntries(publicLinkMap))+');</script>');

// Logged-out, logout and auth-failure states stay on the product host and render auth.
appHtml=appHtml.replace(
  "else if(wantsRegister)showAuth('register');else if(wantsLogin)showAuth('login');else showLanding();",
  "else if(wantsRegister)showAuth('register');else showAuth('login');"
);
appHtml=appHtml.replaceAll("closeModal();showLanding()","closeModal();showAuth('login')");
appHtml=appHtml.replaceAll(
  "state=structuredClone(DEFAULT);showLanding()",
  "state=structuredClone(DEFAULT);showAuth('login')"
);
appHtml=appHtml.replace(
  "else if(wantsLogin||wantsRegister){showAuth(wantsRegister?'register':'login');authError(mapAuthError(err,'auth'))}else showLanding()",
  "else {showAuth(wantsRegister?'register':'login');authError(mapAuthError(err,'auth'))}"
);
appHtml=appHtml.replace(
  "window.addEventListener('popstate',()=>{if(document.getElementById('mainApp').style.display==='none')showLanding()});",
  "window.addEventListener('popstate',()=>{if(document.getElementById('mainApp').style.display==='none'){const u=new URL(location.href);showAuth(u.searchParams.get('register')==='1'?'register':'login')}});"
);

// Product host is not an SEO landing surface.
if(!appHtml.includes('name="robots"')){
  appHtml=appHtml.replace(
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />\n<meta name="robots" content="noindex,nofollow" />'
  );
}
appHtml=appHtml.replace(
  '<title>Boekuna — slim boekhouden voor ondernemers</title>',
  '<title>Boekuna — je administratie</title>'
);

for(const forbidden of ['showLanding(','function marketingNav','function showMarketingPage','goMarketingPage(','lastMarketingPage']){
  if(appHtml.includes(forbidden))throw new Error('App-only build still contains legacy marketing runtime: '+forbidden);
}
if(!appHtml.includes("else if(wantsRegister)showAuth('register');else showAuth('login');")){
  throw new Error('App-only auth fallback was not rewritten');
}

// Theme boot: apply this device's last theme choice before the first paint, so a dark
// preference never flashes white. kwinest/app-assets/theme.js takes over after load.
const themeMetaMarker='<meta name="theme-color" content="#FFFFFF" />';
if(!appHtml.includes(themeMetaMarker))throw new Error('Theme-color meta marker changed');
const themeBoot="<script id=\"boekuna-theme-boot\">(function(){var p='system',d=document.documentElement;try{p=localStorage.getItem('boekuna-theme')||'system'}catch(e){}if(p!=='light'&&p!=='dark')p='system';var dark=p==='dark'||(p==='system'&&!!window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);d.dataset.themePref=p;d.dataset.theme=dark?'dark':'light';try{localStorage.removeItem('boekuna-band');localStorage.removeItem('boekuna-sfeer')}catch(e){}d.style.colorScheme=dark?'dark':'light';var m=document.querySelector('meta[name=\"theme-color\"]');if(m)m.setAttribute('content',dark?'#15191C':'#FFFFFF')})();</script>";
appHtml=appHtml.replace(themeMetaMarker,themeMetaMarker+'\n<meta name="color-scheme" content="light dark" />\n'+themeBoot);

// Release stamp for feedback context: which build a report came from. Render sets
// RENDER_GIT_COMMIT; local builds fall back to the checked-out commit.
let buildCommit=String(process.env.RENDER_GIT_COMMIT||'').trim();
if(!buildCommit){try{buildCommit=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim()}catch(e){buildCommit=''}}
const buildStamp={release:/^[0-9a-f]{7,40}$/i.test(buildCommit)?buildCommit.slice(0,12):'dev',profile:releaseProfile.name};
appHtml=appHtml.replace(themeMetaMarker,themeMetaMarker+'\n<script>window.BOEKUNA_BUILD=Object.freeze('+JSON.stringify(buildStamp)+');</script>');

// App-only progressive document review layer. Keep the combined rollback source untouched.
// The source contains literal </head> tokens inside print templates, so stylesheet
// injection must use the unique real document head/body boundary. The final </body>
// remains the real document closing tag and is safe for the review runtime.
function injectBeforeLast(html,marker,content){
  const index=html.lastIndexOf(marker);
  if(index<0)throw new Error('Missing app document marker: '+marker);
  return html.slice(0,index)+content+html.slice(index);
}
// Boekuna intro (kwinest/app-assets/boot-intro.*): inlined, so the very first frame already shows the
// branded screen without an extra request. The markup sits right after <body> in the source.
const bootIntroScript='<script id="boekuna-boot-intro"></script>';
if(appHtml.split(bootIntroScript).length!==2)throw new Error('Boot intro script marker changed');
const bootIntroCss=fs.readFileSync(path.join(root,'kwinest','app-assets','boot-intro.css'),'utf8');
const bootIntroJs=fs.readFileSync(path.join(root,'kwinest','app-assets','boot-intro.js'),'utf8');
if(/<\/(style|script)/i.test(bootIntroCss+bootIntroJs))throw new Error('Boot intro assets must not close their own inline tag');
appHtml=appHtml.replace(bootIntroScript,'<script id="boekuna-boot-intro">'+bootIntroJs+'</script>');
appHtml=appHtml.replace(themeMetaMarker,themeMetaMarker+'\n<style id="boekuna-boot-intro-style">'+bootIntroCss+'</style>');
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/document-review-v2.js?v=20261011a"></script>\n');
const mobileHeadBoundary='</head>\n<body>';
if(!appHtml.includes(mobileHeadBoundary))throw new Error('Mobile app head boundary changed');
appHtml=appHtml.replace(mobileHeadBoundary,'<link rel="stylesheet" href="/assets/document-review-v2.css?v=20261009a">\n<link rel="stylesheet" href="/assets/personal-insights.css?v=20261004c">\n<link rel="stylesheet" href="/assets/mobile-product.css?v=20261007a" media="(max-width:820px)">\n<link rel="stylesheet" href="/assets/product-color-polish.css?v=20261006a">\n<style id="boekuna-app-mobile-compact-overrides">@media (max-width:820px){#mainApp #appMain #content.content{padding-top:14px!important}#mobileBottomNav.mobile-bottom-nav .mobile-bottom-nav-item.active{-webkit-appearance:none!important;appearance:none!important;background:transparent!important;background-color:transparent!important;background-image:none!important;color:#2F7D3B!important;box-shadow:none!important;border-top:0!important;font-weight:700!important}#mobileBottomNav.mobile-bottom-nav .mobile-bottom-nav-item.active .icon,#mobileBottomNav.mobile-bottom-nav .mobile-bottom-nav-item.active span{color:#2F7D3B!important}}@media (max-width:359px){#mainApp .product-kpis.grid-4{grid-template-columns:1fr!important}}</style>\n<link rel="stylesheet" href="/assets/product-ux-polish-round-3.css?v=20261009i">\n<link rel="stylesheet" href="/assets/mobile-flow-simplification.css?v=20261008e" media="(max-width:820px)">\n<link rel="stylesheet" href="/assets/calm-ux.css?v=20261009i">\n<link rel="stylesheet" href="/assets/settings-center.css?v=20261008a">\n<link rel="stylesheet" href="/assets/exports-filters.css?v=20261007a">\n<link rel="stylesheet" href="/assets/period-filters.css?v=20261008d">\n<link rel="stylesheet" href="/assets/feedback.css?v=20261101a">\n<link rel="stylesheet" href="/assets/theme-dark.css?v=20261007a">\n<link rel="stylesheet" href="/assets/document-viewer.css?v=20261008c">\n<link rel="stylesheet" href="/assets/bank-documents.css?v=20261008a">\n<link rel="stylesheet" href="/assets/motion.css?v=20261212a">\n<link rel="stylesheet" href="/assets/look.css?v=20261212p">\n'+mobileHeadBoundary);
const mobileNavStateMarker="function syncMobileNavigationState(){\n const current=mobilePrimarySection(page);\n document.querySelectorAll('[data-mobile-page]').forEach(btn=>{const active=btn.dataset.mobilePage===current;btn.classList.toggle('active',active);if(active)btn.setAttribute('aria-current','page');else btn.removeAttribute('aria-current')});\n const more=document.querySelector('[data-mobile-more]');if(more){const active=current==='more';more.classList.toggle('active',active);if(active)more.setAttribute('aria-current','page');else more.removeAttribute('aria-current')}\n updateMobileAccountIdentity()\n}";
if(!appHtml.includes(mobileNavStateMarker))throw new Error('Mobile navigation state marker changed');
appHtml=appHtml.replace(mobileNavStateMarker,"function syncMobileNavigationState(){\n const current=mobilePrimarySection(page);\n document.querySelectorAll('[data-mobile-page]').forEach(btn=>{const active=btn.dataset.mobilePage===current;btn.classList.toggle('active',active);btn.style.setProperty('background-color','transparent','important');if(active)btn.setAttribute('aria-current','page');else btn.removeAttribute('aria-current')});\n const more=document.querySelector('[data-mobile-more]');if(more){const active=current==='more';more.classList.toggle('active',active);more.style.setProperty('background-color','transparent','important');if(active)more.setAttribute('aria-current','page');else more.removeAttribute('aria-current')}\n updateMobileAccountIdentity()\n}");
const assistantRuntimeMarker='\n<script>\nconst USERS_KEY=';
if(!appHtml.includes(assistantRuntimeMarker))throw new Error('Assistant app runtime marker changed');

function removeBuiltSourceLine(marker,label='Release gate'){
  const lines=appHtml.split('\n');
  const matches=[];
  lines.forEach((line,index)=>{if(line.includes(marker))matches.push(index)});
  if(matches.length!==1)throw new Error(label+' marker changed: '+marker);
  lines.splice(matches[0],1);
  appHtml=lines.join('\n');
}
function removeBuiltRange(startMarker,endMarker,label='Release gate'){
  const startIndex=appHtml.indexOf(startMarker);
  const endIndex=appHtml.indexOf(endMarker,startIndex);
  if(startIndex<0||endIndex<0||endIndex<=startIndex)throw new Error(label+' range changed');
  appHtml=appHtml.slice(0,startIndex)+appHtml.slice(endIndex);
}
function guardBuiltFunction(signature,feature){
  const marker=signature+'{';
  if(!appHtml.includes(marker))throw new Error('Release function marker changed: '+signature);
  appHtml=appHtml.replace(marker,marker+"if(!releaseFeatureEnabled("+JSON.stringify(feature)+"))return;");
}

const disabledPageFallbacks={};
function disableBuiltPage(pageName,fallback){
  removeBuiltSourceLine('data-page="'+pageName+'"','Release navigation');
  disabledPageFallbacks[pageName]=fallback;
}
if(!assistantEnabled)disableBuiltPage('insights','dashboard');
if(!isReleaseFeatureEnabled(releaseFeatures,'advancedReports')){
  disableBuiltPage('control','dashboard');
  disableBuiltPage('cashflow','reports');
  disableBuiltPage('ledger','reports');
}
if(!isReleaseFeatureEnabled(releaseFeatures,'bookings'))disableBuiltPage('bookings','dashboard');
if(!isReleaseFeatureEnabled(releaseFeatures,'timeTracking')||!isReleaseFeatureEnabled(releaseFeatures,'mileage'))disableBuiltPage('hours','dashboard');
if(!isReleaseFeatureEnabled(releaseFeatures,'serviceCatalog'))disableBuiltPage('services','invoices');

const navigateMarker='async function navigate(p,opts={}){';
if(!appHtml.includes(navigateMarker))throw new Error('Release navigation guard marker changed');
if(Object.keys(disabledPageFallbacks).length){
  appHtml=appHtml.replace(
    navigateMarker,
    navigateMarker+"\n const releaseFallback="+JSON.stringify(disabledPageFallbacks)+"[p];if(releaseFallback)p=releaseFallback;"
  );
  const renderMarker='function render(){';
  if(!appHtml.includes(renderMarker))throw new Error('Release render guard marker changed');
  appHtml=appHtml.replace(
    renderMarker,
    renderMarker+"\n const releaseRenderFallback="+JSON.stringify(disabledPageFallbacks)+"[page];if(releaseRenderFallback){page=releaseRenderFallback;const releaseTitle=document.getElementById('pageTitle');if(releaseTitle)releaseTitle.textContent=PAGE_TITLES[page]||PAGE_TITLES.dashboard;}"
  );
}

if(assistantEnabled){
  appHtml=appHtml.replace(assistantRuntimeMarker,'\n<script src="/assets/personal-insights.js?v=20261010b"></script>\n<script src="/assets/personal-assistant-qna.js?v=20261010a"></script>\n<script src="/assets/personal-insights-ui.js?v=20261213a"></script>'+assistantRuntimeMarker);
}else{
  removeBuiltSourceLine('dashboard-ask-bookuna','Assistant disable');
  const summaryGridMarker='#mainApp .dashboard-summary-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));';
  if(!appHtml.includes(summaryGridMarker))throw new Error('Assistant summary-grid marker changed');
  appHtml=appHtml.replace(summaryGridMarker,'#mainApp .dashboard-summary-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));');
}

if(!isReleaseFeatureEnabled(releaseFeatures,'bookings')){
  removeBuiltSourceLine("if(upcoming.length)items.push({key:'bookings'","Release booking attention");
  const bookingAttention=" state.bookings.filter(b=>['planned','confirmed'].includes(b.status)&&daysUntil(b.date)>=0&&daysUntil(b.date)<=2&&!b.reminderSent).forEach(b=>add('booking-'+b.id,'bookings',b.title||b.description||b.service||'Afspraak',dateNL(b.date)+' · herinnering nog niet verstuurd',()=>openBookingAttention(b.id),'Open'));";
  if(!appHtml.includes(bookingAttention))throw new Error('Release booking worklist marker changed');
  appHtml=appHtml.replace(bookingAttention,'');
  for(const signature of ['function newBooking()','function saveBooking()','function markBookingReminder(id)','function completeBooking(id)','function markNoShow(id)','function invoiceFromBooking(id)','function openBookingAttention(id)','async function confirmBookingReminder(id)'])guardBuiltFunction(signature,'bookings');
}
if(!isReleaseFeatureEnabled(releaseFeatures,'timeTracking')){
  for(const signature of ['function newHour()','function saveHour()'])guardBuiltFunction(signature,'timeTracking');
}
if(!isReleaseFeatureEnabled(releaseFeatures,'mileage')){
  for(const signature of ['function newMileage()','function saveMileage()'])guardBuiltFunction(signature,'mileage');
}
if(!isReleaseFeatureEnabled(releaseFeatures,'serviceCatalog')){
  for(const signature of ["function newService(editId='')","function editService(id)","function saveService(id='')","function deleteService(id)"])guardBuiltFunction(signature,'serviceCatalog');
  removeBuiltRange('<div class="invoice-service-picker">','<div id="invoiceLines">','Release service picker');
}
if(!isReleaseFeatureEnabled(releaseFeatures,'advancedReports')){
  for(const signature of ["function newPlannedCash(id='')","function editPlannedCash(id)","function savePlannedCash()","function deletePlannedCash(id)"])guardBuiltFunction(signature,'advancedReports');
  const attentionSingle=" if(rows.length===1){rows[0].action();return}";
  if(!appHtml.includes(attentionSingle))throw new Error('Release attention fallback marker changed');
  appHtml=appHtml.replace(attentionSingle,attentionSingle+"\n if(!releaseFeatureEnabled('advancedReports')){rows[0].action();return}");
  const attentionFooterStart=" const total=attentionRows().length,more=";
  const attentionFooterAt=appHtml.indexOf(attentionFooterStart);
  const openInfoAt=appHtml.indexOf(",openInfo=",attentionFooterAt);
  if(attentionFooterAt<0||openInfoAt<0)throw new Error('Release attention footer marker changed');
  appHtml=appHtml.slice(0,attentionFooterAt)+" const total=attentionRows().length,more=''"+appHtml.slice(openInfoAt);
}
if(!isReleaseFeatureEnabled(releaseFeatures,'advancedDocumentExceptions')){
  for(const signature of ['function newSettlement()','function saveSettlement()'])guardBuiltFunction(signature,'advancedDocumentExceptions');
}
if(
  !isReleaseFeatureEnabled(releaseFeatures,'bookings')||
  !isReleaseFeatureEnabled(releaseFeatures,'serviceCatalog')||
  !isReleaseFeatureEnabled(releaseFeatures,'advancedDocumentExceptions')
){
  const quickStart='function quickMenu(){';
  const quickEnd='function nextInvoiceNumber()';
  const startIndex=appHtml.indexOf(quickStart),endIndex=appHtml.indexOf(quickEnd,startIndex);
  if(startIndex<0||endIndex<0)throw new Error('Release quick-menu marker changed');
  const quickCore=`function quickMenu(){if(phoneLayout())return modal('Nieuw',quickMenuPhoneHtml(false));modal('Nieuw',\`<div class="quick-action-group"><div class="quick-action-heading">Dagelijks</div><div class="quick-action-grid">\${quickActionButton('Scannen','Foto van je bon, de rest doet Boekuna','i-upload',"openUploadSourcePicker('auto')",true)}\${quickActionButton('Factuur','In een minuut klaar','i-file','newInvoice()',true)}\${quickActionButton('Kosten boeken','Zonder bon, met de hand','i-receipt','newExpense()')}\${quickActionButton('Banktransactie','Een betaling invoeren','i-bank','newTransaction()')}\${quickActionButton('Relatie','Klant of leverancier','i-users','newContact()')}</div></div>\${phoneLayout()?'<div class="quick-action-group"><div class="quick-action-heading">Meer</div><div class="quick-action-grid">'+quickMenuPhoneExtras(true)+'</div></div>':''}\`)}\n`;
  appHtml=appHtml.slice(0,startIndex)+quickCore+appHtml.slice(endIndex);
}

if(!isReleaseFeatureEnabled(releaseFeatures,'peppol')){
  const profilePeppol="<div class=\"field\"><label>Peppol / e-factuur ID</label><input name=\"peppolId\" value=\"${esc(c.peppolId||'')}\" placeholder=\"Optioneel\"></div>";
  const contactPeppol="<div class=\"field\"><label for=\"contactPeppol\">E-factuur / Peppol ID</label><input id=\"contactPeppol\" name=\"peppolId\" value=\"${esc(c?.peppolId||'')}\" placeholder=\"Optioneel\"></div>";
  for(const [needle,label] of [[profilePeppol,'profile'],[contactPeppol,'contact']]){
    if(!appHtml.includes(needle))throw new Error('Release Peppol '+label+' marker changed');
    appHtml=appHtml.replace(needle,'');
  }
  const profileKeys="['name','tradeName','contactName','email','phone','website','address','postal','city','country','kvk','vat','iban','bic','bankAccountName','peppolId','invoicePrefix']";
  const releaseProfileKeys="['name','tradeName','contactName','email','phone','website','address','postal','city','country','kvk','vat','iban','bic','bankAccountName','invoicePrefix']";
  if(!appHtml.includes(profileKeys))throw new Error('Release Peppol profile persistence marker changed');
  appHtml=appHtml.replace(profileKeys,releaseProfileKeys);
  const contactSave="peppolId:String(d.get('peppolId')||'').trim()";
  if(!appHtml.includes(contactSave))throw new Error('Release Peppol contact persistence marker changed');
  appHtml=appHtml.replace(contactSave,"peppolId:existing?.peppolId||''");
  const contactDisplay="${c.peppolId?\`<div class=\"help\">E-factuur: ${esc(c.peppolId)}</div>\`:''}";
  if(!appHtml.includes(contactDisplay))throw new Error('Release Peppol contact display marker changed');
  appHtml=appHtml.replace(contactDisplay,'');
}
if(!isReleaseFeatureEnabled(releaseFeatures,'foreignVatAdvancedUX')){
  const vatTreatmentField='<div class="field"><label>Btw-behandeling *</label><select name="taxTreatment" id="taxTreatment"><option value="standard" ${defaultTreatment===\'standard\'?\'selected\':\'\'}>Binnenland · normale btw</option><option value="reverse">Btw verlegd</option><option value="icp">EU · intracommunautair / 0%</option><option value="exempt">Btw-vrijgesteld</option><option value="kor" ${defaultTreatment===\'kor\'?\'selected\':\'\'}>KOR · geen btw</option></select><div class="help">Alleen aanpassen bij een bijzondere btw-situatie.</div></div>';
  if(!appHtml.includes(vatTreatmentField))throw new Error('Release foreign VAT invoice marker changed');
  appHtml=appHtml.replace(vatTreatmentField,'<input type="hidden" name="taxTreatment" id="taxTreatment" value="${esc(defaultTreatment)}">');
}

// App-only colour semantics: neutral financial amounts are not warnings.
// Keep the rollback source untouched because PR #217 currently owns kwinest/index.html.
const productToneReplacements=[
  ["sent:['Openstaand','info']","sent:['Openstaand','']"],
  ["credit:['Credit','info']","credit:['Credit','']"],
  ["productKpi('Uitgaven',money(out),extraHelpVisible()?'Negatieve bankregels':'','i-receipt','warning')","productKpi('Uitgaven',money(out),extraHelpVisible()?'Negatieve bankregels':'','i-receipt','neutral')"],
  ["productKpi('Deze maand uitgegeven',money(spent),monthRows.length+' bankregel'+(monthRows.length===1?'':'s'),'i-receipt','warning')","productKpi('Deze maand uitgegeven',money(spent),monthRows.length+' bankregel'+(monthRows.length===1?'':'s'),'i-receipt','neutral')"],
  ["productKpi('Winstmarge',margin+'%',extraHelpVisible()?'Van omzet':'','i-chart',margin<0?'error':'primary')","productKpi('Winstmarge',margin+'%',extraHelpVisible()?'Van omzet':'','i-chart',margin<0?'warning':'primary')"],
  ["dashboard-kpi dashboard-kpi-secondary kpi-tone-warning\" onclick=\"navigate(\\'expenses\\')","dashboard-kpi dashboard-kpi-secondary kpi-tone-neutral\" onclick=\"navigate(\\'expenses\\')"],
  ["productKpi('Nog te ontvangen',money(open),openRows.length+' open '+(openRows.length===1?'factuur':'facturen'),'i-file','support')","productKpi('Nog te ontvangen',money(open),openRows.length+' open '+(openRows.length===1?'factuur':'facturen'),'i-file','neutral')"],
  ["productKpi('Ontvangen btw',money(output),'','i-chart','support')","productKpi('Ontvangen btw',money(output),'','i-chart','neutral')"],
  ["productKpi('Btw die je kunt terugvragen',money(input),'','i-receipt','support')","productKpi('Btw die je kunt terugvragen',money(input),'','i-receipt','neutral')"],
  ["productKpi('Te verwerken',String(toProcess),extraHelpVisible()?'Nog niet gekoppeld':'','i-upload','support')","productKpi('Te verwerken',String(toProcess),extraHelpVisible()?'Nog niet gekoppeld':'','i-upload','neutral')"],
  ["dashboard-kpi dashboard-kpi-secondary kpi-tone-support\" onclick=\"navigate(\\'vat\\')","dashboard-kpi dashboard-kpi-secondary kpi-tone-neutral\" onclick=\"navigate(\\'vat\\')"],
  ["dashboard-kpi dashboard-kpi-secondary dashboard-kpi-receivables '+(kpi.overdueReceivables>0?'has-attention ':'')+'kpi-tone-support","dashboard-kpi dashboard-kpi-secondary dashboard-kpi-receivables '+(kpi.overdueReceivables>0?'has-attention ':'')+'kpi-tone-neutral"]
];
for(const [needle,replacement] of productToneReplacements){
  const first=appHtml.indexOf(needle),second=first<0?-1:appHtml.indexOf(needle,first+needle.length);
  if(first<0||second>=0)throw new Error('Product colour tone marker changed: '+needle);
  appHtml=appHtml.slice(0,first)+replacement+appHtml.slice(first+needle.length);
}

const releaseRuntime="const BOEKUNA_RELEASE_PROFILE=Object.freeze("+JSON.stringify({name:releaseProfile.name,features:releaseFeatures})+");\nfunction releaseFeatureEnabled(key){return BOEKUNA_RELEASE_PROFILE.features?.[key]===true}\n";
if(!appHtml.includes(assistantRuntimeMarker))throw new Error('Release runtime marker changed');
appHtml=appHtml.replace(assistantRuntimeMarker,'\n<script>\n'+releaseRuntime+'const USERS_KEY=');
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/mobile-product.js?v=20261022a"></script>\n');
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/mobile-flow-simplification.js?v=20261022b"></script>\n');
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/calm-ux.js?v=20261212a"></script>\n');
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/settings-center.js?v=20261213a"></script>\n');
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/quotes.js?v=20261104a"></script>\n');
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/recurring-invoices.js?v=20261028a"></script>\n');
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/qrcode.js?v=20261023a"></script>\n');
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/theme.js?v=20261009i"></script>\n');
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/feedback.js?v=20261101a"></script>\n');
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/document-viewer.js?v=20261008f"></script>\n');
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/native-local-first.js?v=20261008a"></script>\n');
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/sortable.min.js?v=1.15.6" defer></script>\n<script src="/assets/look.js?v=20261212a"></script>\n');
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/motion.js?v=20261214a"></script>\n');
// Press feel (Kwin 2026-10-26): buttons sink under a finger and tick on a phone. Its stylesheet goes last in the document's
// own <head> (the first </head>; later ones sit inside print templates in the script).
{const headEnd=appHtml.indexOf('</head>');if(headEnd<0)throw new Error('Missing app document marker: </head>');
appHtml=appHtml.slice(0,headEnd)+'<link rel="stylesheet" href="/assets/press.css?v=20261029a">\n'+appHtml.slice(headEnd);}
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/press.js?v=20261213a"></script>\n');
// Handige trucjes (Kwin 2026-10-28): right keyboard per field, Enter goes to the next field, amounts as you type them,
// smart pre-fill, bigger tap areas, swipe and long press in lists, shortcuts on a computer. Stylesheet next to press.css.
{const headEnd=appHtml.indexOf('</head>');appHtml=appHtml.slice(0,headEnd)+'<link rel="stylesheet" href="/assets/handig.css?v=20261028d">\n'+appHtml.slice(headEnd);}
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/handig.js?v=20261212a"></script>\n');
// Swipe left and right between the phone tabs (Kwin 2026-10-28). After handig.js, so a list row's own swipe goes first.
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/vegen.js?v=20261212a"></script>\n');
// Desktop in the phone's style (Kwin 2026-10-28, keuze A): last in the head so it paints over the older desktop rules; only from 821px.
{const headEnd=appHtml.indexOf('</head>');appHtml=appHtml.slice(0,headEnd)+'<link rel="stylesheet" href="/assets/desktop.css?v=20261106d">\n'+appHtml.slice(headEnd);}
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/desktop.js?v=20261028a"></script>\n');
// Vertrouwen (Kwin 2026-11-01, "slechte reviews concurrenten" 1-3, 5, 7-10): price promise, cancelling, btw checks,
// several costs at once and calm to-dos. After the app's own scripts, since it wraps a few of their functions.
{const headEnd=appHtml.indexOf('</head>');appHtml=appHtml.slice(0,headEnd)+'<link rel="stylesheet" href="/assets/vertrouwen.css?v=20261101a">\n'+appHtml.slice(headEnd);}
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/vertrouwen.js?v=20261212a"></script>\n');
// Psychologische trucjes (Kwin 2026-11-01): the scan shows its steps with a bar, how long things take, the quarter bar, a fresh
// start and a fixed bonnenmoment, what a bon is worth, a calm end after sending. Last, so it wraps the app as the others left it.
{const headEnd=appHtml.indexOf('</head>');appHtml=appHtml.slice(0,headEnd)+'<link rel="stylesheet" href="/assets/gevoel.css?v=20261102a">\n'+appHtml.slice(headEnd);}
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/gevoel.js?v=20261212a"></script>\n');
{const headEnd=appHtml.indexOf('</head>');appHtml=appHtml.slice(0,headEnd)+'<link rel="stylesheet" href="/assets/helder.css?v=20261212p">\n<link rel="stylesheet" href="/assets/zoeken.css?v=20261102a">\n'+appHtml.slice(headEnd);}
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/helder.js?v=20261101b"></script>\n');
// UI-trucs (Kwin 2026-11-04): Revolut, iPhone and competitor patterns so every screen says one thing one way. Last in the head
// and last in the body: the ask sheet, small cents everywhere, links without underline, the title that stays when you scroll.
{const headEnd=appHtml.indexOf('</head>');appHtml=appHtml.slice(0,headEnd)+'<link rel="stylesheet" href="/assets/klopt.css?v=20261105a">\n'+'<link rel="stylesheet" href="/assets/strak.css?v=20261213a">\n'+'<link rel="stylesheet" href="/assets/premium.css?v=20261213c">\n'+'<link rel="stylesheet" href="/assets/titanium.css?v=20261213b">\n'+'<link rel="stylesheet" href="/assets/puntjes.css?v=20261213c">\n'+'<link rel="stylesheet" href="/assets/kleurvast.css?v=20261214c">\n'+appHtml.slice(headEnd);}
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/klopt.js?v=20261213a"></script>\n');
// Premium gevoel (Kwin 2026-12-12): last, after gevoel and klopt, so it wraps their versions of the overview and search.
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/premium.js?v=20261213d"></script>\n');
// E-factuur + Peppol (Kwin 2026-12-14, "Fix peppol"): UBL download and Versturen via Peppol in the invoice sheet.
appHtml=injectBeforeLast(appHtml,'</body>','<script src="/assets/e-factuur.js?v=20261214a"></script>\n');

fs.rmSync(target,{recursive:true,force:true});
fs.mkdirSync(target,{recursive:true});
fs.writeFileSync(path.join(target,'index.html'),appHtml,'utf8');
fs.copyFileSync(manifestSource,path.join(target,'manifest.webmanifest'));

// Public pages live on boekuna.nl only. Old links, store listings and typed URLs such as
// app.boekuna.nl/privacy/ must not 404: each public path gets a tiny forwarding page,
// generated from the same publicLinkMap as the in-app links (one source of truth).
for(const [from,to] of publicLinkMap){
  const dir=path.join(target,from.replace(/^\/|\/$/g,''));
  fs.mkdirSync(dir,{recursive:true});
  const href=JSON.stringify(to);
  fs.writeFileSync(path.join(dir,'index.html'),'<!doctype html>\n<html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><link rel="canonical" href='+href+'><meta http-equiv="refresh" content="0; url='+to+'"><title>Boekuna</title><script>location.replace('+href+'+location.hash)</script></head><body style="font-family:system-ui,sans-serif;padding:24px"><p>Deze pagina staat op <a href='+href+'>'+to.replace('https://','')+'</a>.</p></body></html>\n','utf8');
}
const appAssetsTarget=path.join(target,'assets');
fs.mkdirSync(appAssetsTarget,{recursive:true});
for(const asset of appAssets){
  const sourceFile=path.join(assetsSource,asset);
  if(!fs.existsSync(sourceFile))throw new Error('Missing app asset: '+asset);
  fs.copyFileSync(sourceFile,path.join(appAssetsTarget,asset));
}

// Document review is app-only. Keep the shared public/marketing copies byte-identical.
for(const asset of ['boekuna-app-favicon.svg','document-review-v2.js','document-review-v2.css','product-color-polish.css','product-ux-polish-round-3.css','mobile-flow-simplification.js','mobile-flow-simplification.css','calm-ux.js','calm-ux.css','settings-center.js','quotes.js','recurring-invoices.js','qrcode.js','settings-center.css','theme.js','theme-dark.css','period-filters.css','feedback.js','feedback.css','exports-filters.css','document-viewer.js','document-viewer.css','bank-documents.css','native-local-first.js','motion.css','look.js','look.css','motion.js','sortable.min.js','login-museumbeeld.webp','app-PlayfairDisplay-latin.woff2']){
  const sourceFile=path.join(root,'kwinest','app-assets',asset);
  if(!fs.existsSync(sourceFile))throw new Error('Missing app-only review asset: '+asset);
  fs.copyFileSync(sourceFile,path.join(appAssetsTarget,asset));
}
for(const asset of ['press.css','press.js','handig.css','handig.js','vegen.js','desktop.css','desktop.js','vertrouwen.css','vertrouwen.js','gevoel.css','gevoel.js','helder.css','helder.js','zoeken.css','klopt.css','klopt.js','strak.css','premium.css','premium.js','titanium.css','puntjes.css','kleurvast.css','e-factuur.js'])fs.copyFileSync(path.join(root,'kwinest','app-assets',asset),path.join(appAssetsTarget,asset));

// Assistant integration is app-only. Keep shared public mobile assets byte-identical
// to the marketing source and patch only the generated product artifact.
function patchBuiltAppAsset(asset,needle,replacement){
  const file=path.join(appAssetsTarget,asset);
  const source=fs.readFileSync(file,'utf8');
  const first=source.indexOf(needle);
  const second=first<0?-1:source.indexOf(needle,first+needle.length);
  if(first<0||second>=0)throw new Error('App-only asset patch marker changed: '+asset);
  fs.writeFileSync(file,source.slice(0,first)+replacement+source.slice(first+needle.length),'utf8');
}
patchBuiltAppAsset(
  'mobile-product.js',
  `    var review=dashboardAttentionItems().filter(function(item){return /document|bon/i.test(item.key+' '+item.title)});
    // Existing attention entries supply their own authorized destination/action.
    if(review.length){
      var action=button('Documenten controleren',function(){review[0].action()},'btn mobile-vat-attention');
      root.querySelector('.product-kpis')?.after(action);
    }`,
  `    // Btw stays an information screen; document review remains available from Bonnetjes/attention flows.`
);
// Phone list rows say which invoice or cost they show, so handig.js can swipe and long-press them.
patchBuiltAppAsset('mobile-product.js','        entry = invoiceEntry(item);\n','        entry = invoiceEntry(item);\n        entry.dataset.bkInvoice = item.id;\n');
patchBuiltAppAsset('mobile-product.js',"        metadata(entry.firstChild, 'Btw ' + expenseVatRateLabel(item));\n","        metadata(entry.firstChild, 'Btw ' + expenseVatRateLabel(item));\n        entry.dataset.bkExpense = item.id;\n");
// Phone cost rows show the category the way you picked it ("Reclame", not the stored key "Marketing").
patchBuiltAppAsset(
  'mobile-product.js',
  "(item.category || 'Categorie controleren')",
  "((typeof expenseCategoryLabel === 'function' ? expenseCategoryLabel(item.category) : item.category) || 'Categorie controleren')"
);
if(assistantEnabled){
  patchBuiltAppAsset(
    'mobile-polish-round-2.js',
    "      +'</div></section>'\n      +'<section class=\"settings-group\"><h2 class=\"settings-group-label\">Beveiliging & privacy</h2><div class=\"settings-list\">'",
    "      +'</div></section>'\n      +renderAssistantSettingsSafe()\n      +'<section class=\"settings-group\"><h2 class=\"settings-group-label\">Beveiliging & privacy</h2><div class=\"settings-list\">'"
  );
  patchBuiltAppAsset(
    'mobile-product.js',
    "var titles=['Bedrijfsgegevens','Factuurinstellingen','Boekhouding','Beveiliging en privacy','Data en export','Abonnement en account','Account verwijderen'];",
    "var titles=['Bedrijfsgegevens','Factuurinstellingen','Boekhouding','Assistent & inzichten','Beveiliging en privacy','Data en export','Abonnement en account','Account verwijderen'];"
  );
  patchBuiltAppAsset(
    'mobile-product.js',
    "var descriptions=['Naam, adres en betaalgegevens','Factuurlayout en e-mailbericht','Fiscale instellingen en reserves','Je account beschermen','Download of herstel je administratie','Je plan en account beheren','Acties met extra bevestiging'];",
    "var descriptions=['Naam, adres en betaalgegevens','Factuurlayout en e-mailbericht','Fiscale instellingen en reserves','Persoonlijke tips en samenvattingen','Je account beschermen','Download of herstel je administratie','Je plan en account beheren','Acties met extra bevestiging'];"
  );
}
// Beginner-first Settings is app-only: patch the generated product asset so
// the public/marketing source remains byte-identical.
patchBuiltAppAsset(
  'mobile-polish-round-2.js',
  `      +'<button class="btn" onclick="exportInvoicesCSV()">Facturen · CSV</button>'
      +'<button class="btn" onclick="exportExpensesCSV()">Kosten · CSV</button>'
      +'<button class="btn" onclick="exportJournalCSV()">Journaal · CSV</button>'
      +'<button class="btn" onclick="exportAuditCSV()">Auditlog · CSV</button>'
      +'<button class="btn" onclick="exportBackup()">Administratie-back-up</button>'`,
  `      +'<button class="btn" onclick="exportInvoicesCSV()">Facturen · CSV</button>'
      +'<button class="btn" onclick="exportExpensesCSV()">Kosten · CSV</button>'
      +'<button class="btn" onclick="exportBackup()">Administratie-back-up</button>'`
);
patchBuiltAppAsset(
  'mobile-polish-round-2.js',
  `      +'</div><div class="help critical-help">Exporteer, importeer of herstel je bestaande administratie zonder de boekhoudlogica te wijzigen.</div></div>';`,
  `      +'</div><div class="help critical-help">Exporteer, importeer of herstel je administratie.</div>'
      +'<details class="secondary-disclosure settings-advanced-exports"><summary>Technische exports</summary><div class="disclosure-body settings-export-grid">'
      +'<button class="btn" onclick="exportJournalCSV()">Journaal · CSV</button>'
      +'<button class="btn" onclick="exportAuditCSV()">Auditlog · CSV</button>'
      +'</div><div class="help critical-help">Voor boekhoudkundige controle of overdracht. Je dagelijkse administratie heeft deze exports niet nodig.</div></details></div>';`
);
patchBuiltAppAsset(
  'mobile-polish-round-2.js',
  `      +'<section class="settings-group"><h2 class="settings-group-label">Bedrijf</h2><div class="settings-list">'
      +settingsItem('Bedrijfsgegevens','Beheer je bedrijfsnaam, adres, contactgegevens en betaalinformatie.','navigate(\\'profile\\')')
      +'</div></section>'
      +'<section class="settings-group"><h2 class="settings-group-label">Facturen</h2>'`,
  `      +'<section class="settings-group"><h2 class="settings-group-label">Bedrijf</h2><div class="settings-list">'
      +settingsItem('Bedrijfsgegevens','Beheer je bedrijfsnaam, adres, contactgegevens en betaalinformatie.','navigate(\\'profile\\')')
      +'</div></section>'
      +'<section class="settings-group"><h2 class="settings-group-label">Weergave</h2><div class="card settings-compact">'
      +'<label class="settings-view-toggle" for="extraHelpToggle"><span><strong>Extra uitleg tonen</strong></span><input type="checkbox" role="switch" id="extraHelpToggle" aria-label="Extra uitleg tonen" '+(extraHelpVisible()?'checked':'')+' onchange="setExtraHelpEnabled(this.checked)"></label>'
      +'</div></section>'
      +'<section class="settings-group"><h2 class="settings-group-label">Facturen</h2>'`
);
patchBuiltAppAsset(
  'mobile-polish-round-2.js',
  `      +'<section class="settings-group"><h2 class="settings-group-label">Bedrijf</h2><div class="settings-list">'`,
  `      +'<section class="settings-group"><h2 class="settings-group-label">Mijn bedrijf</h2><div class="settings-list">'`
);
patchBuiltAppAsset(
  'mobile-polish-round-2.js',
  `      +settingsItem('Belastingpot','Beheer het bestaande reservepercentage bij je cashflow.','navigate(\\'cashflow\\')')
      +'</div></section>'`,
  `      +(typeof releaseFeatureEnabled!=='function'||releaseFeatureEnabled('advancedReports')?settingsItem('Belastingpot','Beheer het bestaande reservepercentage bij je cashflow.','navigate(\\'cashflow\\')'):'')
      +'</div></section>'`
);
patchBuiltAppAsset(
  'mobile-polish-round-2.js',
  `      +'<section class="settings-group"><h2 class="settings-group-label">Data</h2>'+dataCard+'<div class="settings-list">'+recovery+'</div></section>'`,
  `      +'<section class="settings-group"><h2 class="settings-group-label">Data & export</h2>'+dataCard+'<div class="settings-list">'+recovery+'</div></section>'`
);
patchBuiltAppAsset(
  'mobile-polish-round-2.js',
  `      +'<section class="settings-group"><h2 class="settings-group-label">Account</h2>'`,
  `      +'<section class="settings-group"><h2 class="settings-group-label">Abonnement & account</h2>'`
);
if(assistantEnabled){
  patchBuiltAppAsset(
    'mobile-product.js',
    "var titles=['Bedrijfsgegevens','Factuurinstellingen','Boekhouding','Assistent & inzichten','Beveiliging en privacy','Data en export','Abonnement en account','Account verwijderen'];",
    "var titles=['Mijn bedrijf','Facturen','Boekhouding','Assistent & inzichten','Beveiliging & privacy','Data & export','Abonnement & account','Account verwijderen'];"
  );
}else{
  patchBuiltAppAsset(
    'mobile-product.js',
    "var titles=['Bedrijfsgegevens','Factuurinstellingen','Boekhouding','Beveiliging en privacy','Data en export','Abonnement en account','Account verwijderen'];",
    "var titles=['Mijn bedrijf','Facturen','Boekhouding','Beveiliging & privacy','Data & export','Abonnement & account','Account verwijderen'];"
  );
}
if(assistantEnabled){
  patchBuiltAppAsset(
    'mobile-product.js',
    "var titles=['Mijn bedrijf','Facturen','Boekhouding','Assistent & inzichten','Beveiliging & privacy','Data & export','Abonnement & account','Account verwijderen'];",
    "var titles=['Mijn bedrijf','Weergave','Facturen','Boekhouding','Assistent & inzichten','Beveiliging & privacy','Data & export','Abonnement & account','Account verwijderen'];"
  );
  patchBuiltAppAsset(
    'mobile-product.js',
    "var descriptions=['Naam, adres en betaalgegevens','Factuurlayout en e-mailbericht','Fiscale instellingen en reserves','Persoonlijke tips en samenvattingen','Je account beschermen','Download of herstel je administratie','Je plan en account beheren','Acties met extra bevestiging'];",
    "var descriptions=['Naam, adres en betaalgegevens','Extra uitleg aan- of uitzetten','Factuurlayout en e-mailbericht','Fiscale instellingen en reserves','Persoonlijke tips en samenvattingen','Je account beschermen','Download of herstel je administratie','Je plan en account beheren','Acties met extra bevestiging'];"
  );
}else{
  patchBuiltAppAsset(
    'mobile-product.js',
    "var titles=['Mijn bedrijf','Facturen','Boekhouding','Beveiliging & privacy','Data & export','Abonnement & account','Account verwijderen'];",
    "var titles=['Mijn bedrijf','Weergave','Facturen','Boekhouding','Beveiliging & privacy','Data & export','Abonnement & account','Account verwijderen'];"
  );
  patchBuiltAppAsset(
    'mobile-product.js',
    "var descriptions=['Naam, adres en betaalgegevens','Factuurlayout en e-mailbericht','Fiscale instellingen en reserves','Je account beschermen','Download of herstel je administratie','Je plan en account beheren','Acties met extra bevestiging'];",
    "var descriptions=['Naam, adres en betaalgegevens','Extra uitleg aan- of uitzetten','Factuurlayout en e-mailbericht','Fiscale instellingen en reserves','Je account beschermen','Download of herstel je administratie','Je plan en account beheren','Acties met extra bevestiging'];"
  );
}

if(!isReleaseFeatureEnabled(releaseFeatures,'serviceCatalog')){
  patchBuiltAppAsset(
    'mobile-polish-round-2.js',
    '    deleteService=function(id){',
    "    deleteService=function(id){if(!releaseFeatureEnabled('serviceCatalog'))return;"
  );
}
if(!isReleaseFeatureEnabled(releaseFeatures,'advancedReports')){
  patchBuiltAppAsset(
    'mobile-polish-round-2.js',
    '    deletePlannedCash=function(id){',
    "    deletePlannedCash=function(id){if(!releaseFeatureEnabled('advancedReports'))return;"
  );
}
// A confirmed scan can be corrected later from its row menu (Bonnetjes), next to Bekijken.
patchBuiltAppAsset(
  'mobile-polish-round-2.js',
  "      items.push({label:'Bestandsnaam bewerken',action:function(){openDocumentRename(d.id)}});",
  "      if(typeof scannedDocumentEditState==='function'&&scannedDocumentEditState(d).ok)items.push({label:'Bewerken',action:function(){editScannedDocument(d.id)}});\n      items.push({label:'Bestandsnaam bewerken',action:function(){openDocumentRename(d.id)}});"
);
patchBuiltAppAsset(
  'mobile-product.css',
  "  #mainApp .dashboard-kpi-profit, #mainApp .dashboard-kpi:last-child { grid-column:1/-1!important; }",
  "  #mainApp .dashboard-kpi-profit { grid-column:1/-1!important; }"
);

// One spacing rhythm for every page (kwinest/app-assets/spacing.css): after the other app layers, before Dark Mode.
{
  const indexFile=path.join(target,'index.html');
  const html=fs.readFileSync(indexFile,'utf8');
  const darkLink='<link rel="stylesheet" href="/assets/theme-dark.css?v=20261007a">';
  if(html.split(darkLink).length!==2)throw new Error('Spacing layer marker changed');
  fs.copyFileSync(path.join(root,'kwinest','app-assets','spacing.css'),path.join(appAssetsTarget,'spacing.css'));
  fs.writeFileSync(indexFile,html.replace(darkLink,'<link rel="stylesheet" href="/assets/spacing.css?v=20261008b">\n'+darkLink),'utf8');
}

// Dark Mode: derive dark equivalents of every hardcoded colour from the final cascade, then
// load them just before the hand-written theme-dark.css refinements.
{
  const indexFile=path.join(target,'index.html');
  let builtHtml=fs.readFileSync(indexFile,'utf8');
  const readBuiltAsset=file=>{const f=path.join(appAssetsTarget,file);return fs.existsSync(f)?fs.readFileSync(f,'utf8'):null};
  fs.writeFileSync(path.join(appAssetsTarget,'theme-dark-generated.css'),generateDarkTheme(appCssSources(builtHtml,readBuiltAsset)),'utf8');
  const darkLink='<link rel="stylesheet" href="/assets/theme-dark.css?v=20261007a">';
  if(builtHtml.split(darkLink).length!==2)throw new Error('Dark theme stylesheet marker changed');
  builtHtml=builtHtml.replace(darkLink,'<link rel="stylesheet" href="/assets/theme-dark-generated.css?v=20261007a">\n'+darkLink);
  fs.writeFileSync(indexFile,builtHtml,'utf8');
}

for(const file of appFonts)fs.copyFileSync(file,path.join(appAssetsTarget,path.basename(file)));

console.log('App build complete:',path.relative(root,target),'with system UI typography polish');
