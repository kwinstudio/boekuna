/* BOEKUNA premium — what makes an app feel expensive, proven (Kwin 2026-12-12, "premium gevoel", round 1 of the
   50-point list, artifact 7sjvmDC4UQ2tgQ4Nc4Rimg, plus the useful tips of his Instagram polish list). Each part names
   its number on that list. Looks live in premium.css; the month line and milestones (32 + 45) live in gevoel.js, the
   error texts (42) in the app's friendlyErrorText, so nothing is done twice.
   2   the latest numbers when you come back to the app, quietly (Linear: data is there, refresh behind it)
   1+5 logos and receipt photos fade in on a grey shape, nothing jumps (Nielsen Norman "skeleton screens", CLS)
   9   at most five rows in an overview block (Hick; luxury pages show fewer items)
   10  an empty list gets a fine line drawing above its one button
   16  a changed amount rolls per digit, like a meter (Revolut balance); replaces motion.js's count-up
   18  the Rapportages line draws itself once per visit (peak-end, Kahneman 1993)
   25+26 the active tab has a filled icon; the green dot marks a chosen option
   27  the start screen's black band slides into the app's band
   29  a member card at the top of Instellingen (Revolut plan card, endowment effect)
   31  "Jouw jaar in Boekuna" in December and January (Spotify Wrapped, peak-end)
   33  a welcome from Kwin in the start list, with the "a person answers" promise (Superhuman, reciprocity)
   38  "Alles bewaard · 19:42" under Instellingen (Nielsen heuristic 1: show the status)
   39  hide amounts with one tap (Revolut, ING, bunq)
   44  a calm end when the btw return is done (peak-end)
   47  ⌘K / Ctrl+K: search and do, with actions in the existing search (Linear, Raycast)
   I4  long file names are shortened in the middle, so the extension stays
   Never: confetti, streaks, upgrade banners in the middle of your work (43). */
