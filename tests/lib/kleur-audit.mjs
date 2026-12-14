// Kleurvast: in-page checks for "drift", the small leftovers of older looks that Kwin keeps spotting by eye
// (2026-12-14: "het logo, de plusknop die verkeerd staat, nog groen in de app terwijl de app nu blauw moet zijn").
// Used by tests/kleurvast-browser.test.mjs (CI, every app PR) and by the bug-jager skill.
//
//  KLEUR_AUDIT  Every colour the user can see (text, backgrounds, borders, outlines, SVG fill/stroke, gradients,
//               ::before/::after) must be grey or one of the titanium colours read from the live tokens:
//               the one blue (--t-accent), green = money in / done (--t-good), red = te laat / fout (--t-bad),
//               kosten grey (--t-kosten). An old Diep-groen #63D471, the huisstijl-D dot #3DDC84, an amber, a purple
//               or a teal shadow is reported with the element and the property.
//  LOGO_AUDIT   Every Boekuna wordmark in the app is the real logo (Onest outlines drawn by kleurvast.css) with the
//               dot in the app blue, and no old logo file (the teal "B" symbol) is on screen.
//  PLUS_AUDIT   Phone: the round + sits exactly in the middle of the tab bar (both axes), its + sign in the middle of the circle, and is the app blue.
//  MIDDEN_AUDIT Every round icon button shows its icon exactly in the middle.
export const KLEUR_AUDIT=`(opts=>{
  opts=opts||{};
  const css=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  // A custom tag without transitions: an app-wide colour transition would otherwise hand back the old colour.
  const probe=document.createElement('bk-kleur-probe');probe.style.cssText='transition:none!important;animation:none!important';document.body.appendChild(probe);
  const toRgb=c=>{probe.style.setProperty('color',c,'important');return getComputedStyle(probe).color};
  const parse=s=>{const m=String(s).match(/rgba?\\(([^)]+)\\)/);if(!m)return null;const p=m[1].split(/[\\s,\\/]+/).filter(Boolean).map(Number);return {r:p[0],g:p[1],b:p[2],a:p[3]??1}};
  // The allowed colours, read from the tokens, so a new token value moves the guard along with it.
  const allowed=['--t-accent','--t-on-accent','--t-good','--t-bad','--t-kosten'].map(n=>parse(toRgb(css(n)))).filter(Boolean);
  for(const extra of opts.allow||[])allowed.push(parse(toRgb(extra)));
  probe.remove();
  const hsl=({r,g,b})=>{r/=255;g/=255;b/=255;const mx=Math.max(r,g,b),mn=Math.min(r,g,b),l=(mx+mn)/2;let s=0;if(mx!==mn){const d=mx-mn;s=l>.5?d/(2-mx-mn):d/(mx+mn)}return {s,l}};
  // Greys (low saturation), near-black and near-white are always fine.
  const neutral=c=>{const {s,l}=hsl(c);return s<0.22||l<0.07||l>0.965};
  const near=(a,b)=>Math.hypot(a.r-b.r,a.g-b.g,a.b-b.b)<=24;
  const ok=c=>neutral(c)||allowed.some(a=>near(a,c));
  // User content and pictures keep their own colours: a supplier logo, a scanned receipt, the user's own invoice
  // accent in the invoice preview, a QR code.
  const FREE='img,picture,video,canvas,iframe,.has-logo,.doc-thumb,.document-viewer-page,.invoice-preview,.invoice-paper,.qr-code,[data-kleur-vrij]';
  const shown=el=>{const r=el.getBoundingClientRect();if(r.width<1||r.height<1)return false;if(r.bottom<0||r.top>innerHeight*(opts.fullPage?40:1)||r.right<0||r.left>innerWidth)return false;const s=getComputedStyle(el);return s.visibility!=='hidden'&&s.display!=='none'};
  const opaque=el=>{let o=1;for(let n=el;n&&n.nodeType===1;n=n.parentElement)o*=Number(getComputedStyle(n).opacity);return o>0.05};
  const where=(el,ps)=>{const parts=[];let e=el;for(let i=0;i<3&&e&&e!==document.body;i++){parts.unshift(e.tagName.toLowerCase()+(e.id?'#'+e.id:'')+(e.classList.length?'.'+[...e.classList].slice(0,2).join('.'):''));e=e.parentElement}return parts.join('>')+(ps||'')};
  const ownText=el=>[...el.childNodes].some(n=>n.nodeType===3&&n.textContent.trim());
  const out=new Map();
  const check=(el,prop,value,ps)=>{
    for(const m of String(value).matchAll(/rgba?\\([^)]+\\)/g)){
      const c=parse(m[0]);if(!c||c.a<0.12||ok(c))continue;
      const key=where(el,ps)+'|'+prop+'|'+m[0];
      if(!out.has(key))out.set(key,{check:'kleur',where:where(el,ps),prop,colour:'rgb('+c.r+', '+c.g+', '+c.b+')',text:(el.innerText||el.textContent||'').trim().replace(/\\s+/g,' ').slice(0,40)});
    }
  };
  const root=(opts.root&&document.querySelector(opts.root))||document.body;
  for(const el of root.querySelectorAll('*')){
    if(el.closest(FREE)||el.closest('.bk-peek,[hidden],.hidden,[inert]'))continue;
    if(!shown(el)||!opaque(el))continue;
    const svg=el instanceof SVGElement;
    for(const ps of ['','::before','::after']){
      const s=getComputedStyle(el,ps||null);
      if(ps&&(s.content==='none'||s.content==='normal'))continue;
      if(ps&&s.display==='none')continue;
      if(!svg&&((!ps&&ownText(el))||(ps&&s.content!=='""'&&s.content!=="''")))check(el,'color',s.color,ps);
      check(el,'background',s.backgroundColor,ps);
      if(s.backgroundImage!=='none')check(el,'background-image',s.backgroundImage,ps);
      for(const side of ['Top','Right','Bottom','Left'])if(parseFloat(s['border'+side+'Width'])>0&&s['border'+side+'Style']!=='none')check(el,'border',s['border'+side+'Color'],ps);
      if(s.outlineStyle!=='none'&&parseFloat(s.outlineWidth)>0)check(el,'outline',s.outlineColor,ps);
      if(s.boxShadow!=='none')check(el,'shadow',s.boxShadow,ps);
      if(svg&&!ps){if(s.fill!=='none')check(el,'fill',s.fill);if(s.stroke!=='none')check(el,'stroke',s.stroke)}
    }
  }
  return [...out.values()];
})`;

