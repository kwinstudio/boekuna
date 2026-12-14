/* BOEKUNA motion — calm, logical movement: pages, totals, lists, details, scans, success checks
   and a livelier overview (trend, mini-chart, ring, profit split). Styling lives in motion.css. */
(function(){
  'use strict';
  var root=document.documentElement;
  // Automated browsers (tests, screenshots) get the still app so values and pixels stay exact.
  var forced=/[?&]motion=1\b/.test(location.search);
  var testRun=false;
  try{testRun=typeof TEST_MODE_NO_AUTH!=='undefined'&&TEST_MODE_NO_AUTH===true}catch(e){}
  if((navigator.webdriver||testRun)&&!forced)return;
  root.classList.add('boekuna-motion');

  var reduced=window.matchMedia?window.matchMedia('(prefers-reduced-motion: reduce)'):{matches:false};
  var phone=window.matchMedia?window.matchMedia('(max-width: 820px)'):{matches:false};
  var COUNT_SELECTOR='.metric-value,.dashboard-summary-value';
  var NUMBER=/^([^\d-]*?)(-?)(\d{1,3}(?:\.\d{3})*|\d+)(?:,(\d+))?([^\d]*)$/;
  var SUCCESS=/(opgeslagen|verstuurd|verzonden|toegevoegd|betaald|geboekt|bewaard|gekoppeld|verwijderd|bijgewerkt|aangepast|gelukt|geïmporteerd|gecontroleerd|gekopieerd|klaar)/i;
  var FAILURE=/(niet|mislukt|fout|kon |kan |probeer|controleer|vul )/i;
  var ROW_SELECTOR='tbody tr,.mobile-card-row';
  var lastPage=null;
  var lastBadges={};
  var rowsByPage={};
  var valuesByPage={};
  var enterTimer=0;
  var lastTap=null;
  var seenDocs=null,lastFly=0;

  function currentPage(){try{return typeof page==='string'?page:null}catch(e){return null}}
  // App helpers are global functions; state and the job list are global let-bindings, read by name.
  function g(name){
    try{
      if(name==='state')return typeof state!=='undefined'?state:undefined;
      if(name==='documentProcessingJobs')return typeof documentProcessingJobs!=='undefined'?documentProcessingJobs:undefined;
    }catch(e){return undefined}
    return typeof window[name]==='function'?window[name]:undefined;
  }

  function parseAmount(text){
    var m=NUMBER.exec(String(text||'').replace(/ /g,' ').trim());
    if(!m)return null;
    var decimals=m[4]?m[4].length:0;
    var value=Number(m[3].replace(/\./g,'')+(decimals?'.'+m[4]:''));
    if(!isFinite(value))return null;
    return {m:m,decimals:decimals,value:m[2]?-value:value};
  }
  function formatLike(parsed,value){
    var format=new Intl.NumberFormat('nl-NL',{minimumFractionDigits:parsed.decimals,maximumFractionDigits:parsed.decimals});
    return (parsed.m[1]+(value<0?'-':'')+format.format(Math.abs(value))+parsed.m[5]).replace(/ /g,' ');
  }
  var euro=new Intl.NumberFormat('nl-NL',{style:'currency',currency:'EUR'});

  // Totals count from where they were (zero the first time) to their real value, ending on the exact original text.
  function countTo(el,from){
    var parsed=parseAmount(el.textContent);
    if(!parsed||reduced.matches||root.classList.contains('bk-premium'))return;
    var target=parsed.value,start=performance.now(),duration=420,original=el.textContent;
    if(from===target||(from===0&&target===0))return;
    var look=window.boekunaLook;
    el.dataset.counting='1';
    function frame(now){
      if(!el.isConnected)return;
      var p=Math.min(1,(now-start)/duration),eased=1-Math.pow(1-p,3);
      if(p>=1){delete el.dataset.counting;el.textContent=original;if(look)look.cents(el);return}
      var text=formatLike(parsed,from+(target-from)*eased);
      if(look)look.setAmount(el,text);else if(el.childNodes.length===1&&el.firstChild.nodeType===3)el.firstChild.data=text;else el.textContent=text;
      requestAnimationFrame(frame);
    }
    requestAnimationFrame(frame);
  }
  function valueKey(el){
    var card=el.closest('.card,.metric')||el.parentElement;
    var label=card&&card.querySelector('.dashboard-kpi-label,.metric-label,.dashboard-summary-title,.metric-head span,small');
    return (label?label.textContent.trim():'')+'|'+Array.prototype.indexOf.call(el.ownerDocument.querySelectorAll(COUNT_SELECTOR),el);
  }
  function animateValues(content,pageName,sameRender){
    var before=valuesByPage[pageName]||{},after={};
    content.querySelectorAll(COUNT_SELECTOR).forEach(function(el){
      var parsed=parseAmount(el.textContent);if(!parsed)return;
      var key=valueKey(el);after[key]=parsed.value;
      var had=Object.prototype.hasOwnProperty.call(before,key);
      if(!had){if(!sameRender)countTo(el,0);return}
      if(before[key]===parsed.value)return;
      countTo(el,before[key]);
      // A change you caused shows how much it moved.
      if(/€/.test(el.textContent)){
        var diff=Math.round((parsed.value-before[key])*100)/100,host=el.closest('.card')||el.parentElement;
        var chip=document.createElement('span');
        chip.className='motion-delta '+(diff>=0?'is-up':'is-down');chip.setAttribute('aria-hidden','true');
        chip.textContent=(diff>=0?'+ ':'− ')+euro.format(Math.abs(diff)).replace(/^-/,'');
        host.classList.add('motion-delta-host');host.appendChild(chip);
        setTimeout(function(){chip.remove()},1400);
      }
    });
    valuesByPage[pageName]=after;
  }

  // Rows: a key per row so we can see what was added or removed between renders.
  function rowKey(row){
    if(row.classList.contains('mobile-card-row')){
      var t=row.querySelector('.mobile-card-title'),m=row.querySelector('.mobile-card-metadata');
      return 'm:'+(t?t.textContent.trim():'')+'|'+(m?m.textContent.trim():'');
    }
    var cells=row.querySelectorAll('td');
    return 't:'+(cells[0]?cells[0].textContent.trim():'')+'|'+(cells[1]?cells[1].textContent.trim():'');
  }
  function snapshotRows(content){
    var list=[];
    content.querySelectorAll(ROW_SELECTOR).forEach(function(row){if(row.closest('.motion-ghost'))return;list.push({key:rowKey(row),row:row})});
    return list;
  }
  function countKeys(list){var c={};list.forEach(function(r){c[r.key]=(c[r.key]||0)+1});return c}
  function diffRows(before,after){
    var b=countKeys(before),a=countKeys(after),added=[],removed=[],seen={},seenB={},kindIndex={};
    after.forEach(function(r){seen[r.key]=(seen[r.key]||0)+1;if(seen[r.key]>(b[r.key]||0))added.push(r)});
    before.forEach(function(r){
      var kind=r.key.charAt(0);kindIndex[kind]=(kindIndex[kind]||0);
      seenB[r.key]=(seenB[r.key]||0)+1;
      if(seenB[r.key]>(a[r.key]||0))removed.push({key:r.key,row:r.row,index:kindIndex[kind],kind:kind});
      kindIndex[kind]++;
    });
    return {added:added,removed:removed};
  }
  // A. A new item slides into its place and lights up briefly.
  function markNew(rows){rows.forEach(function(r){r.row.classList.add('motion-new')})}
  // B. A removed item slides out and the rows below close the gap.
  function ghostRemoved(content,after,removed){
    removed.forEach(function(r){
      var sameKind=after.filter(function(x){return x.key.charAt(0)===r.kind}).map(function(x){return x.row});
      var anchor=sameKind[r.index]||null;
      var parent=anchor?anchor.parentElement:(sameKind.length?sameKind[sameKind.length-1].parentElement:null);
      if(!parent||!parent.getClientRects().length)return;
      // The old row element is kept (not its HTML text, which was slow to make for every row on every render).
      var ghost=r.row&&r.row.cloneNode(true);if(!ghost)return;
      ghost.classList.add('motion-ghost');ghost.setAttribute('aria-hidden','true');ghost.setAttribute('inert','');
      // It leaves as it looked in the list, not half swiped.
      ghost.classList.remove('motion-new','bk-swiping','bk-swipe-left','bk-swipe-right','bk-swipe-armed','is-pressed','is-released');
      ghost.querySelectorAll('.bk-swipe-back').forEach(function(el){el.remove()});
      [ghost].concat(Array.prototype.slice.call(ghost.querySelectorAll('[style]'))).forEach(function(el){el.style.removeProperty('transform');el.style.removeProperty('transition')});
      parent.insertBefore(ghost,anchor&&anchor.parentElement===parent?anchor:null);
      var done=false;
      function finish(){
        if(done)return;done=true;
        var below=[],n=ghost.nextElementSibling;
        while(n&&below.length<12){below.push({el:n,top:n.getBoundingClientRect().top});n=n.nextElementSibling}
        ghost.remove();
        below.forEach(function(b){
          var dy=b.top-b.el.getBoundingClientRect().top;if(!dy)return;
          b.el.animate([{transform:'translateY('+dy+'px)'},{transform:'none'}],{duration:240,easing:'cubic-bezier(.2,.8,.2,1)'});
        });
      }
      ghost.addEventListener('animationend',finish,{once:true});
      setTimeout(finish,500);
    });
  }

  function badgeRows(content){
    var map={};
    content.querySelectorAll(ROW_SELECTOR).forEach(function(row){
      var badge=row.querySelector('.badge');
      var keyEl=row.querySelector('.link-btn,.mobile-card-metadata');
      if(!badge||!keyEl)return;
      var key=(row.classList.contains('mobile-card-row')?'m:':'t:')+keyEl.textContent.split('·')[0].trim();
      map[key]={text:badge.textContent.trim(),badge:badge};
    });
    return map;
  }

  // C. On a phone, a new screen comes from the side of the tab you tapped.
  function navOrder(){
    var items=document.querySelectorAll(phone.matches?'#mobileBottomNav [data-mobile-page]':'.nav-item[data-page]');
    return Array.prototype.map.call(items,function(el){return el.getAttribute('data-mobile-page')||el.getAttribute('data-page')});
  }
  function direction(from,to){
    if(!phone.matches||!from||!to)return '';
    var order=navOrder(),a=order.indexOf(from),b=order.indexOf(to);
    if(a<0||b<0||a===b)return '';
    return b>a?'motion-dir-right':'motion-dir-left';
  }

  // 1-4. A livelier overview, kept calm: one trend line on profit and a quiet mini-chart.
  function sumPeriod(from,to){
    var inRange=g('inRange'),invoiceNet=g('invoiceNet'),expenseCost=g('expenseAccountingCost'),status=g('invoiceEffectiveStatus'),st=g('state');
    if(!st||!inRange||!invoiceNet||!expenseCost||!status)return null;
    var sales=0,costs=0;
    (st.invoices||[]).forEach(function(i){if(i.status!=='draft'&&status(i)!=='cancelled'&&inRange(i.issueDate,from,to))sales+=invoiceNet(i)});
    var between=g('expenseCostsBetween');if(between)costs=between(from,to);else (st.expenses||[]).forEach(function(e){if(inRange(e.date,from,to))costs+=expenseCost(e)});
    sales=Math.round(sales*100)/100;costs=Math.round(costs*100)/100;
    return {sales:sales,costs:costs,profit:Math.round((sales-costs)*100)/100};
  }
  function iso(d){return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')}
  function shift(isoDate,preset){
    var d=new Date(isoDate+'T12:00:00'),day=d.getDate();
    if(preset==='week'){d.setDate(day-7);return iso(d)}
    var months=preset==='quarter'?3:preset==='year'?12:1;
    d.setDate(1);d.setMonth(d.getMonth()-months);
    var last=new Date(d.getFullYear(),d.getMonth()+1,0).getDate();d.setDate(Math.min(day,last));
    return iso(d);
  }
  var PREVIOUS={week:'vorige week',month:'vorige maand',quarter:'vorig kwartaal',year:'vorig jaar'};
  function sparkSvg(values,color){
    var w=120,h=28,pad=3,min=Math.min.apply(null,values.concat([0])),max=Math.max.apply(null,values.concat([0]));
    if(max===min)max=min+1;
    var pts=values.map(function(v,i){return [pad+i*(w-pad*2)/(values.length-1),pad+(h-pad*2)*(1-(v-min)/(max-min))]});
    var line=pts.map(function(p,i){return (i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)}).join(' ');
    var area=line+' L'+pts[pts.length-1][0].toFixed(1)+' '+h+' L'+pts[0][0].toFixed(1)+' '+h+' Z';
    var end=pts[pts.length-1];
    // The end dot is HTML so it stays round while the line stretches to the card width.
    return '<div class="motion-spark-wrap" style="--spark:'+color+'"><svg class="motion-spark" viewBox="0 0 '+w+' '+h+'" preserveAspectRatio="none" aria-hidden="true"><path class="motion-spark-area" d="'+area+'"/><path class="motion-spark-line" pathLength="100" d="'+line+'"/></svg><span class="motion-spark-dot" aria-hidden="true" style="left:'+(end[0]/w*100).toFixed(2)+'%;top:'+(end[1]/h*100).toFixed(2)+'%"></span></div>';
  }
  function decorateDashboard(content,entered){
    var cards=content.querySelectorAll('.dashboard-kpi');
    if(!cards.length)return;
    var preset=String(sessionStorage.getItem('dashboardPeriod')||'month');
    var rangeFn=g('dashboardPeriodRange'),range=null;
    try{range=rangeFn?rangeFn(preset):null}catch(e){}
    var now=new Date(),months=[];
    for(var i=5;i>=0;i--){var s=new Date(now.getFullYear(),now.getMonth()-i,1),e=i?new Date(now.getFullYear(),now.getMonth()-i+1,0):now;months.push(sumPeriod(iso(s),iso(e)))}
    if(months.some(function(x){return !x}))return;
    var current=range&&range.from&&range.to?sumPeriod(range.from,range.to):null;
    var previous=current&&PREVIOUS[range.preset]?sumPeriod(shift(range.from,range.preset),shift(range.to,range.preset)):null;
    var hasHistory=months.some(function(x){return x.sales||x.costs});
    cards.forEach(function(card){
      if(card.querySelector('.motion-kpi-extra'))return;
      var label=(card.querySelector('.dashboard-kpi-label')||{}).textContent||'';
      var kind=/winst/i.test(label)?'profit':/omzet/i.test(label)?'sales':/kosten/i.test(label)?'costs':'';
      if(!kind)return;
      var html='';
      if(kind!=='profit'&&kind!=='sales'&&kind!=='costs')return;
      var color=kind==='sales'?'var(--t-omzet,#0A66D8)':kind==='costs'?'var(--t-kosten,#8A8D94)':'var(--t-winst,#1F7A4A)'; // titanium.css chart colours (kleurvast.css)
      if(kind==='profit'&&previous)html+=trendHtml(kind,current[kind],previous[kind],PREVIOUS[range.preset]);
      if(hasHistory)html+=sparkSvg(months.map(function(m){return m[kind]}),color);
      if(!html)return;
      var extra=document.createElement('div');extra.className='motion-kpi-extra'+(entered?' is-entering':'');extra.innerHTML=html;
      card.appendChild(extra);
    });
  }
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]})}
  function trendHtml(kind,now,before,label){
    var diff=Math.round((now-before)*100)/100;
    if(!now&&!before)return '';
    var good=kind==='costs'?diff<=0:diff>=0;
    var text=(before>0&&now>=0)?Math.round(Math.abs(diff)/before*100)+'%':euro.format(Math.abs(diff));
    if(diff===0)return '<span class="motion-trend is-flat">Gelijk aan '+esc(label)+'</span>';
    return '<span class="motion-trend '+(good?'is-good':'is-bad')+'"><span class="motion-arrow" aria-hidden="true">'+(diff>0?'▲':'▼')+'</span><span class="motion-sr">'+(diff>0?'hoger, ':'lager, ')+'</span>'+text+' t.o.v. '+esc(label)+'</span>';
  }

  function onRender(content){
    // vegen.js finishing the tab beside you in #content for a moment (never painted): not a new screen.
    try{if(window.__boekunaPeekRender)return}catch(e){}
    var now=currentPage();
    var entered=now!==lastPage;
    var from=lastPage;
    lastPage=now;
    var badges=badgeRows(content);
    var rows=snapshotRows(content);
    var before=rowsByPage[now];
    // A swipe between tabs (vegen.js) already moved the screens with the finger; a second slide-in on top would stutter.
    var swiped=false;try{swiped=Date.now()-(window.__boekunaSwipeNav||0)<500}catch(e){}
    if(entered&&swiped){
      clearTimeout(enterTimer);
      content.classList.remove('motion-enter','motion-dir-right','motion-dir-left');
    }else if(entered){
      content.classList.remove('motion-enter','motion-dir-right','motion-dir-left');
      void content.offsetWidth;
      var dir=direction(from,now);
      content.classList.add('motion-enter');if(dir)content.classList.add(dir);
      clearTimeout(enterTimer);
      enterTimer=setTimeout(function(){content.classList.remove('motion-enter','motion-dir-right','motion-dir-left')},1000);
    }else{
      // Re-rendering the same page (after saving, filtering) keeps the page still; only what changed moves.
      clearTimeout(enterTimer);
      content.classList.remove('motion-enter','motion-dir-right','motion-dir-left');
      Object.keys(badges).forEach(function(key){
        var old=lastBadges[key];
        if(old&&old.text!=='Betaald'&&badges[key].text==='Betaald')badges[key].badge.classList.add('motion-paid');
      });
    }
    if(before&&!reduced.matches){
      var d=diffRows(before,rows),grew=rows.length-before.length;
      if(d.added.length&&d.added.length<=3&&grew===d.added.length&&!d.removed.length)markNew(d.added);
      if(!entered&&d.removed.length&&d.removed.length<=2&&!d.added.length&&-grew===d.removed.length)ghostRemoved(content,rows,d.removed);
    }
    lastBadges=badges;
    rowsByPage[now]=rows;
    if(now==='dashboard')decorateDashboard(content,entered);
    animateValues(content,now,!entered);
    watchDocuments();
  }

  // D. A newly scanned or uploaded receipt flies to Bonnen.
  function documentIds(){
    var st=g('state'),jobs=g('documentProcessingJobs'),ids=[];
    ((st&&st.documents)||[]).forEach(function(d){if(d&&d.id)ids.push('d:'+d.id)});
    (Array.isArray(jobs)?jobs:[]).forEach(function(j){var id=j&&(j.client_ref||j.clientRef||j.id);if(id)ids.push('j:'+id)});
    return ids;
  }
  function watchDocuments(){
    var ids=documentIds();
    if(seenDocs===null){seenDocs={};ids.forEach(function(id){seenDocs[id]=1});return}
    var fresh=ids.filter(function(id){return !seenDocs[id]});
    ids.forEach(function(id){seenDocs[id]=1});
    if(fresh.length&&fresh.length<=3&&Date.now()-lastFly>4000){lastFly=Date.now();flyToDocuments()}
  }
  function flyToDocuments(){
    if(reduced.matches)return;
    var target=document.querySelector(phone.matches?'#mobileMenu':'.nav-item[data-page="documents"]');
    if(!target)return;
    var t=target.getBoundingClientRect();if(!t.width)return;
    var chip=document.createElement('div');chip.className='motion-fly';chip.setAttribute('aria-hidden','true');
    chip.innerHTML='<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/></svg>';
    document.body.appendChild(chip);
    var sx=window.innerWidth/2-22,sy=window.innerHeight/2-22,tx=t.left+t.width/2-22,ty=t.top+t.height/2-22;
    var anim=chip.animate([
      {transform:'translate('+sx+'px,'+sy+'px) scale(.6)',opacity:0},
      {transform:'translate('+sx+'px,'+(sy-12)+'px) scale(1)',opacity:1,offset:.25},
      {transform:'translate('+tx+'px,'+ty+'px) scale(.35)',opacity:.4}
    ],{duration:750,easing:'cubic-bezier(.4,0,.2,1)',fill:'forwards'});
    anim.onfinish=function(){chip.remove();target.classList.remove('motion-bump');void target.offsetWidth;target.classList.add('motion-bump');setTimeout(function(){target.classList.remove('motion-bump')},500)};
  }

  // E. A detail window grows out of the row you tapped.
  function rememberTap(event){
    var row=event.target&&event.target.closest&&event.target.closest('#content tbody tr,#content .mobile-card-row,#content .dashboard-attention-item');
    lastTap=row?{rect:row.getBoundingClientRect(),time:Date.now()}:null;
  }
  function onModal(records){
    var modal=document.querySelector('#modalRoot .modal');
    if(!modal||modal.dataset.motionSeen)return;
    modal.dataset.motionSeen='1';
    if(records&&!records.some(function(r){return r.removedNodes.length}))markSheetEntering(modal);
    // One sheet replaced by the next in the same tap (Nieuw > Factuur, a step of a form): the new one is just there, no second slide.
    if(records&&records.some(function(r){return r.removedNodes.length})){modal.classList.add('motion-sheet-swap');var bd=modal.closest('.modal-backdrop');if(bd)bd.classList.add('motion-sheet-swap');return}
    if(!lastTap||Date.now()-lastTap.time>900||reduced.matches)return;
    // On a phone a sheet slides up from below, so where the row was does not matter: no need to measure the new sheet (2026-12-12).
    // The invoice screen too (Kwin 2026-12-13: it grew out of the row, so near the top of a list it came from above).
    if(phone.matches){lastTap=null;return}
    var m=modal.getBoundingClientRect(),r=lastTap.rect;lastTap=null;
    modal.style.transformOrigin=Math.round(r.left+r.width/2-m.left)+'px '+Math.round(r.top+r.height/2-m.top)+'px';
    modal.classList.add('motion-from-row');
  }

  // While a phone sheet slides in, its body is not a scroll area yet (see motion.css): iPhone Safari would leave the part that
  // started below the screen unpainted until the first touch. Lifting it when the slide ends repaints the whole sheet.
  function markSheetEntering(modal){
    if(!phone.matches||reduced.matches||!modal)return;
    modal.classList.add('sheet-entering');
    var done=function(){modal.classList.remove('sheet-entering');modal.removeEventListener('animationend',onEnd)};
    var onEnd=function(e){if(e.target===modal)done()};
    modal.addEventListener('animationend',onEnd);
    setTimeout(done,400);
  }

  // Toasts that confirm something worked get a check mark that draws itself.
  function decorateToast(el){
    if(!el.classList||!el.classList.contains('toast')||el.querySelector('.motion-check'))return;
    var text=el.textContent||'';
    if(!SUCCESS.test(text)||FAILURE.test(text))return;
    el.classList.add('motion-success');
    el.insertAdjacentHTML('afterbegin','<svg class="motion-check" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="10"/><path d="M6 10.4l2.6 2.6L14.2 7.4"/></svg>');
  }

  function install(){
    var content=document.getElementById('content');
    if(content){
      new MutationObserver(function(){onRender(content)}).observe(content,{childList:true});
      if(content.children.length)onRender(content);
    }
    var toasts=document.getElementById('toastRoot');
    if(toasts)new MutationObserver(function(records){
      records.forEach(function(record){record.addedNodes.forEach(decorateToast)});
    }).observe(toasts,{childList:true});
    var modalRoot=document.getElementById('modalRoot');
    if(modalRoot)new MutationObserver(onModal).observe(modalRoot,{childList:true});
    document.addEventListener('pointerdown',rememberTap,true);
    installSheetMotion();
    // Uploads can finish without a page render; a light check keeps the Bonnen flight honest.
    setInterval(function(){if(document.visibilityState==='visible'&&seenDocs!==null)watchDocuments()},2000);
  }
  // M1 (roast room, Kwin 2026-10-26), phone only. A sheet that closes stays on screen as a copy that slides down, while
  // closeModal itself still empties #modalRoot at once (the app often opens the next sheet straight after). The copy goes back
  // into the empty #modalRoot one frame later (so it keeps the sheet look), and only if no new sheet took its place.
  // A swipe down on the top of a sheet closes it through its own close button.
  var sheetGhostSkip=false;
  function isSheet(dialog){return !!dialog&&!dialog.classList.contains('invoice-page')}
  function slideOutCopy(from){
    var root=document.getElementById('modalRoot'),backdrop=root&&root.querySelector('.modal-backdrop'),dialog=backdrop&&backdrop.querySelector('.modal');
    if(!phone.matches||reduced.matches||!dialog)return; // every sheet goes back down, the invoice screen too
    var ghost=backdrop.cloneNode(true),kept=ghost.querySelector('.modal'),top=dialog.scrollTop;
    ghost.classList.add('motion-sheet-ghost');ghost.removeAttribute('onclick');ghost.setAttribute('aria-hidden','true');ghost.inert=true;
    ghost.querySelectorAll('[id],[name],[onclick]').forEach(function(el){el.removeAttribute('id');el.removeAttribute('name');el.removeAttribute('onclick')});
    ghost.classList.remove('motion-sheet-swap');if(kept){kept.classList.remove('motion-from-row','motion-sheet-swap','is-dragging','is-settling');kept.style.setProperty('--sheet-from',(from||0)+'px')}
    var done=function(){ghost.remove()};
    requestAnimationFrame(function(){
      if(root.children.length)return; // Another sheet took its place: that one is just there.
      root.appendChild(ghost);if(kept)kept.scrollTop=top;
      ghost.addEventListener('animationend',function(e){if(e.target===kept)done()});
      setTimeout(done,320);
    });
  }
  function installSheetMotion(){
    var original=window.closeModal;
    if(typeof original!=='function'||original.boekunaSheet)return;
    var wrapped=function(){var from=sheetGhostSkip;sheetGhostSkip=false;if(from!==true)slideOutCopy(typeof from==='number'?from:0);return original.apply(this,arguments)};
    wrapped.boekunaSheet=true;window.closeModal=wrapped;
    var drag=null;
    document.addEventListener('pointerdown',function(e){
      if(!phone.matches||reduced.matches||(e.pointerType==='mouse'&&e.button!==0))return;
      var head=e.target.closest&&e.target.closest('#modalRoot .modal .modal-head'),dialog=head&&head.closest('.modal');
      if(!isSheet(dialog)||e.target.closest('button,a,input,select,textarea'))return;
      drag={dialog:dialog,y:e.clientY,t:performance.now(),dy:0,id:e.pointerId,v:0};
    },true);
    document.addEventListener('pointermove',function(e){
      if(!drag||e.pointerId!==drag.id)return;
      var dy=Math.max(0,e.clientY-drag.y),now=performance.now();
      if(!drag.dialog.classList.contains('is-dragging')&&dy<6)return;
      drag.v=(dy-drag.dy)/Math.max(1,now-drag.t);drag.dy=dy;drag.t=now;
      drag.dialog.classList.add('is-dragging');drag.dialog.style.transform='translateY('+dy+'px)';
      var backdrop=drag.dialog.closest('.modal-backdrop');if(backdrop)backdrop.style.setProperty('--sheet-dim',String(Math.max(.2,1-dy/(drag.dialog.offsetHeight||600))));
    },true);
    var end=function(e){
      if(!drag||e.pointerId!==drag.id)return;
      var d=drag;drag=null;
      finish(d);
    };
    function finish(d){
      if(!d.dialog.classList.contains('is-dragging'))return;
      d.dialog.classList.remove('is-dragging');
      if(d.dy>110||(d.v>.6&&d.dy>40)){ // far enough, or a quick flick
        var close=d.dialog.querySelector('.modal-head .modal-close');sheetGhostSkip=d.dy;
        if(close)close.click();else window.closeModal();
        sheetGhostSkip=false;
        // A sheet that asked first (unsaved changes) is still there: let it settle back.
        if(d.dialog.isConnected)settle(d.dialog);
        return;
      }
      settle(d.dialog);
    }
    // UI-trucs 14 (Kwin 2026-11-04, Apple "Sheets"): when the sheet is scrolled to the top, a pull down anywhere on it closes
    // it too, not only on its head. Touch events, so the pull can take over from scrolling (preventDefault) once it starts.
    var pull=null;
    function scrolledAbove(target,dialog){for(var n=target;n&&n.nodeType===1;n=n.parentElement){if(n.scrollTop>0)return true;if(n===dialog)return false}return false}
    function pullMove(dialog,dy){
      dialog.classList.add('is-dragging');dialog.style.transform='translateY('+dy+'px)';
      var backdrop=dialog.closest('.modal-backdrop');if(backdrop)backdrop.style.setProperty('--sheet-dim',String(Math.max(.2,1-dy/(dialog.offsetHeight||600))));
    }
    document.addEventListener('touchstart',function(e){
      pull=null;
      if(!phone.matches||reduced.matches||drag||e.touches.length!==1)return;
      var target=e.target,dialog=target.closest&&target.closest('#modalRoot .modal');
      if(!isSheet(dialog)||target.closest('.modal-head')||target.closest('input,select,textarea,[contenteditable],canvas,.list-chip-row,.choice-chips,.quick-tiles,[data-no-sheet-pull]'))return;
      if(scrolledAbove(target,dialog))return;
      var t=e.touches[0];pull={dialog:dialog,target:target,x:t.clientX,y:t.clientY,t:performance.now(),dy:0,v:0,on:false};
    },{capture:true,passive:true});
    document.addEventListener('touchmove',function(e){
      if(!pull)return;
      var t=e.touches[0],dx=t.clientX-pull.x,dy=t.clientY-pull.y,now=performance.now();
      if(!pull.on){
        if(dy<-4||Math.abs(dx)>Math.abs(dy)+4){pull=null;return} // scrolling up or sideways: not a pull
        if(dy<10)return;
        if(scrolledAbove(pull.target,pull.dialog)){pull=null;return}
        pull.on=true;pull.y=t.clientY-10;
      }
      e.preventDefault();
      var d=Math.max(0,t.clientY-pull.y);pull.v=(d-pull.dy)/Math.max(1,now-pull.t);pull.dy=d;pull.t=now;
      pullMove(pull.dialog,d);
    },{capture:true,passive:false});
    var pullEnd=function(){if(!pull)return;var p=pull;pull=null;if(p.on)finish(p)};
    document.addEventListener('touchend',pullEnd,true);
    document.addEventListener('touchcancel',pullEnd,true);
    function settle(dialog){
      dialog.classList.add('is-settling');dialog.style.transform='';
      var backdrop=dialog.closest('.modal-backdrop');if(backdrop)backdrop.style.removeProperty('--sheet-dim');
      setTimeout(function(){dialog.classList.remove('is-settling')},260);
    }
    document.addEventListener('pointerup',end,true);
    document.addEventListener('pointercancel',end,true);
  }

  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',install,{once:true});else install();
})();