(function(){
  'use strict';
  var root=document.documentElement;
  // Automated browsers (tests, screenshots) get the plain app like motion.js, handig.js and klopt.js; ?premium=1 turns it on.
  var forced=/[?&]premium=1\b/.test(location.search);
  var testRun=false;
  try{testRun=typeof TEST_MODE_NO_AUTH!=='undefined'&&TEST_MODE_NO_AUTH===true}catch(e){}
  if((navigator.webdriver||testRun)&&!forced)return;
  root.classList.add('bk-premium');

  var reduced=window.matchMedia?window.matchMedia('(prefers-reduced-motion: reduce)'):{matches:false};
  var phone=window.matchMedia?window.matchMedia('(max-width: 820px)'):{matches:false};
  // App helpers are global functions; state, page, money and the sync bookkeeping are global bindings, read by name.
  function app(name){return typeof window[name]==='function'?window[name]:null}
  function call(name){var f=app(name);return f?f.apply(null,[].slice.call(arguments,1)):undefined}
  function st(){try{return typeof state!=='undefined'?state:null}catch(e){return null}}
  function pg(){try{return typeof page==='string'?page:''}catch(e){return ''}}
  function testMode(){try{return typeof TEST_MODE_NO_AUTH!=='undefined'&&TEST_MODE_NO_AUTH===true}catch(e){return false}}
  function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
  function euro(n){try{return money(n)}catch(e){return '€ '+Number(n||0).toFixed(2).replace('.',',')}}
  function now(){return window.__premiumNow?new Date(window.__premiumNow):new Date()}
  function iso(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
  function wrap(name,make){var orig=window[name];if(typeof orig!=='function'||orig.__premium)return;var fn=make(orig);fn.__premium=true;window[name]=fn}
  function store(key,value){try{if(value===undefined)return localStorage.getItem('boekuna-'+key)||'';if(value===null)localStorage.removeItem('boekuna-'+key);else localStorage.setItem('boekuna-'+key,value)}catch(e){return ''}}
  var MONTHS=['januari','februari','maart','april','mei','juni','juli','augustus','september','oktober','november','december'];
  function plural(n,one,many){return n+' '+(n===1?one:many)}
  var SVG='http://www.w3.org/2000/svg';

  /* ---------- 25 + 26. The active tab has a filled icon ---------- */
  var FILLED={
    'i-home':'<path fill="currentColor" stroke="none" d="M12 2.6 2.4 10.6a1 1 0 0 0 .64 1.77H5V20a1 1 0 0 0 1 1h3.5v-6.2a.8.8 0 0 1 .8-.8h3.4a.8.8 0 0 1 .8.8V21H18a1 1 0 0 0 1-1v-7.63h1.96a1 1 0 0 0 .64-1.77z"/>',
    'i-in':'<mask id="bkm-in"><rect width="24" height="24" fill="#fff"/><path d="M15.5 8.5l-7 7M8.5 9.5v6h6" stroke="#000" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></mask><circle cx="12" cy="12" r="10" fill="currentColor" stroke="none" mask="url(#bkm-in)"/>',
    'i-out':'<mask id="bkm-out"><rect width="24" height="24" fill="#fff"/><path d="M8.5 15.5l7-7M9.5 8.5h6v6" stroke="#000" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"/></mask><circle cx="12" cy="12" r="10" fill="currentColor" stroke="none" mask="url(#bkm-out)"/>',
    'i-folder':'<path fill="currentColor" stroke="none" d="M2.5 6.2A1.7 1.7 0 0 1 4.2 4.5h5.3a1.7 1.7 0 0 1 1.2.5l1.6 1.6h7.5a1.7 1.7 0 0 1 1.7 1.7v10.5a1.7 1.7 0 0 1-1.7 1.7H4.2a1.7 1.7 0 0 1-1.7-1.7z"/>'
  };
  function addFilledSymbols(){
    if(document.getElementById('i-home-fill'))return;
    var holder=document.getElementById('i-home');holder=holder&&holder.closest('svg');if(!holder)return;
    Object.keys(FILLED).forEach(function(id){
      var s=document.createElementNS(SVG,'symbol');s.setAttribute('id',id+'-fill');s.setAttribute('viewBox','0 0 24 24');s.innerHTML=FILLED[id];holder.appendChild(s);
    });
  }
  function syncTabs(){
    var items=document.querySelectorAll('#mobileBottomNav .mobile-bottom-nav-item use');
    for(var i=0;i<items.length;i++){
      var use=items[i],btn=use.closest('.mobile-bottom-nav-item'),base=use.getAttribute('data-bk-icon')||use.getAttribute('href')||'';
      base=base.replace(/-fill$/,'');if(!FILLED[base.slice(1)])continue;
      use.setAttribute('data-bk-icon',base);
      var want=btn.classList.contains('active')?base+'-fill':base;
      if(use.getAttribute('href')!==want)use.setAttribute('href',want);
    }
  }

  /* ---------- 16. Amounts roll per digit ---------- */
  var COUNT='.metric-value,.dashboard-summary-value';
  var lastValues={};
  function countKey(el,i){return pg()+'|'+i}
  function roll(el,from,to){
    // Only the digits that changed roll; the rest of the text stays exactly as the app wrote it.
    var walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),nodes=[],n;
    while((n=walker.nextNode()))nodes.push(n);
    var pos=0,fromChars=from.split(''),sameShape=from.replace(/\d/g,'0')===to.replace(/\d/g,'0'),any=false;
    nodes.forEach(function(node){
      var text=node.nodeValue,frag=document.createDocumentFragment(),buf='';
      for(var k=0;k<text.length;k++,pos++){
        var ch=text[k],old=fromChars[pos];
        if(/\d/.test(ch)&&(!sameShape||old!==ch)){
          if(buf){frag.appendChild(document.createTextNode(buf));buf=''}
          var up=!sameShape||Number(ch)>Number(old||0);
          var span=document.createElement('span');span.className='bk-odo'+(up?'':' is-down');span.style.setProperty('--d',(Math.min(k,6)*30)+'ms');
          span.innerHTML='<span class="bk-odo-col"><span>'+(sameShape?old:'0')+'</span><span>'+ch+'</span></span><span class="bk-odo-ghost">'+ch+'</span>';
          frag.appendChild(span);any=true;
        }else buf+=ch;
      }
      if(buf)frag.appendChild(document.createTextNode(buf));
      node.parentNode.replaceChild(frag,node);
    });
    if(!any)return;
    clearTimeout(el.__bkOdo);el.__bkOdoLive=true;
    // Back to plain text afterwards, so fitting the number to the screen and copying it keep working.
    el.__bkOdo=setTimeout(function(){el.querySelectorAll('.bk-odo').forEach(function(s){s.replaceWith(document.createTextNode(s.querySelector('.bk-odo-ghost').textContent))});el.normalize();el.__bkOdoLive=false},900);
  }
  // A copy of the screen taken mid-roll (the swipe neighbours, a re-render) must never keep the rolling digits:
  // their text would read "011033000". Anything rolling that is not the live roll goes straight back to plain text.
  function settleCopies(){
    var list=document.querySelectorAll('.bk-odo');
    for(var i=0;i<list.length;i++){
      var s=list[i],host=s.closest('.metric-value,.dashboard-summary-value');
      if(host&&host.__bkOdoLive&&!s.closest('.bk-peek,[data-bk-shown],[inert]'))continue;
      var g=s.querySelector('.bk-odo-ghost');s.replaceWith(document.createTextNode(g?g.textContent:''));if(host)host.normalize();
    }
  }
  function checkCounts(){
    if(window.__boekunaPeekRender)return;
    var els=document.querySelectorAll('#content '+COUNT.split(',').join(',#content '));
    for(var i=0;i<els.length;i++){
      var el=els[i];if(el.closest('.bk-peek,[inert]'))continue;var key=countKey(el,i),text=el.textContent;
      if(el.querySelector('.bk-odo'))continue;
      var before=lastValues[key];lastValues[key]=text;
      if(before===undefined||before===text||reduced.matches)continue;
      if(!/\d/.test(text))continue;
      roll(el,before,text);
    }
  }

  /* ---------- 18. The Rapportages line draws itself, once per visit ---------- */
  var drawnFor='';
  function drawReportLine(){
    if(pg()!=='reports'||reduced.matches){if(pg()!=='reports')drawnFor='';return}
    var path=document.querySelector('#content .report-story-line path:not([stroke-dasharray])');if(!path||drawnFor)return;
    drawnFor='reports';
    var len=0;try{len=path.getTotalLength()}catch(e){len=0}if(!len)return;
    path.style.strokeDasharray=len;path.style.strokeDashoffset=len;
    path.getBoundingClientRect();
    path.style.transition='stroke-dashoffset .7s cubic-bezier(.3,.7,.2,1)';path.style.strokeDashoffset='0';
    setTimeout(function(){path.style.strokeDasharray='';path.style.strokeDashoffset='';path.style.transition=''},800);
  }

  /* ---------- 1 + 5. Logos and photos fade in on their grey shape ---------- */
  function fadeImages(scope){
    var imgs=scope.querySelectorAll('.document-viewer img, .doc-thumb img, .receipt-photo img, img.bk-fade');
    for(var i=0;i<imgs.length;i++){
      var img=imgs[i];if(img.__bkFade)continue;img.__bkFade=true;
      if(img.complete&&img.naturalWidth)continue;
      img.classList.add('bk-img-wait');
      img.addEventListener('load',function(){this.classList.remove('bk-img-wait')},{once:true});
      img.addEventListener('error',function(){this.classList.remove('bk-img-wait')},{once:true});
    }
  }

  /* ---------- I4. Long file names: shorten in the middle ---------- */
  function middle(text,max){
    if(text.length<=max)return text;
    var dot=text.lastIndexOf('.'),ext=dot>0&&text.length-dot<=6?text.slice(dot):'',stem=ext?text.slice(0,dot):text,keep=max-ext.length-1;
    var head=Math.ceil(keep*0.6),tail=keep-head;
    return stem.slice(0,head)+'…'+stem.slice(stem.length-tail)+ext;
  }
  function shortenNames(){
    if(pg()!=='documents')return;
    var max=phone.matches?26:48;
    document.querySelectorAll('#content .mobile-card-title, #content td .doc-name, #content .document-name').forEach(function(el){
      if(el.children.length)return;
      var full=el.getAttribute('data-bk-full')||el.textContent;
      if(full.length<=max)return;
      el.setAttribute('data-bk-full',full);el.title=full;el.textContent=middle(full,max);
    });
  }

  /* ---------- 9. At most five rows in an overview block ---------- */
  function trimOverview(){
    if(pg()!=='dashboard')return;
    document.querySelectorAll('#content .r1d-recent').forEach(function(box){
      var rows=box.querySelectorAll('.r1d-recent-row');
      for(var i=0;i<rows.length;i++)rows[i].classList.toggle('bk-over',i>=5);
    });
  }

  /* ---------- 10. An empty list gets a fine line drawing ---------- */
  var DRAW={
    invoices:'<rect x="18" y="10" width="44" height="58" rx="6"/><path d="M28 26h24M28 36h24M28 46h14"/><path d="M28 58h10"/><circle cx="56" cy="60" r="3.2" class="bk-dot"/>',
    expenses:'<path d="M22 10h36v58l-6-4-6 4-6-4-6 4-6-4-6 4z"/><path d="M30 26h20M30 36h20M30 46h12"/><circle cx="50" cy="54" r="3.2" class="bk-dot"/>',
    documents:'<path d="M22 10h36v58l-6-4-6 4-6-4-6 4-6-4-6 4z"/><path d="M30 26h20M30 36h20M30 46h12"/><circle cx="50" cy="54" r="3.2" class="bk-dot"/>',
    contacts:'<circle cx="40" cy="30" r="12"/><path d="M18 66c2-12 11-18 22-18s20 6 22 18"/><circle cx="58" cy="22" r="3.2" class="bk-dot"/>',
    _:'<rect x="16" y="14" width="48" height="52" rx="8"/><path d="M26 32h28M26 42h20"/><circle cx="54" cy="56" r="3.2" class="bk-dot"/>'
  };
  function drawEmpty(){
    document.querySelectorAll('#content .empty .empty-icon:not(.bk-drawn)').forEach(function(icon){
      var shape=DRAW[pg()]||DRAW._;
      var svg=document.createElementNS(SVG,'svg');svg.setAttribute('viewBox','0 0 80 80');svg.setAttribute('aria-hidden','true');svg.setAttribute('class','empty-icon bk-drawn');svg.innerHTML=shape;
      icon.replaceWith(svg);
    });
  }

  /* ---------- 29. Member card at the top of Instellingen ---------- */
  function memberCard(){
    var card=document.querySelector('#content .settings-profile-card');if(!card)return;
    // Only on the Instellingen list itself: inside a section the big card would push the content down.
    if(document.querySelector('#content [data-view="detail"]')){card.classList.remove('bk-member-card');var m=card.querySelector('.bk-member');if(m)m.remove();return}
    if(card.querySelector('.bk-member'))return;
    var plan='',since='';
    try{var b=billingSnapshot;if(b&&b.plan)plan=call('billingPlanLabel',b.plan)||''}catch(e){}
    try{var u=currentUser&&currentUser.supabaseUser;if(u&&u.created_at){var d=new Date(u.created_at);if(!isNaN(d))since='Lid sinds '+MONTHS[d.getMonth()]+' '+d.getFullYear()}}catch(e){}
    var line=[plan?'Boekuna '+plan:'Boekuna',since].filter(Boolean).join(' · ');
    var el=document.createElement('span');el.className='bk-member';el.innerHTML='<span class="bk-member-mark">Boekuna<i>.</i></span><span class="bk-member-line">'+esc(line)+'</span>';
    card.classList.add('bk-member-card');card.appendChild(el);
  }

  /* ---------- 38. "Alles bewaard · 19:42" under Instellingen ---------- */
  var savedAt=null;
  wrap('setCloudSyncStatus',function(orig){return function(status){var r=orig.apply(this,arguments);if((status||'saved')==='saved')savedAt=new Date();paintSaved();return r}});
  function savedText(){
    var s='saved';try{s=cloudSyncStatus}catch(e){}
    if(s==='saving')return 'Bewaren…';
    if(['offline','conflict','error'].indexOf(s)>=0)return 'Nog niet alles bewaard. Je wijzigingen staan veilig op dit apparaat.';
    var t=savedAt||null;
    return t?'Alles bewaard · '+String(t.getHours()).padStart(2,'0')+':'+String(t.getMinutes()).padStart(2,'0'):'Alles bewaard';
  }
  function paintSaved(){
    if(pg()!=='settings')return;
    var content=document.getElementById('content');if(!content)return;
    var host=content.querySelector('#settingsCenter')||content.firstElementChild;if(!host)return;
    var line=host.querySelector('.bk-saved');
    if(!line){line=document.createElement('p');line.className='bk-saved';line.setAttribute('aria-live','polite');host.appendChild(line)}
    var text=savedText();if(line.textContent!==text)line.textContent=text;
  }

  /* ---------- 39. Hide amounts with one tap ---------- */
  var EYE='<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var EYE_OFF='<svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 5.6A9.7 9.7 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-3 3.8M6.4 6.9C3.9 8.6 2.5 12 2.5 12S6 18.5 12 18.5c1.6 0 3-.4 4.2-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>';
  function hidden(){return store('hide-amounts')==='1'}
  function applyHidden(){root.classList.toggle('bk-hide-amounts',hidden());var b=document.getElementById('bkHideAmounts');if(b){b.innerHTML=hidden()?EYE_OFF:EYE;b.setAttribute('aria-pressed',hidden()?'true':'false');b.setAttribute('aria-label',hidden()?'Bedragen tonen':'Bedragen verbergen')}}
  function eyeButton(){
    if(document.getElementById('bkHideAmounts'))return;
    var search=document.getElementById('globalSearchButton');if(!search)return;
    var b=document.createElement('button');b.type='button';b.id='bkHideAmounts';b.className='icon-btn bk-eye-btn';
    b.addEventListener('click',function(){store('hide-amounts',hidden()?null:'1');applyHidden();markMoney()});
    search.parentNode.insertBefore(b,search);applyHidden();
  }
  // Every piece of text with a euro sign in it, on the screen behind the sheets. Forms in sheets stay readable.
  function markMoney(){
    var content=document.getElementById('content');if(!content)return;
    var walker=document.createTreeWalker(content,NodeFilter.SHOW_TEXT,{acceptNode:function(n){return n.nodeValue.indexOf('€')>=0?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_SKIP}}),n;
    while((n=walker.nextNode())){var p=n.parentElement;if(p&&!p.closest('input,textarea,select,label'))p.classList.add('bk-money')}
  }

  /* ---------- 31. Jouw jaar in Boekuna (December and January) ---------- */
  function wrappedYear(d){var m=d.getMonth();return m===11?d.getFullYear():m===0?d.getFullYear()-1:0}
  function yearStats(year){
    var s=st()||{},a=year+'-01-01',b=year+'-12-31',inY=function(x){x=String(x||'');return x>=a&&x<=b};
    var invs=(s.invoices||[]).filter(function(i){return call('invoiceCounts',i)&&i.kind!=='credit'&&inY(i.issueDate)});
    var revenue=0,byMonth=new Array(12).fill(0);
    (s.invoices||[]).forEach(function(i){if(!call('invoiceCounts',i)||!inY(i.issueDate))return;var n=Number(call('invoiceNet',i)||0);revenue+=n;byMonth[Number(String(i.issueDate).slice(5,7))-1]+=n});
    var best=-1,bestVal=0;byMonth.forEach(function(v,i){if(v>bestVal){bestVal=v;best=i}});
    var bonnen=(s.documents||[]).filter(function(d){return inY(d.date||d.uploadedAt)}).length;
    var costs=(s.expenses||[]).filter(function(e){return inY(e.date)}).length;
    var customers={};invs.forEach(function(i){if(i.customerId)customers[i.customerId]=1});
    return {year:year,revenue:Math.round(revenue*100)/100,invoices:invs.length,best:best,bestVal:bestVal,bonnen:bonnen,costs:costs,customers:Object.keys(customers).length};
  }
  function wrappedCardHtml(){
    var y=wrappedYear(now());if(!y||store('wrapped-'+y)==='weg')return '';
    var s=yearStats(y);if(s.invoices<1&&s.costs<3)return '';
    return '<div class="bk-wrapped" role="button" tabindex="0" onclick="premiumOpenYear()" onkeydown="if(event.key===\'Enter\')premiumOpenYear()"><span class="bk-wrapped-copy"><strong>Jouw '+y+' in Boekuna</strong><span>'+plural(s.invoices,'factuur','facturen')+' · '+plural(s.bonnen||s.costs,'bon','bonnen')+'</span></span><span class="bk-wrapped-go">Bekijken</span><button type="button" class="bk-wrapped-close" aria-label="Niet meer tonen" onclick="event.stopPropagation();premiumHideYear('+y+')">×</button></div>';
  }
  window.premiumHideYear=function(y){store('wrapped-'+y,'weg');call('render')};
  window.premiumOpenYear=function(){
    var y=wrappedYear(now())||now().getFullYear(),s=yearStats(y),minutes=(s.bonnen||s.costs)*3;
    var slides=[
      ['Jouw '+y,'Dit was je jaar in Boekuna.',''],
      ['Omzet',euro(s.revenue),'excl. btw, uit '+plural(s.invoices,'factuur','facturen')],
      ['Drukste maand',s.best>=0?MONTHS[s.best].charAt(0).toUpperCase()+MONTHS[s.best].slice(1):'—',s.best>=0?euro(s.bestVal)+' gefactureerd':''],
      ['Klanten',String(s.customers),s.customers===1?'klant kreeg een factuur':'klanten kregen een factuur'],
      ['Bonnen',String(s.bonnen||s.costs),minutes>=60?'± '+Math.round(minutes/60)+' uur niet zelf getypt (3 minuten per bon)':'± '+minutes+' minuten niet zelf getypt']
    ];
    var html='<div class="bk-year" tabindex="0">'+slides.map(function(x,i){return '<section class="bk-year-slide'+(i===0?' is-cover':'')+'"><span class="bk-year-label">'+esc(x[0])+'</span><strong class="bk-year-value">'+esc(x[1])+'</strong><span class="bk-year-sub">'+esc(x[2])+'</span></section>'}).join('')+'</div><div class="bk-year-dots" aria-hidden="true">'+slides.map(function(){return '<i></i>'}).join('')+'</div>';
    call('modal','Jouw '+y,html);
    var m=document.querySelector('#modalRoot .modal');if(m)m.classList.add('bk-year-sheet');
    var box=document.querySelector('#modalRoot .bk-year'),dots=document.querySelectorAll('#modalRoot .bk-year-dots i');
    function mark(){var i=Math.round(box.scrollLeft/Math.max(1,box.clientWidth));for(var k=0;k<dots.length;k++)dots[k].classList.toggle('on',k===i)}
    if(box){box.addEventListener('scroll',mark,{passive:true});mark();
      box.addEventListener('keydown',function(e){if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();box.scrollBy({left:(e.key==='ArrowRight'?1:-1)*box.clientWidth,behavior:reduced.matches?'auto':'smooth'})}})}
  };
  wrap('dashboardCalmPhoneHtml',function(orig){return function(){
    var html=orig.apply(this,arguments),card='';
    try{card=wrappedCardHtml()}catch(e){card=''}
    if(!card)return html;
    var at=html.indexOf('<div class="gv-calm');
    var hero=html.indexOf('<section class="r1d-hero">'),heroEnd=hero<0?-1:html.indexOf('</section>',hero)+10;
    // Right under the calm line when there is one, else right under the band.
    var calmEnd=at<0?-1:closingOf(html,at);
    var pos=calmEnd>0?calmEnd:heroEnd;
    return pos>0?html.slice(0,pos)+card+html.slice(pos):html;
  }});
  function closingOf(html,start){
    var depth=0,re=/<\/?div\b[^>]*>/g;re.lastIndex=start;var m;
    while((m=re.exec(html))){if(m[0][1]==='/'){depth--;if(depth===0)return re.lastIndex}else depth++}
    return -1;
  }

  /* ---------- 33. A welcome from Kwin, in the start list ---------- */
  wrap('dashboardStartHtml',function(orig){return function(){
    var html=orig.apply(this,arguments);
    if(store('welkom')==='weg')return html;
    var note='<div class="bk-welcome"><span class="bk-welcome-avatar" aria-hidden="true">K</span><span class="bk-welcome-copy"><strong>Welkom bij Boekuna</strong><span>Ik ben Kwin en ik maak Boekuna. Loop je ergens tegenaan? Stuur me een bericht via Hulp. Je krijgt antwoord van een mens, meestal binnen 1 werkdag.</span><span class="bk-welcome-actions"><button type="button" class="link-btn" onclick="premiumWelcomeHelp()">Bericht sturen</button><button type="button" class="link-btn bk-welcome-hide" onclick="premiumWelcomeHide()">Verbergen</button></span></span></div>';
    var at=html.indexOf('<ol');
    return at>=0?html.slice(0,at)+note+html.slice(at):note+html;
  }});
  window.premiumWelcomeHide=function(){store('welkom','weg');call('render')};
  window.premiumWelcomeHelp=function(){if(app('openFeedback'))return call('openFeedback');if(window.BoekunaFeedback&&typeof window.BoekunaFeedback.open==='function')return window.BoekunaFeedback.open();call('navigate','settings');setTimeout(function(){var h=document.querySelector('[data-settings-open="help"],[data-settings-open="hulp"]');if(h)h.click()},60)};

  /* ---------- 44. A calm end when the btw return is done ---------- */
  wrap('setVatQuarterFiled',function(orig){return function(year,q,on){
    var r=orig.apply(this,arguments);
    if(on){try{vatDone(Number(year),Number(q))}catch(e){}}
    return r;
  }});
  function vatDone(year,q){
    var amount=Number(call('vatQuarterBalance',year,q)||0),nq=q===4?1:q+1,ny=q===4?year+1:year;
    var due=call('vatQuarterReturnDue',ny+'-'+String(nq*3).padStart(2,'0')+'-01')||'';
    var dueText=due?new Date(due+'T12:00:00').toLocaleDateString('nl-NL',{day:'numeric',month:'long'}):'';
    var what=amount>0?'Te betalen':amount<0?'Terug te krijgen':'Saldo';
    var html='<div class="bk-done"><span class="bk-done-dot" aria-hidden="true"></span><strong class="bk-done-title">Q'+q+' is klaar</strong><span class="bk-done-amount">'+esc(what)+' '+esc(euro(Math.abs(amount)))+'</span>'+(dueText?'<span class="bk-done-next">Volgende aangifte: Q'+nq+', uiterlijk '+esc(dueText)+'.</span>':'')+'<button type="button" class="btn primary bk-done-ok" onclick="closeModal()">Mooi</button></div>';
    setTimeout(function(){call('modal','Btw-aangifte',html);var m=document.querySelector('#modalRoot .modal');if(m)m.classList.add('bk-done-sheet')},120);
  }

  /* ---------- 47. ⌘K / Ctrl+K: search and do ---------- */
  var ACTIONS=[
    ['Nieuwe factuur','factuur maken offerte','newInvoice()'],
    ['Bon scannen','bon scan foto camera','openUploadSourcePicker(\'auto\')'],
    ['Kosten boeken','kosten uitgave','newExpense()'],
    ['Rit toevoegen','rit km kilometers','newTrip()'],
    ['Uren schrijven','uren tijd','newHour()'],
    ['Nieuwe relatie','klant leverancier relatie contact','newContact()'],
    ['Bankbestand inlezen','bank import csv','quickImportBank()'],
    ['Naar Overzicht','overzicht dashboard home','navigate(\'dashboard\')'],
    ['Naar Inkomsten','inkomsten facturen','navigate(\'invoices\')'],
    ['Naar Kosten','kosten','navigate(\'expenses\')'],
    ['Naar Bonnen','bonnen documenten','navigate(\'documents\')'],
    ['Naar Btw','btw aangifte','navigate(\'vat\')'],
    ['Naar Rapportages','rapportages winst cijfers','navigate(\'reports\')'],
    ['Naar Relaties','relaties klanten','navigate(\'contacts\')'],
    ['Naar Instellingen','instellingen account','navigate(\'settings\')']
  ];
  function actionMatches(term){
    term=String(term||'').trim().toLowerCase();
    return ACTIONS.filter(function(a){
      var fn=String(a[2]).split('(')[0];if(!app(fn))return false;
      return !term||(a[0]+' '+a[1]).toLowerCase().indexOf(term)>=0;
    });
  }
  var paletteOn=false;
  wrap('renderGlobalSearchResults',function(orig){return function(){
    var r=orig.apply(this,arguments);
    if(!paletteOn)return r;
    var box=document.getElementById('globalSearchResults'),input=document.getElementById('headerSearchInput');if(!box)return r;
    var list=actionMatches(input&&input.value).slice(0,input&&input.value.trim()?4:6);if(!list.length)return r;
    var hint=box.querySelector(':scope > .global-search-hint');if(hint&&input&&input.value.trim())hint.remove();
    var sec=document.createElement('section');sec.className='global-search-group bk-actions';
    sec.innerHTML='<h3>Doen</h3>'+list.map(function(a){return '<button type="button" class="global-search-item" onclick="closeHeaderSearch();closeModal();'+a[2]+'"><span><strong>'+esc(a[0])+'</strong></span></button>'}).join('');
    box.insertBefore(sec,box.firstChild);
    return r;
  }});
  wrap('closeHeaderSearch',function(orig){return function(){paletteOn=false;return orig.apply(this,arguments)}});
  document.addEventListener('keydown',function(e){
    if(phone.matches)return;
    var main=document.getElementById('mainApp');if(!main||main.offsetParent===null)return;
    if((e.metaKey||e.ctrlKey)&&!e.altKey&&!e.shiftKey&&String(e.key).toLowerCase()==='k'){
      e.preventDefault();
      if(document.querySelector('#modalRoot .modal'))call('closeModal');
      paletteOn=true;call('openHeaderSearch','global');
      setTimeout(function(){var i=document.getElementById('headerSearchInput');if(i){i.focus();call('renderGlobalSearchResults')}},0);
      return;
    }
    // Arrow keys move through the results; Enter on the search field opens the first one.
    var panel=document.getElementById('headerSearchPanel');if(!panel||panel.hidden)return;
    if(e.key!=='ArrowDown'&&e.key!=='ArrowUp'&&!(e.key==='Enter'&&document.activeElement&&document.activeElement.id==='headerSearchInput'&&paletteOn))return;
    var items=[].slice.call(panel.querySelectorAll('.global-search-item'));if(!items.length)return;
    var at=items.indexOf(document.activeElement);
    if(e.key==='Enter'){e.preventDefault();items[0].click();return}
    e.preventDefault();
    var next=e.key==='ArrowDown'?(at<0?0:Math.min(items.length-1,at+1)):(at<=0?-1:at-1);
    if(next<0){var inp=document.getElementById('headerSearchInput');if(inp)inp.focus()}else items[next].focus();
  });

  /* ---------- 27. The start screen's band slides into the app's band ---------- */
  function bandHeight(){
    var hero=document.querySelector('#content .r1d-hero');if(!hero)return 0;
    var band=hero.closest('.r1d-band')||hero.parentElement,bottom=0;
    for(var el=hero;el&&el!==document.body;el=el.parentElement){var bg=getComputedStyle(el).backgroundColor;if(/rgb\((10|0), (10|0), (10|0)\)/.test(bg)){bottom=el.getBoundingClientRect().bottom;break}}
    return Math.round(bottom||document.querySelector('#content .r1d-actions,#content .r1d-hero').getBoundingClientRect().bottom+24);
  }
  (function introBand(){
    var intro=document.getElementById('appBootstrap');if(!intro||intro.hidden||reduced.matches)return;
    new MutationObserver(function(list,obs){
      if(!intro.classList.contains('is-leaving'))return;obs.disconnect();
      if(!phone.matches)return;
      var h=0;try{h=bandHeight()}catch(e){h=0}
      if(h>80){intro.style.setProperty('--bk-band-h',h+'px');intro.classList.add('bk-band-wipe')}
    }).observe(intro,{attributes:true,attributeFilter:['class']});
  })();

  /* ---------- 2. The latest numbers when you come back, quietly ---------- */
  var hiddenSince=0,refreshing=false;
  document.addEventListener('visibilitychange',function(){
    if(document.hidden){hiddenSince=Date.now();return}
    if(hiddenSince&&Date.now()-hiddenSince>45000)quietRefresh();
    hiddenSince=0;
  });
  async function quietRefresh(){
    if(refreshing||testMode())return;
    try{
      if(!currentUser||cloudSyncStatus!=='saved'||document.querySelector('#modalRoot .modal'))return;
      var meta=call('readSyncMeta',currentUser.id)||{};if(Number(meta.rev||0)>Number(meta.synced||0))return;
      refreshing=true;
      var sb=await getSupabase(),res=await sb.from('ledger_state').select('version').eq('user_id',currentUser.id).maybeSingle();
      if(res.error||!res.data||Number(res.data.version||0)<=Number(cloudVersion||0))return;
      // Something changed on another device. Load it only when nothing is being edited here in the meantime.
      var full=await sb.from('ledger_state').select('state,version').eq('user_id',currentUser.id).maybeSingle();
      if(full.error||!full.data||cloudSyncStatus!=='saved'||document.querySelector('#modalRoot .modal'))return;
      var meta2=call('readSyncMeta',currentUser.id)||{};if(Number(meta2.rev||0)>Number(meta2.synced||0))return;
      var keepCompany=state.company;
      state=call('normalizeState',full.data.state||{});if(keepCompany&&!Object.keys(state.company||{}).length)state.company=keepCompany;
      cloudVersion=Number(full.data.version||1);
      try{localStorage.setItem(call('userDataKey'),JSON.stringify(state))}catch(e){}
      call('writeSyncMeta',currentUser.id,{base:cloudVersion,rev:0,synced:0});
      call('render');
    }catch(e){}finally{refreshing=false}
  }

  /* ---------- 15. Real quotes and ellipsis in what people read ---------- */
  function nice(t){return t.replace(/\.\.\./g,'\u2026').replace(/(^|[\s(])"([^"\n]{1,60})"(?=$|[\s.,!?:;)])/g,'$1\u201C$2\u201D')}
  function typeset(scope){
    if(!scope)return;
    var w=document.createTreeWalker(scope,NodeFilter.SHOW_TEXT,{acceptNode:function(n){
      var v=n.nodeValue;if(!v||(v.indexOf('"')<0&&v.indexOf('...')<0))return NodeFilter.FILTER_REJECT;
      var p=n.parentNode;return p&&p.closest&&p.closest('script,style,textarea,input,code,pre,[contenteditable]')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT}}),list=[],n;
    while((n=w.nextNode()))list.push(n);
    list.forEach(function(x){var v=nice(x.nodeValue);if(v!==x.nodeValue)x.nodeValue=v});
  }
  wrap('toast',function(orig){return function(msg){return orig.apply(this,[typeof msg==='string'?nice(msg):msg].concat([].slice.call(arguments,1)))}});

  /* ---------- After each screen ---------- */
  var queued=false;
  function after(){
    queued=false;
    try{addFilledSymbols();syncTabs()}catch(e){}
    try{eyeButton();markMoney()}catch(e){}
    try{settleCopies();checkCounts()}catch(e){}
    try{drawReportLine()}catch(e){}
    try{trimOverview();drawEmpty();shortenNames()}catch(e){}
    try{memberCard();paintSaved()}catch(e){}
    try{fadeImages(document)}catch(e){}
    try{typeset(document.getElementById('content'));typeset(document.getElementById('modalRoot'))}catch(e){}
  }
  function soon(){if(queued)return;queued=true;requestAnimationFrame(after)}
  new MutationObserver(function(list){
    for(var i=0;i<list.length;i++){var t=list[i].target;if(t&&t.closest&&t.closest('.bk-odo'))continue;soon();return}
  }).observe(document.body,{childList:true,subtree:true});
  // Opening a settings section only flips data-view; draw the member card again then.
  new MutationObserver(function(){try{memberCard()}catch(e){}}).observe(document.body,{subtree:true,attributes:true,attributeFilter:['data-view']});
  window.addEventListener('storage',function(e){if(e.key==='boekuna-hide-amounts')applyHidden()});
  soon();
  // The overview is drawn before this file loads: draw it once more so the year card and welcome are there from the start.
  try{if(pg()==='dashboard'&&app('render')&&st()&&document.getElementById('content'))call('render')}catch(e){}
})();