export const LOGO_AUDIT=`(()=>{
  const out=[];
  const css=n=>getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const probe=document.createElement('bk-kleur-probe');probe.style.cssText='transition:none!important;animation:none!important';document.body.appendChild(probe);probe.style.setProperty('color',css('--t-accent'),'important');const accent=getComputedStyle(probe).color;probe.remove();
  const shown=el=>{const r=el.getBoundingClientRect();const s=getComputedStyle(el);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none'};
  for(const el of document.querySelectorAll('.bookuna-wordmark,.bk-member-mark,.bk-logo')){
    if(!shown(el)||el.closest('.bk-peek'))continue;
    const before=getComputedStyle(el,'::before'),after=getComputedStyle(el,'::after');
    const where=(el.id?'#'+el.id:'')+'.'+[...el.classList].join('.');
    if(!/data:image\\/svg|boekuna-woordmerk/.test(before.maskImage||before.webkitMaskImage||''))out.push({check:'logo',where,text:'not the real wordmark (Onest outlines): drawn as plain text'});
    if(after.backgroundColor!==accent)out.push({check:'logo',where,text:'dot is '+after.backgroundColor+', not the app blue '+accent});
  }
  for(const img of document.querySelectorAll('img'))if(shown(img)&&/boekuna-symbol|bookuna-logo|boekuna-logo-icon/.test(img.getAttribute('src')||''))out.push({check:'logo',where:'img '+img.getAttribute('src'),text:'old logo file on screen'});
  return out;
})`;

