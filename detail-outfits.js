/* Weather-independent outfit browser anchored to the item-detail garment. */
(()=>{
const order=['top','outer','bottom','shoe','bag','scarf','gloves','hat','tights','belt','jewelry','hair'];
const searchOrder=['top','bottom','shoe','outer','scarf','gloves','hat','bag','belt','tights','jewelry','hair'];
const labels={top:'Top / dress',outer:'Jacket',bottom:'Pants / skirt',shoe:'Shoes',bag:'Bag',scarf:'Scarf',gloves:'Gloves',hat:'Hat',tights:'Tights',belt:'Belt',jewelry:'Jewelry',hair:'Hair accessories'};
const weatherAccessories=['scarf','gloves','hat'];
const role=g=>g.category==='Other'?({Hats:'hat',Scarves:'scarf',Gloves:'gloves',Belts:'belt',Tights:'tights',Jewelry:'jewelry','Hair accessories':'hair'})[g.subcategory]:({Tops:'top',Dresses:'top',Pants:'bottom',Skirts:'bottom',Shoes:'shoe',Outerwear:'outer',Bags:'bag'})[g.category]|| (coverupRole(g)?'top':null);
const isDress=g=>g.category==='Dresses'||coverupRole(g)==='dress';
const parts=g=>g?.layerBase?[g.layerBase,g.layerOuter]:g?[g]:[];
const code=g=>g?.item_code||'';
const display=(v,r)=>r==='bottom'&&v.tights?(v.bottom?{...v.bottom,underTights:v.tights,item_code:code(v.bottom)+'~tights~'+code(v.tights)}:v.tights):v[r];
const displayCode=(v,r)=>code(display(v,r));
const visible=g=>g?.layerBase?(g.layerBase.category==='Dresses'?parts(g):[g.layerOuter]):parts(g);
const tags=(g,k)=>new Set((Array.isArray(g[k])?g[k]:String(g[k]||'').split(',')).map(v=>String(v).trim().toLowerCase()).filter(Boolean));
const intersect=(a,b)=>new Set([...a].filter(v=>b.has(v)));
function approved(a,b){
 if(a.item_code===b.item_code)return false;
 const vote=state.pairs[pairKey(a.item_code,b.item_code)];
 if(shoeOuterPair(a,b)||bagScarfPair(a,b))return pairTrainable(a,b)&&homePairAllowed(a,b)&&sharedTrainableActivity(a,b)&&vote===true;
 return pairTrainable(a,b)?homePairAllowed(a,b)&&sharedTrainableActivity(a,b)&&vote===true:vote!==false;
}
let active=null;
function* build(anchor,locks={}){
 const anchorRole=role(anchor);if(!anchorRole)return [];
 const pairCache=new Map(),tagCache=new WeakMap();
 const compatible=(a,b)=>{const key=pairKey(code(a),code(b));if(!pairCache.has(key))pairCache.set(key,approved(a,b));return pairCache.get(key);};
 const cachedTags=(g,k)=>{if(!tagCache.has(g))tagCache.set(g,{});const entry=tagCache.get(g);return entry[k]||(entry[k]=tags(g,k));};
 const hairMatches=(top,hair)=>{const garments=visible(top).filter(g=>['Tops','Dresses'].includes(g.category)||coverupRole(g));return garments.length>0&&garments.every(g=>pairTrainable(g,hair)&&compatible(g,hair));};
 const optionsCompatible=(a,b)=>visible(a).every(p=>visible(b).every(q=>compatible(p,q)));
 const sameContext=g=>intersect(cachedTags(anchor,'seasons'),cachedTags(g,'seasons')).size&&(coverupRole(anchor)||coverupRole(g)||intersect(cachedTags(anchor,'occasions'),cachedTags(g,'occasions')).size);
 const by=Object.fromEntries(order.map(r=>[r,[]]));
 for(const g of state.items){const r=role(g);if(r&&!window.isWardrobeArchived?.(g)&&(g.item_code===anchor.item_code||sameContext(g)))by[r].push(g);}
 const tops=by.top.slice();
 for(let i=0;i<tops.length;i++)for(let j=i+1;j<tops.length;j++){
  const a=tops[i],b=tops[j];
  if(!isLayerPair(a,b)||!pairTrainable(a,b)||!approved(a,b))continue;
  for(const [base,outer] of layerDirections(a,b)){
  by.top.push({...base,item_code:'layer:'+base.item_code+'+'+outer.item_code,name:base.name+' + '+outer.name,layerBase:base,layerOuter:outer,category:isDress(a)||isDress(b)?'Dresses':'Tops'});}
 }
 for(const r of order){
  by[r].sort((a,b)=>String(a.name).localeCompare(String(b.name)));
  if(r===anchorRole)by[r]=by[r].filter(g=>parts(g).some(p=>p.item_code===anchor.item_code));
  else if(r!=='top')by[r].unshift(null);
  if(r!=='bottom'&&Object.hasOwn(locks,r))by[r]=by[r].filter(g=>code(g)===locks[r]);
  // The anchored accessory must be compatible from the outset, not only at the last slot.
  if(anchorRole!=='top'&&r!==anchorRole)by[r]=by[r].filter(g=>!g||optionsCompatible(g,anchor));
  if(anchorRole==='hair'&&r==='top')by[r]=by[r].filter(g=>hairMatches(g,anchor));
 }
 const variants=[],seen=new Set();let nodes=0;
 function* completion(forcedRole,forcedCode,fixedTop=null,fixedBottom=null){
  const picked={},selected=[];
  const domains=Object.fromEntries(searchOrder.map(r=>[r,by[r]]));
  const restrict=(r,c)=>{domains[r]=domains[r].filter(g=>code(g)===c);};
  if(forcedRole)restrict(forcedRole,forcedCode);
  if(fixedTop)restrict('top',fixedTop);
  if(fixedBottom)restrict('bottom',fixedBottom);
  if(Object.hasOwn(locks,'bottom')){
   const locked=locks.bottom;
   const [bottom,tights]=locked.split('~tights~');
   if(tights!==undefined){restrict('bottom',bottom);restrict('tights',tights);}
   else if(domains.tights.some(t=>t&&code(t)===locked)){restrict('bottom','');restrict('tights',locked);}
   else {restrict('bottom',locked);restrict('tights','');}
  }
  // Propagate fixed choices before the search so impossible late accessories cannot cause exponential backtracking.
  if(searchOrder.some(r=>!domains[r].length))return null;
  const fixed=searchOrder.filter(r=>domains[r].length===1&&domains[r][0]).map(r=>[r,domains[r][0]]);
  for(const [r,g] of fixed){
   for(const other of searchOrder)if(other!==r)domains[other]=domains[other].filter(x=>!x||optionsCompatible(x,g));
   if(r==='hair')domains.top=domains.top.filter(top=>hairMatches(top,g));
   if(r==='top')domains.hair=domains.hair.filter(h=>!h||hairMatches(g,h));
   if(weatherAccessories.includes(r))domains.outer=domains.outer.filter(Boolean);
   if(r==='belt')domains.bottom=domains.bottom.filter(x=>x&&beltBottomAllowed(x));
  }
  if(searchOrder.some(r=>!domains[r].length))return null;
  
  function* dfs(i,seasons,occasions){
   if(++nodes%128===0)yield null;
   if(i===searchOrder.length)return !Object.hasOwn(locks,'bottom')||displayCode(picked,'bottom')===locks.bottom?{...picked}:null;
   const r=searchOrder[i];
   let choices=domains[r];
   if(r==='bottom')choices= isDress(picked.top)?choices.filter(x=>!x):choices.filter(x=>x&&(!baseOnly(picked.top)||picked.top.layerBase||x.category==='Pants'));
   if(r==='shoe'&&!occasions.has('home'))choices=choices.filter(Boolean);
   if(r==='shoe'&&choices.includes(null)&&occasions.has('home'))choices=[...choices.filter(Boolean),null];
   if(weatherAccessories.includes(r)&&!picked.outer)choices=choices.filter(x=>!x);
   if(r==='belt'){
    const shirt=picked.top?.layerOuter||picked.top;
    choices=choices.filter(x=>!x||(picked.bottom&&beltBottomAllowed(picked.bottom)&&pairTrainable(x,picked.bottom)&&approved(x,picked.bottom)&&shirt?.category==='Tops'&&pairTrainable(x,shirt)&&approved(x,shirt)));
   }
   if(r==='tights'){const garment=picked.bottom||(isDress(picked.top)?(picked.top.layerBase||picked.top):null);choices=choices.filter(t=>!t||(garment&&pairTrainable(t,garment)&&approved(t,garment)&&(!picked.shoe||(pairTrainable(t,picked.shoe)&&approved(t,picked.shoe)))));}
   if(r==='hair')choices=choices.filter(x=>!x||hairMatches(picked.top,x));
   if(r===forcedRole)choices=choices.filter(x=>code(x)===forcedCode);
   if(r==='top'&&fixedTop)choices=choices.filter(x=>code(x)===fixedTop);
   if(r==='bottom'&&fixedBottom)choices=choices.filter(x=>code(x)===fixedBottom);
   // A forced weather accessory requires a jacket; a forced belt requires a belt-eligible bottom.
   if(r==='outer'&&weatherAccessories.includes(forcedRole)&&forcedCode)choices=choices.filter(Boolean);
   if(r==='bottom'&&forcedRole==='belt'&&forcedCode)choices=choices.filter(x=>x&&beltBottomAllowed(x));
   for(const g of choices){
    const ps=parts(g),shown=visible(g);
    if(shown.some(p=>selected.some(q=>!compatible(p,q))))continue;
    if(r==='outer'&&g&&picked.top?.layerBase?.category==='Dresses'&&!parts(picked.top).every(p=>pairTrainable(p,g)&&approved(p,g)))continue;
    let ss=seasons,oo=occasions;
    for(const p of ps){ss=intersect(ss,cachedTags(p,'seasons'));if(!coverupRole(p))oo=intersect(oo,cachedTags(p,'occasions'));}
    if(r==='top'&&g&&!g.layerBase&&baseOnly(g))oo=intersect(oo,new Set(['home']));
    if(!ss.size||!oo.size)continue;
    if(r==='shoe'&&!g&&!oo.has('home'))continue;
    // If shoes were omitted, the final common occasion must remain Home.
    if(i>searchOrder.indexOf('shoe')&&!picked.shoe&&!oo.has('home'))continue;
    picked[r]=g;selected.push(...shown);
    const found=yield* dfs(i+1,ss,oo);
    selected.splice(selected.length-shown.length,shown.length);
    if(found)return found;
   }
   delete picked[r];return null;
  }
  return yield* dfs(0,new Set(['spring','summer','fall','winter']),new Set(WARDROBE_OCCASIONS.map(x=>x.toLowerCase())));
 }
 function* add(v){if(!v)return;const k=order.map(r=>code(v[r])).join('|');if(!seen.has(k)){seen.add(k);variants.push(v);yield {variant:v};}}
 const first=yield* completion(null,null);if(!first)return [];
 yield* add(first);
 for(const r of order)for(const g of by[r]){yield* add(yield* completion(r,code(g)));yield null;}
 // Preserve each valid layered dress and jacket pairing, not merely one completion per garment.
 for(const top of by.top.filter(g=>g.layerBase?.category==='Dresses'))for(const jacket of by.outer){
  yield* add(yield* completion('outer',code(jacket),code(top)));yield null;
 }
 for(const t of by.tights)for(const b of by.bottom.filter(Boolean)){if(t&&!approved(t,b))continue;yield* add(yield* completion('tights',code(t),null,code(b)));yield null;}
 for(const t of by.tights)for(const d of by.top.filter(isDress)){if(t&&!approved(t,d.layerBase||d))continue;yield* add(yield* completion('tights',code(t),code(d)));yield null;}
 return variants;
}
function paint(session,progressive=false){
 const root=session.root;if(!root.isConnected)return;
 const variants=session.variants;
 if(!variants.length){root.innerHTML=session.loading?'<p class="hint" role="status">Finding approved outfits…</p>':'<p class="hint">No complete approved outfits found. Your approved pairings can still be reviewed above.</p>';return;}
 const current=variants[session.index];
 const anchorRole=role(session.anchor);
 const choices=r=>[...new Set(variants.map(v=>displayCode(v,r)))];
 const markup='<div data-detail-outfit-header style="display:flex;justify-content:space-between;align-items:center;gap:8px;margin:0 0 10px"><small role="status">'+variants.length.toLocaleString()+' unique outfits '+(session.loading?'found · Finding more…':'listed')+'</small><div style="display:flex;align-items:center;gap:8px"><button type="button" class="secondary" data-detail-outfit-step="-1" aria-label="Previous outfit">‹</button><small>'+(session.index+1)+' / '+variants.length+'</small><button type="button" class="secondary" data-detail-outfit-step="1" aria-label="Next outfit">›</button></div></div><div class="stylist-slots">'+order.filter(r=>r!=='tights').map(r=>{
  const g=display(current,r),opts=choices(r),idx=opts.indexOf(code(g)),locked=r===anchorRole||Object.hasOwn(session.locks,r);
  const rejectable=(g?.underTights?[current.bottom,g.underTights]:parts(g)).filter(p=>p.item_code!==session.anchor.item_code&&state.pairs[pairKey(session.anchor.item_code,p.item_code)]===true);
  return '<div class="stylist-slot'+(locked?' locked-slot':'')+'" data-detail-swipe="'+r+'"><div class="slot-head">'+labels[r]+'<button type="button" class="slot-lock-s" data-detail-lock="'+r+'" aria-pressed="'+locked+'" '+(r===anchorRole?'disabled':'')+'>'+(locked?'Locked':'Lock')+'</button>'+'</div>'+
   (g?'<div class="garment-wrap-s" style="position:relative"><div style="position:absolute;right:4px;top:4px;z-index:5;display:flex;gap:3px">'+rejectable.map(p=>'<button type="button" data-detail-reject="'+esc(p.item_code)+'" aria-label="Reject pairing with '+esc(p.name)+'" title="Reject '+esc(p.name)+'" style="width:26px;height:26px;padding:0;border:1px solid #ddd;border-radius:50%;background:#fff;color:#984c4a;font-size:18px;line-height:1">×</button>').join('')+'</div><div class="garment-s">'+(g.underTights?'<div class="layer-composite-s"><img draggable="false" class="layer-base-s" style="z-index:1" data-detail-link="'+esc(g.underTights.item_code)+'" src="'+esc(image(g.underTights))+'" alt="'+esc(g.underTights.name)+'"><img draggable="false" class="layer-outer-s" style="z-index:3" data-detail-link="'+esc(current.bottom.item_code)+'" src="'+esc(image(current.bottom))+'" alt="'+esc(current.bottom.name)+'"></div>':g.layerBase?'<div class="layer-composite-s"><img draggable="false" class="layer-base-s" data-detail-link="'+esc(g.layerBase.item_code)+'" src="'+esc(image(g.layerBase))+'" alt="'+esc(g.layerBase.name)+'"><img draggable="false" class="layer-outer-s" data-detail-link="'+esc(g.layerOuter.item_code)+'" src="'+esc(image(g.layerOuter))+'" alt="'+esc(g.layerOuter.name)+'"></div>':'<img draggable="false" data-detail-link="'+esc(g.item_code)+'" src="'+esc(image(g))+'" alt="'+esc(g.name)+'">')+'<div class="name">'+esc(g.name)+'</div></div></div>':'<div class="slot-empty">—</div>')+
   (!locked&&opts.length>1?'<div class="slot-controls"><button type="button" data-detail-outfit-role="'+r+'" data-step="-1" aria-label="Previous '+labels[r]+'">‹</button><small>'+(idx+1)+' / '+opts.length+'</small><button type="button" data-detail-outfit-role="'+r+'" data-step="1" aria-label="Next '+labels[r]+'">›</button></div>':'')+'</div>';
 }).join('')+'</div>';
 if(progressive&&root.querySelector('.stylist-slots')){const template=document.createElement('template');template.innerHTML=markup;const oldSlots=[...root.querySelector('.stylist-slots').children],newSlots=[...template.content.querySelector('.stylist-slots').children];if(oldSlots.length===newSlots.length&&oldSlots.every((el,i)=>[...el.children].filter(c=>!c.classList.contains('slot-controls')).map(c=>c.outerHTML).join('')===[...newSlots[i].children].filter(c=>!c.classList.contains('slot-controls')).map(c=>c.outerHTML).join(''))){const header=root.querySelector('[data-detail-outfit-header]'),nextHeader=template.content.querySelector('[data-detail-outfit-header]');if(header&&header.outerHTML!==nextHeader.outerHTML)header.replaceWith(nextHeader);oldSlots.forEach((el,i)=>{const before=el.querySelector('.slot-controls'),after=newSlots[i].querySelector('.slot-controls');if(before&&after){if(before.outerHTML!==after.outerHTML)before.replaceWith(after);}else if(after)el.append(after);else if(before)before.remove();});return;}}
 root.innerHTML=markup;
}
function cycle(session,r,step){
 const variants=session.variants;if(!variants.length||r===role(session.anchor)||Object.hasOwn(session.locks,r))return;
 const current=variants[session.index];
 const opts=[...new Set(variants.map(v=>displayCode(v,r)))];
 if(opts.length<2)return;
 const next=opts[(opts.indexOf(displayCode(current,r))+step+opts.length)%opts.length];
 let best=-1,score=-1;
 variants.forEach((v,i)=>{if(displayCode(v,r)!==next)return;const n=order.filter(k=>k!==r&&code(v[k])===code(current[k])).length;if(n>score){best=i;score=n;}});
 if(best>=0){session.index=best;paint(session);}
}
window.mountDetailOutfits=function(anchor){
 const root=document.getElementById('detail-approved-outfits');if(!root)return;
 const session={root,anchor,variants:[],index:0,locks:{}};active=session;
 rebuild(session);
};
function rebuild(session){
 const {root,anchor}=session;const revision=(session.revision||0)+1;session.revision=revision;
 const iterator=build(anchor,session.locks);session.variants=[];session.index=0;session.loading=true;paint(session);
 let lastPaint=0,dirty=false;
 function run(){
  if(active!==session||session.revision!==revision||!root.isConnected)return;
  try{
   const start=performance.now();let result;
   do{
    result=iterator.next();
    if(result.done){session.loading=false;paint(session,true);return;}
    if(result.value?.variant){session.variants.push(result.value.variant);dirty=true;
     if(session.variants.length===1){paint(session);lastPaint=performance.now();dirty=false;setTimeout(run,0);return;}
    }
   }while(performance.now()-start<12);
   if(dirty&&performance.now()-lastPaint>=150&&!swipe){paint(session,true);lastPaint=performance.now();dirty=false;}
   setTimeout(run,0);
  }catch(err){session.loading=false;if(session.variants.length){paint(session,true);const note=document.createElement('p');note.className='hint';note.textContent='Some additional outfits could not be loaded.';root.append(note);}else root.textContent='Unable to generate approved outfits.';console.error(err);}
 }
 setTimeout(run,0);
}
document.addEventListener('click',e=>{
 const link=e.target.closest('[data-detail-link]');if(link&&active?.root.contains(link)){if(!suppressTap&&link.dataset.detailLink!==active.anchor.item_code)openItemDetail(link.dataset.detailLink,detailReturnPage,'matches');return;}
 const t=e.target.closest('button');if(!t||!active?.root.contains(t))return;
 if(t.dataset.detailReject){const item=state.items.find(g=>g.item_code===t.dataset.detailReject);if(!item)return;const key=pairKey(active.anchor.item_code,item.item_code);if(state.pairs[key]===true&&confirm('Reject compatibility between '+active.anchor.name+' and '+item.name+'?')){state.pairs[key]=false;persist();render();}return;}
 if(t.dataset.detailLock){const r=t.dataset.detailLock;if(r===role(active.anchor))return;if(Object.hasOwn(active.locks,r))delete active.locks[r];else active.locks[r]=displayCode(active.variants[active.index],r);rebuild(active);return;}
 if(t.dataset.detailOutfitStep&&active.variants.length){active.index=(active.index+Number(t.dataset.detailOutfitStep)+active.variants.length)%active.variants.length;paint(active);}
 if(t.dataset.detailOutfitRole)cycle(active,t.dataset.detailOutfitRole,Number(t.dataset.step));
});
let swipe=null,suppressTap=false;
document.addEventListener('touchstart',e=>{const el=e.target.closest('[data-detail-swipe]');if(el&&active?.root.contains(el)&&e.touches.length===1)swipe={r:el.dataset.detailSwipe,x:e.touches[0].clientX,y:e.touches[0].clientY,session:active};},{passive:true});
document.addEventListener('touchend',e=>{if(!swipe)return;const s=swipe;swipe=null;if(s.session!==active||!e.changedTouches.length)return;const dx=e.changedTouches[0].clientX-s.x,dy=e.changedTouches[0].clientY-s.y;if(Math.abs(dx)>35&&Math.abs(dx)>Math.abs(dy)*1.5){suppressTap=true;setTimeout(()=>{suppressTap=false;},400);cycle(active,s.r,dx<0?1:-1);}},{passive:true});
document.addEventListener('touchcancel',()=>{swipe=null;},{passive:true});
if(state.page==='detail'&&state.detailTab==='matches'){const anchor=state.items.find(g=>g.item_code===state.selected);if(anchor)window.mountDetailOutfits(anchor);}
})();