// Shared UI checks for the phone UI guard (tests/ui-guard-phone-browser.test.mjs) and the bug-hunt skill
// (.claude/skills/bug-jager). Two parts:
//  1. UI_AUDIT: an in-page sweep for the small glitches Kwin keeps spotting by eye: text cut off inside a
//     button or label, buttons in one row with different heights, tappable things on top of each other,
//     tap targets that are too small, content wider than the screen, raw NaN/undefined on screen, and
//     buttons without a name.
//  2. comparePng / diffPng: a pixel comparison done inside the browser (canvas), so no extra npm package.
import fs from 'node:fs';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
export const AXE_SOURCE=fs.readFileSync(require.resolve('axe-core/axe.min.js'),'utf8');

// Run in the page: page.evaluate(UI_AUDIT, {root:'#mainApp'}). Returns [{check, text, where}].
export const UI_AUDIT=`(opts=>{
  opts=opts||{};
  // An open sheet or pop-up is what the user looks at: check only that, the page behind it is covered on purpose.
  const root=(opts.root?document.querySelector(opts.root):null)||[...document.querySelectorAll('[role="dialog"][aria-modal="true"],.modal')].filter(d=>d.getBoundingClientRect().height>0).pop()||document.body;
  const minTap=opts.minTap||24; // WCAG 2.2 target size (minimum); Apple's 44 pt is the goal, 24 px the hard floor
  const out=[];
  const name=el=>{const t=(el.getAttribute('aria-label')||el.innerText||el.value||el.title||'').replace(/\\s+/g,' ').trim();const id=el.id?'#'+el.id:'';const cls=el.classList.length?'.'+[...el.classList].slice(0,2).join('.'):'';return (el.tagName.toLowerCase()+id+cls+(t?' "'+t.slice(0,40)+'"':''))};
  const add=(check,el,text)=>out.push({check,where:name(el),text});
  const vw=innerWidth,vh=innerHeight;
  function shown(el){
    if(!el.isConnected)return false;
    if(el.closest('[hidden],.hidden,.sr-only,.visually-hidden,[aria-hidden="true"],details:not([open]) > :not(summary),[inert]'))return false;
    const r=el.getBoundingClientRect();if(r.width<2||r.height<2)return false;
    for(let n=el;n&&n.nodeType===1;n=n.parentElement){const s=getComputedStyle(n);if(s.display==='none'||s.visibility==='hidden'||Number(s.opacity)===0||s.clipPath==='inset(50%)'||s.clipPath==='inset(100%)')return false}
    return r.bottom>0&&r.right>0&&r.top<vh&&r.left<vw;
  }
  // Fixed and sticky bars (top bar, tab bar, the round +) float above the page on purpose: content scrolling under them is fine.
  const fixedCache=new Map();
  function inFixed(el){if(fixedCache.has(el))return fixedCache.get(el);let f=false;for(let n=el;n&&n.nodeType===1;n=n.parentElement){const p=getComputedStyle(n).position;if(p==='fixed'||p==='sticky'){f=true;break}}fixedCache.set(el,f);return f}
  // Partly scrolled out of its scroll box (a sheet body under its own footer): not a layout bug, the user scrolls it into view.
  function fullyInView(el){const r=el.getBoundingClientRect();if(r.top<0||r.left<0||r.bottom>vh||r.right>vw)return false;for(let n=el.parentElement;n&&n!==document.documentElement;n=n.parentElement){const s=getComputedStyle(n);if(s.overflowY!=='visible'||s.overflowX!=='visible'){const c=n.getBoundingClientRect();if(r.top<c.top-1||r.bottom>c.bottom+1||r.left<c.left-1||r.right>c.right+1)return false}}return true}
  // Is the centre of el really el (or inside it), not something laid on top?
  function onTop(el){const r=el.getBoundingClientRect();const x=Math.min(vw-1,Math.max(0,r.left+r.width/2)),y=Math.min(vh-1,Math.max(0,r.top+r.height/2));const hit=document.elementFromPoint(x,y);return !hit||hit===el||el.contains(hit)||hit.contains(el)||(inFixed(hit)&&!inFixed(el))||!root.contains(hit)&&root!==document.body}
  const tappables=[...root.querySelectorAll('button,a[href],[role="button"],[role="tab"],[role="switch"],input:not([type="hidden"]),select,textarea,summary,[onclick]')].filter(shown);

  // 1. Content wider than the screen.
  const sw=Math.max(document.documentElement.scrollWidth,document.body.scrollWidth);
  if(sw>vw+2)out.push({check:'overflow-x',where:'page',text:'page is '+sw+' px wide on a '+vw+' px screen'});
  for(const el of root.querySelectorAll('*')){
    if(!shown(el))continue;const r=el.getBoundingClientRect();
    if(r.right>vw+2&&r.left<vw&&getComputedStyle(el).position!=='fixed'&&!el.closest('[data-scroll-x],.chip-row,.chips,[style*="overflow-x"],.r1d-strip,.bk-pager,.vegen-track'))
      {let scroller=false;for(let n=el.parentElement;n&&n!==document.body;n=n.parentElement){const o=getComputedStyle(n).overflowX;if(o==='auto'||o==='scroll'||o==='hidden'||o==='clip'){scroller=true;break}}if(!scroller)add('off-screen',el,'sticks out '+Math.round(r.right-vw)+' px on the right')}
  }

  // 2. Text cut off inside buttons, chips, labels and headings (ellipsis is fine when a title/aria-label carries the full text).
  for(const el of root.querySelectorAll('button,[role="button"],a,label,h1,h2,h3,.chip,.badge,.btn,th,dt,.mobile-card-title,.mobile-card-main'))
  {
    if(!shown(el))continue;const s=getComputedStyle(el);
    const cutX=el.scrollWidth>el.clientWidth+1&&(s.overflowX==='hidden'||s.overflowX==='clip'),cutY=el.scrollHeight>el.clientHeight+2&&(s.overflowY==='hidden'||s.overflowY==='clip')&&s.webkitLineClamp==='none';
    if(!(cutX||cutY))continue;
    if(el.getAttribute('aria-label')&&el.clientWidth<56)continue; // icon button whose word is hidden on purpose
    if(s.textOverflow==='ellipsis'||[...el.querySelectorAll('*')].some(c=>getComputedStyle(c).textOverflow==='ellipsis'))continue; // "…" is a choice; the bug hunt reviews those by eye
    add('clipped-text',el,'text is cut off without "…" ('+(cutX?'width':'height')+')');
  }

  // 3. Raw programming words on screen.
  const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);let tn;
  while((tn=walker.nextNode())){const t=tn.nodeValue;if(/(^|[^a-z])(NaN|undefined|null|\\[object Object\\]|Infinity)([^a-z]|$)/.test(t)&&tn.parentElement&&shown(tn.parentElement)&&!tn.parentElement.closest('script,style,code,pre,textarea'))add('raw-value',tn.parentElement,'shows "'+t.trim().slice(0,40)+'"')}

  // 4. Buttons and links without a name (screen readers say only "button").
  for(const el of tappables){if(el.matches('input,select,textarea'))continue;const t=(el.getAttribute('aria-label')||el.getAttribute('aria-labelledby')||el.innerText||el.title||'').trim();if(!t&&!el.querySelector('img[alt]:not([alt=""])'))add('no-name',el,'button has no name')}

  // 5. Tap targets: too small, or covered by something else.
  for(const el of tappables){
    if(el.matches('input[type="checkbox"],input[type="radio"]')&&el.closest('label'))continue;
    if(el.matches('a')&&getComputedStyle(el).display==='inline')continue; // links inside a sentence are exempt in WCAG 2.5.8
    const r=el.getBoundingClientRect();
    // WCAG 2.5.8 spacing exception: a smaller target is fine when a 24 px circle around its centre touches no other target.
    const cx=r.left+r.width/2,cy=r.top+r.height/2;
    const spaced=()=>tappables.every(o=>{if(o===el||o.contains(el)||el.contains(o))return true;const q=o.getBoundingClientRect();const dx=Math.max(q.left-cx,0,cx-q.right),dy=Math.max(q.top-cy,0,cy-q.bottom);return Math.hypot(dx,dy)>=minTap/2});
    if((r.width<minTap||r.height<minTap)&&!spaced())add('small-tap',el,Math.round(r.width)+'x'+Math.round(r.height)+' px (min '+minTap+')');
    else if(fullyInView(el)&&!onTop(el))add('covered',el,'something lies on top of it');
  }

  // 6. Tappables that overlap each other (not nested).
  for(let i=0;i<tappables.length;i++)for(let j=i+1;j<tappables.length;j++){
    const a=tappables[i],b=tappables[j];if(a.contains(b)||b.contains(a)||inFixed(a)!==inFixed(b)||!fullyInView(a)||!fullyInView(b))continue;
    const ra=a.getBoundingClientRect(),rb=b.getBoundingClientRect();
    const ox=Math.min(ra.right,rb.right)-Math.max(ra.left,rb.left),oy=Math.min(ra.bottom,rb.bottom)-Math.max(ra.top,rb.top);
    if(ox>4&&oy>4)out.push({check:'overlap',where:name(a)+' + '+name(b),text:Math.round(ox)+'x'+Math.round(oy)+' px overlap'});
  }

  // 7. Buttons side by side in one row with different heights or a different top edge.
  const rows=new Map();
  for(const el of tappables){if(!el.matches('button,.btn,[role="button"]'))continue;const p=el.parentElement;if(!p)continue;const s=getComputedStyle(p);if(!/flex|grid/.test(s.display))continue;if(!rows.has(p))rows.set(p,[]);rows.get(p).push(el)}
  for(const [p,els] of rows){
    if(els.length<2)continue;const rs=els.map(e=>e.getBoundingClientRect());
    const sameLine=rs.filter(r=>Math.abs((r.top+r.height/2)-(rs[0].top+rs[0].height/2))<rs[0].height/2);
    if(sameLine.length<2||sameLine.length!==rs.length)continue;
    const hs=sameLine.map(r=>Math.round(r.height)),tops=sameLine.map(r=>Math.round(r.top));
    if(Math.max(...hs)-Math.min(...hs)>2&&Math.max(...tops)-Math.min(...tops)>2)add('uneven-row',p,'buttons in one row: heights '+hs.join('/')+' px');
  }
  return out;
})`;