export const PLUS_AUDIT=`(()=>{
  const out=[];
  const fab=document.querySelector('#quickNew'),nav=document.querySelector('#mobileBottomNav');
  if(!fab||!nav)return [{check:'plus',where:'#quickNew',text:'missing + or tab bar'}];
  const f=fab.getBoundingClientRect(),n=nav.getBoundingClientRect();
  if(getComputedStyle(nav).display==='none')return out; // desktop: the + is the "Nieuw" button in the top bar
  const fx=f.left+f.width/2,fy=f.top+f.height/2,nx=n.left+n.width/2,ny=n.top+n.height/2;
  if(Math.abs(fx-innerWidth/2)>1.5)out.push({check:'plus',where:'#quickNew',text:'not in the middle of the screen: centre x '+fx.toFixed(1)+' vs '+(innerWidth/2)});
  if(Math.abs(fx-nx)>1.5)out.push({check:'plus',where:'#quickNew',text:'not in the middle of the tab bar: x '+fx.toFixed(1)+' vs '+nx.toFixed(1)});
  if(Math.abs(fy-ny)>1.5)out.push({check:'plus',where:'#quickNew',text:'not vertically centred on the tab bar: y '+fy.toFixed(1)+' vs '+ny.toFixed(1)});
  if(Math.abs(f.width-f.height)>0.5)out.push({check:'plus',where:'#quickNew',text:'not round: '+f.width+'x'+f.height});
  const icon=fab.querySelector('svg');
  if(icon){const i=icon.getBoundingClientRect(),ix=i.left+i.width/2,iy=i.top+i.height/2;if(Math.abs(ix-fx)>0.75||Math.abs(iy-fy)>0.75)out.push({check:'plus',where:'#quickNew svg',text:'the + sign is not in the middle of the circle: '+(ix-fx).toFixed(1)+' / '+(iy-fy).toFixed(1)+' px'})}
  const tabs=[...nav.querySelectorAll('a,button')].filter(t=>t.getBoundingClientRect().width>0&&t!==fab);
  const gaps=tabs.map(t=>{const r=t.getBoundingClientRect();return Math.abs(r.left+r.width/2-fx)}).sort((a,b)=>a-b);
  if(gaps.length>=4&&Math.abs(gaps[0]-gaps[1])>2)out.push({check:'plus',where:'#quickNew',text:'tabs left and right of the + are not equally far: '+gaps.slice(0,2).map(g=>g.toFixed(1)).join(' / ')});
  for(const t of tabs){const r=t.getBoundingClientRect();if(r.right>f.left+2&&r.left<f.right-2)out.push({check:'plus',where:'#quickNew',text:'a tab sits under the +: '+(t.innerText||'').trim()})}
  const probe=document.createElement('bk-kleur-probe');probe.style.cssText='transition:none!important;animation:none!important';document.body.appendChild(probe);probe.style.setProperty('color',getComputedStyle(document.documentElement).getPropertyValue('--t-accent').trim(),'important');const accent=getComputedStyle(probe).color;probe.remove();
  if(getComputedStyle(fab).backgroundColor!==accent)out.push({check:'plus',where:'#quickNew',text:'not the app blue: '+getComputedStyle(fab).backgroundColor});
  const hit=document.elementFromPoint(fx,fy);
  if(!document.querySelector('.modal,[role="dialog"][aria-modal="true"],#sidebar.open')&&!(hit===fab||fab.contains(hit)))out.push({check:'plus',where:'#quickNew',text:'something lies on top of the +: '+(hit&&hit.className)});
  return out;
})`;

// MIDDEN_AUDIT: every round icon button (circle, one icon, no visible text) shows its icon exactly in the middle.
// Kwin 2026-12-14: the + sign sat 4 px right of the centre of the blue circle (a leftover 18 px side padding).
export const MIDDEN_AUDIT=`(()=>{
  const out=[];
  for(const b of document.querySelectorAll('button,a,[role="button"]')){
    const r=b.getBoundingClientRect();if(r.width<24||r.height<24||Math.abs(r.width-r.height)>1)continue;
    if(r.bottom<0||r.top>innerHeight||r.right<0||r.left>innerWidth)continue;
    const s=getComputedStyle(b);if(s.visibility==='hidden'||s.display==='none'||parseFloat(s.opacity)<0.5)continue;
    if(parseFloat(s.borderTopLeftRadius)<r.width/2-1)continue;
    const icons=[...b.querySelectorAll('svg')].filter(i=>i.getBoundingClientRect().width>0);if(icons.length!==1)continue;
    if((b.innerText||'').trim())continue;
    const i=icons[0].getBoundingClientRect(),dx=i.left+i.width/2-(r.left+r.width/2),dy=i.top+i.height/2-(r.top+r.height/2);
    if(Math.abs(dx)>1||Math.abs(dy)>1)out.push({check:'midden',where:(b.id?'#'+b.id:b.tagName.toLowerCase()+'.'+String(b.className).split(' ').slice(0,2).join('.')),text:'icon off-centre by '+dx.toFixed(1)+' / '+dy.toFixed(1)+' px'});
  }
  return out;
})`;