// Pixel comparison in the browser. Returns {diffPixels, ratio, maxDelta, sameSize, diff:Buffer|null}.
// A pixel counts as changed when any channel is more than `threshold` levels off (antialias noise is 1-30).
export async function comparePng(page,a,b,{threshold=40}={}){
  const r=await page.evaluate(async([a,b,threshold])=>{
    const load=src=>new Promise((ok,bad)=>{const i=new Image();i.onload=()=>ok(i);i.onerror=bad;i.src='data:image/png;base64,'+src});
    const [ia,ib]=await Promise.all([load(a),load(b)]);
    if(ia.naturalWidth!==ib.naturalWidth||ia.naturalHeight!==ib.naturalHeight)return {sameSize:false,diffPixels:Infinity,ratio:1,maxDelta:255,diff:null};
    const w=ia.naturalWidth,h=ia.naturalHeight;
    const ctx=i=>{const c=document.createElement('canvas');c.width=w;c.height=h;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(i,0,0);return x};
    const da=ctx(ia).getImageData(0,0,w,h).data,db=ctx(ib).getImageData(0,0,w,h).data;
    const out=document.createElement('canvas');out.width=w;out.height=h;const ox=out.getContext('2d');const od=ox.createImageData(w,h);
    let diffPixels=0,maxDelta=0;
    for(let i=0;i<da.length;i+=4){
      let d=0;for(let c=0;c<3;c++)d=Math.max(d,Math.abs(da[i+c]-db[i+c]));
      if(d>maxDelta)maxDelta=d;
      if(d>threshold){diffPixels++;od.data[i]=255;od.data[i+1]=0;od.data[i+2]=80;od.data[i+3]=255}
      else{const g=(da[i]+da[i+1]+da[i+2])/3;od.data[i]=od.data[i+1]=od.data[i+2]=200+g*0.2;od.data[i+3]=255}
    }
    ox.putImageData(od,0,0);
    return {sameSize:true,diffPixels,ratio:diffPixels/(w*h),maxDelta,diff:diffPixels?out.toDataURL('image/png').split(',')[1]:null};
  },[a.toString('base64'),b.toString('base64'),threshold]);
  return {...r,diff:r.diff?Buffer.from(r.diff,'base64'):null};
}
