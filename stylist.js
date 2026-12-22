/* Integrated stylist: uses Builder state.items / state.pairs, not demo approvals. */
(()=>{
let locationTimer;
let locationRequestId=0;
let locationMode='auto';
const WORK_ADDRESS_KEY='wardrobe-work-address';
const DEFAULT_WORK_ADDRESS='100 Results Wy, Marlborough, MA 01752';
const workAddress=()=>{try{return localStorage.getItem(WORK_ADDRESS_KEY)?.trim()||DEFAULT_WORK_ADDRESS}catch(e){return DEFAULT_WORK_ADDRESS}};
const workSelected=()=>ST.activities.some(a=>a.type==='Work');
const TYPES=WARDROBE_OCCASIONS;
const SHORTS_MIN_F=60;
const SHORT_SLEEVE_MIN_F=40;
const SLEEVELESS_MIN_F=50;
const PANTS_TIGHTS_BELOW_F=30;
const RAIN_MIST_MAX_MM_H=0.2;
window.wardrobeStylistRules={openToeMin:60,shortsMin:SHORTS_MIN_F,shortSleeveMin:SHORT_SLEEVE_MIN_F,sleevelessMin:SLEEVELESS_MIN_F,pantsTightsBelow:PANTS_TIGHTS_BELOW_F,scarfBelow:60,glovesBelow:50,hatBelow:20,target:77,tolerance:2.2,rainMistMaxMm:RAIN_MIST_MAX_MM_H};
const COMFORT_TARGET=window.wardrobeStylistRules.target;
const HOT_THRESHOLD=72;
const HOT_MAX_WARMTH=5;
// Use the lightweight exception only when even the coldest scheduled hour is hot.
function temperatureError(temp,totalWarmth){return temp>=HOT_THRESHOLD?Math.max(0,totalWarmth-HOT_MAX_WARMTH):Math.abs(temp+totalWarmth-COMFORT_TARGET);}
function temperatureAllowed(temp,totalWarmth){return temp>=HOT_THRESHOLD?totalWarmth<=HOT_MAX_WARMTH+1e-8:temperatureError(temp,totalWarmth)<=comfortTolerance();}
const ACTIVITY_DEFAULT_TIMES={
 Work:[9,17],Daily:[9,17],Date:[9,17],Business:[9,17],
 Home:[18,24],Party:[20,24],Dressy:[20,24],
 Sport:[9,20],Specialty:[9,21]
};
const INSIDE_KEY='wardrobe-stylist-inside-only';
let insidePreferences={};
try{insidePreferences=JSON.parse(localStorage.getItem(INSIDE_KEY)||'{}')||{}}catch(e){}
let packingValidation=false;
const insideOnly=a=>packingValidation?(typeof a.insideOnly==='boolean'?a.insideOnly:a.type==='Home'):(typeof insidePreferences[a.type]==='boolean'?insidePreferences[a.type]:a.type==='Home');
function setInsideOnly(type,value){insidePreferences[type]=value;try{localStorage.setItem(INSIDE_KEY,JSON.stringify(insidePreferences))}catch(e){}}
const todayStartHour=()=>new Date().getHours();
function applyTodayStart(a){
 if(a.timeCustomized)return;
 const [start,end]=ACTIVITY_DEFAULT_TIMES[a.type]||[9,17];
 const h=todayStartHour();
 // Only trim the elapsed portion of an activity while it is still underway.
 // Once its default end has passed (or on another date), retain the original schedule.
 a.start=ST.date===iso()&&h>=start&&h<end?h:start;
 a.end=end;
}
const defaultActivity=(type='Daily')=>{const [start,end]=ACTIVITY_DEFAULT_TIMES[type]||[9,17];return {type,start,end,timeCustomized:false};};
const VIBES=['Casual','Minimal','Polished','Sporty','Romantic','Edgy'];
const iso=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const defaultDate=()=>{const d=new Date();if(d.getHours()>=21)d.setDate(d.getDate()+1);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')};
const dateLabel=v=>{const d=new Date();d.setDate(d.getDate()+1);const tomorrow=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');return v===iso()?'Today':v===tomorrow?'Tomorrow':new Date(v+'T12:00:00').toLocaleDateString(undefined,{month:'short',day:'numeric'})};
let currentOutfitCodes=[],currentTravelSlots=[],travelContext=null,travelSource='',normalSession=null;
function comfortTolerance(){return requirements().length?4.4:travelSource?2.2:window.wardrobeStylistRules.tolerance;}
// Northern Hemisphere astronomical season boundaries (calendar-day approximation).
function outfitSeason(date){
 const day=Number(date.slice(5,7))*100+Number(date.slice(8,10));
 return day>=1221||day<320?'Winter':day<621?'Spring':day<922?'Summer':'Fall';
}
function hasOutfitSeason(garment,season){return (Array.isArray(garment.seasons)?garment.seasons:String(garment.seasons||'').split(',')).some(v=>String(v).trim().toLowerCase()===season.toLowerCase());}
// Seasonal tags restrict outdoor schedules only; mixed schedules retain them.
const seasonEligible=(garment,season=outfitSeason(ST.date))=>ST.activities.length>0&&ST.activities.every(insideOnly)||hasOutfitSeason(garment,season);
const sourceItems=()=>{
 const season=outfitSeason(ST.date);
 const codes=travelSource?new Set(window.travelCodes?.(travelSource)||[]):null;
 return state.items.filter(g=>!window.isWardrobeArchived?.(g)&&(!codes||codes.has(g.item_code))&&(seasonEligible(g,season)||mandatoryCandidate(g)));
};
const excludedItemCodes=new Set();
const excludedLayerPairs=new Set(); // Session-only, never persisted.
let detailTapTimer=null,detailTapCode=null;
function excludedItems(){return [...excludedItemCodes].map(code=>state.items.find(g=>g.item_code===code)).filter(Boolean)}
const ST={date:defaultDate(),dateManual:false,location:'',lat:null,lon:null,weather:null,weatherKey:'',weatherMessage:'Choose a location to retrieve a forecast.',activities:[defaultActivity('Daily')],vibe:'Casual',cluster:0,variant:0,requesting:false,geolocationTried:false};
const MUST_KEY='wardrobe-stylist-must-schedule';
try{const saved=JSON.parse(localStorage.getItem(MUST_KEY)||'null');if(saved?.date===ST.date&&Array.isArray(saved.activities)&&saved.activities.length)ST.activities=saved.activities;}catch(e){}
function requirements(){return ST.activities.flatMap(a=>a.mustInclude||[]);}
function saveMustSchedule(){if(!travelContext)try{localStorage.setItem(MUST_KEY,JSON.stringify({date:ST.date,activities:ST.activities}));}catch(e){}}
function requirementMatch(g,r){
 if(!g)return false;
 if(r.code)return g.item_code===r.code;
 const match=(field,v)=>['category','subcategory'].includes(field)?g[field]===v:field==='color'?(()=>{const first=(Array.isArray(g.colors)?g.colors:String(g.colors||'').split(','))[0];return !!first&&(canonicalColor(first)===v||String(first).trim().toLowerCase()===String(v).toLowerCase());})():filterMatch(g,field,v);
 const entries=Object.entries(r.filters||{}).filter(([f,v])=>v.length);
 const hierarchy=entries.filter(([f])=>['category','subcategory'].includes(f));
 const groups=entries.filter(([f])=>!['category','subcategory'].includes(f)).map(([f,v])=>r.within?.[f]==='AND'?v.every(x=>match(f,x)):v.some(x=>match(f,x)));
 return hierarchy.every(([f,v])=>v.some(x=>match(f,x)))&&Object.entries(r.excluded||{}).every(([f,v])=>v.every(x=>!match(f,x)))&&(!groups.length||(r.between==='OR'?groups.some(Boolean):groups.every(Boolean)))&&(r.min==null||warmth(g)>=r.min)&&(r.max==null||warmth(g)<=r.max);
}
function actualItems(items){return items.flatMap(g=>g.layerBase?[g.layerBase,g.layerOuter]:[g]);}
function mandatoryCandidate(g){return requirements().some(r=>requirementMatch(g,r));}
function meetsRequirements(items){const real=actualItems(items);return requirements().every(r=>real.some(g=>requirementMatch(g,r)))&&real.every(g=>!(!seasonEligible(g)||ST.activities.some(a=>!hasOccasion(g,a.type)))||mandatoryCandidate(g));}
function mustLabel(r){return r.code?(state.items.find(g=>g.item_code===r.code)?.name||r.code):[...Object.entries(r.filters||{}).flatMap(([k,v])=>v.length?[v.join(r.within?.[k]==='AND'?' AND ':' OR ')]:[]),...Object.entries(r.excluded||{}).flatMap(([k,v])=>v.map(x=>'NOT '+x)),...(r.min!=null||r.max!=null?['Warmth '+(r.min??'any')+'–'+(r.max??'any')+'°F']:[])].join(r.between==='OR'?' · OR · ':' · ');}
function mustControls(a,i){if(!a.mustInclude?.length)return '';return '<div style="grid-column:1/-1;display:flex;align-items:center;gap:6px;flex-wrap:wrap">'+ (a.mustInclude||[]).map((r,j)=>'<button type="button" class="tiny" data-st="must-remove" data-index="'+i+'" data-requirement="'+j+'" aria-label="Remove '+E(mustLabel(r))+'">'+E(mustLabel(r))+' ×</button>').join('')+'</div>';}
function openMustPicker(index){
 let activity=ST.activities[index??0];if(!activity)return;
 const dialog=document.createElement('dialog');dialog.style.cssText='width:min(96vw,650px);max-height:88dvh;border:1px solid #ddd;border-radius:14px;padding:14px;background:white;color:#222;overflow:auto';
 const fields=[['color','Dominant color'],...filterSections.filter(([f])=>f!=='color')];let category='All',subcategory='All',between='AND';const included={},excluded={},within={};
 const items=state.items.filter(g=>!window.isWardrobeArchived?.(g));
 dialog.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center"><h2>Must include</h2><button type="button" data-close>×</button></div><p class="small">Tap an exact item, or select filters and require any one matching item.</p>'+(index==null&&ST.activities.length>1?'<label style="display:block;margin-bottom:8px">Activity <select data-activity>'+ST.activities.map((a,i)=>'<option value="'+i+'">'+E(a.type)+' · '+time(a.start)+'–'+time(a.end)+'</option>').join('')+'</select></label>':'')+'<div data-filter-groups></div><div style="clear:both;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:12px;border-top:1px solid #eee;padding-top:12px"><label style="font-size:12px">Min warmth (°F)<input type="number" step="0.5" data-min style="width:100%"></label><label style="font-size:12px">Max warmth (°F)<input type="number" step="0.5" data-max style="width:100%"></label></div><button type="button" data-filter-confirm class="primary" style="display:block;margin:16px 0;width:100%;min-height:44px;font-size:16px">Apply</button><div style="border-top:1px solid #ddd;margin:16px 0 12px"></div><div class="catbar" data-categories></div><div class="subbar" data-subcategories></div><div data-list class="grid wardrobe-grid"></div>';
 const read=()=>({filters:{...Object.fromEntries(Object.entries(included).filter(([f,v])=>v.length).map(([f,v])=>[f,[...v]])),...(category!=='All'?{category:[category]}:{}),...(subcategory!=='All'?{subcategory:[subcategory]}:{})},excluded:Object.fromEntries(Object.entries(excluded).filter(([f,v])=>v.length).map(([f,v])=>[f,[...v]])),within:{...within},between,min:dialog.querySelector('[data-min]').value===''?null:Number(dialog.querySelector('[data-min]').value),max:dialog.querySelector('[data-max]').value===''?null:Number(dialog.querySelector('[data-max]').value)});
 const expanded=new Set(['color']);
 const logic=(f,v)=>'<button type="button" class="filter-logic-btn '+((f==='between'?between:within[f]||'OR')===v?'active':'')+'" data-must-logic="'+E(f)+'" data-mode="'+v+'">'+v+'</button>';
 const toggle=f=>'<div class="filter-logic-toggle">'+logic(f,'AND')+logic(f,'OR')+'</div>';
 const paintGroups=()=>{dialog.querySelector('[data-filter-groups]').innerHTML='<div class="filter-logic-summary" style="padding:8px 0"><span>Combine filters</span>'+toggle('between')+'<small>Tap a value: include → NOT → clear.</small></div>'+fields.map(([f,label])=>'<section class="filter-section"><button type="button" class="filter-section-title" data-must-expand="'+E(f)+'" aria-expanded="'+expanded.has(f)+'"><span>'+E(label)+'</span><span>'+(expanded.has(f)?'⌃':'⌄')+'</span></button>'+(expanded.has(f)?'<div class="filter-section-content">'+(f==='flagged'?'':'<div class="filter-logic-row"><span>Include values</span>'+toggle(f)+'</div>')+'<div class="filter-chip-wrap">'+(f==='color'?COLOR_ORDER:filterOptions(f)).map(v=>{const yes=(included[f]||[]).includes(v),no=(excluded[f]||[]).includes(v);return '<button type="button" data-must-field="'+E(f)+'" data-value="'+E(v)+'" title="'+E(v)+'" aria-label="'+E(v+(no?' excluded':yes?' included':''))+'" aria-pressed="'+(yes||no)+'" class="filter-chip '+(no?'excluded':yes?'selected':'')+'" '+(f==='color'?'style="padding:0;width:32px;height:32px;min-height:32px;justify-content:center;background:'+E(colorCss(v))+';outline:'+(yes?'2px solid #222':no?'2px solid #a84a4a':'none')+';outline-offset:2px"':'')+'>'+(no?'<span class="filter-not" style="'+(f==='color'?'background:white;color:#8d2525;padding:2px':'')+'">NOT</span>':'')+(f==='color'?(yes?'✓':''):E(v))+'</button>';}).join('')+'</div></div>':'')+'</section>').join('');};
 const paint=()=>{const r=read();const tabs=(values,selected,attr)=>values.map(v=>'<button type="button" class="'+(v===selected?'active':'')+'" '+attr+'="'+E(v)+'">'+E(v==='Other'?'Accessories':v)+'</button>').join('');dialog.querySelector('[data-categories]').innerHTML=tabs(types(),category,'data-must-cat');dialog.querySelector('[data-subcategories]').innerHTML=tabs(['All',...(WARDROBE_CATEGORIES[category]||[])],subcategory,'data-must-sub');paintGroups();dialog.querySelector('[data-filter-confirm]').disabled=(!Object.keys(r.filters).length&&!Object.keys(r.excluded).length&&r.min==null&&r.max==null)||(r.min!=null&&r.max!=null&&r.min>r.max);dialog.querySelector('[data-list]').innerHTML=items.filter(g=>requirementMatch(g,r)).sort((a,b)=>Object.keys(WARDROBE_CATEGORIES).indexOf(a.category)-Object.keys(WARDROBE_CATEGORIES).indexOf(b.category)||(WARDROBE_CATEGORIES[a.category]||[]).indexOf(a.subcategory)-(WARDROBE_CATEGORIES[b.category]||[]).indexOf(b.subcategory)||wardrobeColorRank(a.colors?.[0])-wardrobeColorRank(b.colors?.[0])||String(a.name).localeCompare(String(b.name))).map(g=>'<button type="button" class="tile" data-pick="'+E(g.item_code)+'"><figure><img loading="lazy" src="'+E(getimage(g))+'" alt="'+E(g.name)+'"></figure><div>'+E(g.name)+'</div></button>').join('')||'<p>No matching items.</p>';};
 const commit=r=>{activity=ST.activities[Number(dialog.querySelector('[data-activity]')?.value??index??0)];if(!activity)return;(activity.mustInclude??=[]).push(r);dialog.close();saveMustSchedule();clearAllLocks();schedule();results();};
 dialog.addEventListener('input',paint);dialog.addEventListener('change',paint);
 dialog.addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.hasAttribute('data-must-cat')){category=b.dataset.mustCat;subcategory='All';paint();}else if(b.hasAttribute('data-must-sub')){subcategory=b.dataset.mustSub;paint();}else if(b.hasAttribute('data-must-expand')){const f=b.dataset.mustExpand;expanded.has(f)?expanded.delete(f):expanded.add(f);paint();}else if(b.hasAttribute('data-must-logic')){const f=b.dataset.mustLogic;if(f==='between')between=b.dataset.mode;else within[f]=b.dataset.mode;paint();}else if(b.hasAttribute('data-must-field')){const f=b.dataset.mustField,v=b.dataset.value,y=included[f]??=[],n=excluded[f]??=[];if(y.includes(v)){y.splice(y.indexOf(v),1);n.push(v);}else if(n.includes(v))n.splice(n.indexOf(v),1);else y.push(v);paint();}else if(b.hasAttribute('data-close'))dialog.close();else if(b.hasAttribute('data-filter-confirm')&&!b.disabled)commit(read());else if(b.dataset.pick)commit({code:b.dataset.pick});});
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});document.body.append(dialog);paint();dialog.showModal();
}
const E=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const byid=id=>document.getElementById(id);
const time=h=>h===24?'12 AM':`${h%12||12} ${h<12?'AM':'PM'}`;
const pair=(a,b)=>state.pairs[[a.item_code,b.item_code].sort().join('::')]===true;
const getimage=x=>typeof image==='function'?image(x):x.image_path||'';
const options=(selected,values)=>values.map(v=>`<option value="${E(v)}" ${String(v)===String(selected)?'selected':''}>${E(v)}</option>`).join('');
function body(){
  return `<section class="stylist"><div class="layout"><div>
  <section class="panel-s"><div class="line-s"><h2>Location & forecast</h2></div>${travelContext?' <button type="button" data-st="travel-back">Back to trip</button>':""}
  <div class="location-input"><input id="st-location" ${travelContext?"readonly":""} autocomplete="off" aria-label="Search location" aria-controls="st-location-results" aria-expanded="false" placeholder="Search city" value="${E(ST.location)}"><label class="date-wrap-s"><span id="st-date-label">${E(dateLabel(ST.date))}</span><input id="st-date" ${travelContext?"disabled":""} aria-label="Outfit date" type="date" value="${E(ST.date)}"></label></div>
  <div id="st-location-results" hidden style="border:1px solid #ddd;border-radius:8px;background:white;max-height:240px;overflow:auto;margin:0 0 8px"></div>${travelContext?"":'<button type="button" class="tiny" data-st="detect" style="margin:0 0 8px;font-size:12px">Use current location</button>'}<div class="small" id="st-weather-msg" role="status" style="display:none"></div><div id="st-forecast" class="forecast-s"></div></section>
  <section class="panel-s"><h2>Schedule</h2><div style="margin:4px 0 10px"><select id="st-travel-source" aria-label="Wardrobe source" style="width:100%;max-width:100%;padding:8px;border:1px solid #ddd;border-radius:8px;font-size:12px;background:white"><option value="">Full wardrobe</option>${(window.travelTrips?.()||[]).map(t=>`<option value="${E(t.id)}" ${travelSource===t.id?"selected":""}>${E(t.name)}</option>`).join("")}</select></div><div id="st-activities"></div><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px"><button type="button" class="tiny" style="width:100%;height:36px;margin:0;box-sizing:border-box" data-st="add">+ Add activity</button><button type="button" class="tiny" style="width:100%;height:36px;margin:0;box-sizing:border-box" data-st="must-add">+ Must include</button></div><div id="st-must-controls" style="margin-top:6px"></div></section>

  </div><div><section class="panel-s"><div class="line-s"><h2>Outfit recommendation</h2><div class="outfit-actions-s"><span class="small" id="st-count"></span><button type="button" class="random-outfit-s" data-st="clear-locks" aria-label="Unlock all selected garments">Clear locks</button><button type="button" class="random-outfit-s" data-st="random-anchor" aria-label="Choose a random eligible garment as anchor">Random</button></div></div><div id="st-rain-notice" role="status" aria-live="polite" style="display:none;margin:11px 0;padding:11px 13px;border:1px solid #d5e2ed;border-radius:10px;background:#f0f5fa;color:#314a64;font-size:13px;font-weight:600">Bring an umbrella!</div><div id="st-outfit"></div></section></div></div></section>`;
}
function weatherTheme(w){if(!w)return 'neutral';if([95,96,99].includes(w.code))return 'storm';if(w.snow>0||[71,73,75,77,85,86].includes(w.code))return 'snow';if([51,53,55,61,63,65,80,81,82].includes(w.code)||w.rain>=70)return 'rain';if([0,1].includes(w.code))return 'sunny';if(w.code===2)return 'partly';return 'cloudy'}
function weatherSymbol(w,h){const theme=weatherTheme(w);if(theme==='storm')return '⛈';if(theme==='snow')return '❄';if(theme==='rain')return '☂';if(theme==='cloudy')return '☁';if(theme==='partly')return '⛅';return h<6||h>=20?'☾':'☀'}
function forecast(){
 const slot=byid('st-forecast');if(!slot)return;
 if(!ST.weather){slot.innerHTML='';}
 else{
  const points=ST.weather.map((w,h)=>w&&Number.isFinite(Number(w.temp))?{h,temp:Number(w.temp),w}:null).filter(Boolean);
  if(!points.length){slot.innerHTML='';}
  else{
   const low=points.reduce((a,b)=>b.temp<a.temp?b:a),high=points.reduce((a,b)=>b.temp>a.temp?b:a);
   const actual=ST.weather.map((w,h)=>({h,temp:w?.actualTemp})).filter(p=>Number.isFinite(p.temp));
   const W=670,H=345,L=34,R=49,T=50,B=48, ymin=Math.floor((Math.min(low.temp,...actual.map(p=>p.temp))-6)/5)*5,ymax=Math.ceil((Math.max(high.temp,...actual.map(p=>p.temp))+6)/5)*5;
   const x=h=>L+h/23*(W-L-R),y=t=>T+(ymax-t)/(ymax-ymin)*(H-T-B);
   const coords=points.map(p=>[x(p.h),y(p.temp)]);
   const line=coords.map((p,i)=>(i?'L':'M')+p[0].toFixed(1)+' '+p[1].toFixed(1)).join(' ');
   const actualLine=actual.map((p,i)=>(i&&p.h===actual[i-1].h+1?'L':'M')+x(p.h).toFixed(1)+' '+y(p.temp).toFixed(1)).join(' ');
   const area=line+' L '+coords[coords.length-1][0].toFixed(1)+' '+(H-B)+' L '+coords[0][0].toFixed(1)+' '+(H-B)+' Z';
   const ticks=[0,6,12,18,23];
   const guide=Array.from({length:9},(_,i)=>i).map(i=>{let t=ymin+i*(ymax-ymin)/8;return '<line x1="'+L+'" y1="'+y(t)+'" x2="'+(W-R)+'" y2="'+y(t)+'" stroke="#dce5e9" stroke-width="1.1"/><text x="'+(W-5)+'" y="'+(y(t)+4)+'" fill="#858e99" text-anchor="end" font-size="15">'+Math.round(t)+'°</text>'}).join('');
   const icons=[0,3,6,9,12,15,18,21,23].map(h=>{const p=points.find(q=>q.h===h);return p?'<text x="'+x(h)+'" y="24" text-anchor="middle" font-size="24" fill="#4b647d">'+weatherSymbol(p.w,h)+'</text>':''}).join('');
   const marks=ticks.map(h=>'<text x="'+x(h)+'" y="'+(H-17)+'" text-anchor="middle" font-size="16" fill="#78818a">'+(h===0?'12 AM':h===23?'11 PM':time(h))+'</text>').join('');
   const extrema=[low,high].filter((p,i,a)=>i===0||p.h!==a[0].h).map(p=>{const xx=x(p.h),yy=y(p.temp),isHigh=p===high;const ly=yy<83?yy+28:yy-19,color=isHigh?'#9b7300':'#147b9e';return '<circle cx="'+xx+'" cy="'+yy+'" r="5.5" fill="#fff" stroke="'+(isHigh?'#d5a82b':'#53adc7')+'" stroke-width="3"/><text x="'+xx+'" y="'+ly+'" text-anchor="middle" font-weight="700" font-size="21" fill="'+color+'">'+Math.round(p.temp)+'°</text>'}).join('');
   // Each activity boundary follows the same start/end times as the schedule sliders.
   const boundaries=ST.activities.flatMap((a,i)=>[{h:a.start,kind:'Start',i},{h:a.end,kind:'End',i}]).filter(b=>Number.isFinite(b.h));
   const scheduleMarkers=boundaries.map((b,k)=>{const xx=x(Math.min(23,b.h)),w=ST.weather?.[Math.min(23,b.h)],temp=w&&Number.isFinite(Number(w.temp))?Number(w.temp):null;
     const yy=temp===null?null:y(temp),labelY=yy===null?null:(yy<83?yy+29:yy-19);
     return '<line x1="'+xx+'" x2="'+xx+'" y1="'+T+'" y2="'+(H-B)+'" stroke="#171717" stroke-width="1.5" stroke-dasharray="4 3"/>'+
       (yy===null?'':'<circle cx="'+xx+'" cy="'+yy+'" r="5.5" fill="#171717" stroke="white" stroke-width="2"/><text x="'+xx+'" y="'+labelY+'" text-anchor="middle" font-size="21" font-weight="700" fill="#171717">'+Math.round(temp)+'°</text>');
   }).join('');
   slot.innerHTML='<div class="small" style="padding:0 4px 4px;color:#777">Feels like (°F) · includes sun, wind & humidity</div><div class="weather-graph-s"><svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Hourly feels-like temperature from midnight to 11 PM, low '+Math.round(low.temp)+' degrees at '+time(low.h)+', high '+Math.round(high.temp)+' degrees at '+time(high.h)+'"><defs><linearGradient id="st-area-grad" x1="0" y1="0" x2="0" y2="1"><stop stop-color="#ffe5a0" stop-opacity=".65"/><stop offset="1" stop-color="#9adce5" stop-opacity=".12"/></linearGradient><linearGradient id="st-line-grad" x1="0" y1="0" x2="1" y2="0"><stop stop-color="#50bad1"/><stop offset=".55" stop-color="#e3bb40"/><stop offset="1" stop-color="#65c0bb"/></linearGradient></defs>'+guide+icons+'<path d="'+area+'" fill="url(#st-area-grad)"/>'+(actualLine?'<path d="'+actualLine+'" stroke="#999" stroke-opacity=".45" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" fill="none"><title>Air temperature (°F)</title></path>':'')+'<path d="'+line+'" stroke="url(#st-line-grad)" stroke-width="4" stroke-linejoin="round" stroke-linecap="round" fill="none"/>'+scheduleMarkers+extrema+marks+'</svg></div>';
  }
 }
 const msg=byid('st-weather-msg');if(msg){msg.textContent=ST.weatherMessage;msg.style.display=(!travelContext&&ST.weather)||!ST.weatherMessage?'none':'block';}
}
// Walking estimates for a 5'4"-5'5" adult at a normal pace.
// Store shoe requirements in actual steps; mile/minute inputs are approximate.
const WALK_STEPS_PER_MILE=2300,WALK_STEPS_PER_MINUTE=100;
function walkingSteps(a){
 if(a.walkingSteps!==undefined&&a.walkingSteps!==null&&a.walkingSteps!=='')return Math.max(0,Number(a.walkingSteps)||0);
 // Migrate the older "thousands of steps" activity field without changing its meaning.
 if(a.walkingThousands!==undefined&&a.walkingThousands!==null&&a.walkingThousands!==''){
  a.walkingSteps=Math.max(0,Math.round((Number(a.walkingThousands)||0)*1000));
  delete a.walkingThousands;return a.walkingSteps;
 }
 return 0;
}
function walkingUnitsValue(steps,unit){
 if(!steps)return '';
 if(unit==='miles')return String(Math.round(steps/WALK_STEPS_PER_MILE*100)/100);
 if(unit==='minutes')return String(Math.round(steps/WALK_STEPS_PER_MINUTE*10)/10);
 return String(Math.round(steps));
}
function schedule(){const slot=byid('st-activities');if(!slot)return;const expanded=new Set([...slot.querySelectorAll('details[data-st-options][open]')].map(el=>ST.activities[Number(el.dataset.stOptions)]).filter(Boolean));ST.activities.forEach(applyTodayStart);saveMustSchedule();slot.innerHTML=ST.activities.map((a,i)=>{
 const steps=walkingSteps(a),unit=['steps','miles','minutes'].includes(a.walkingUnit)?a.walkingUnit:'steps';
 return `<div class="activity-s"><select aria-label="Activity ${i+1}" data-st-activity="${i}" data-key="type">${options(a.type,TYPES)}</select><div class="time-slider-s"><div class="range-labels-s"><span data-time="start">${time(a.start)}</span><span data-time="end">${time(a.end)}</span></div><div class="time-range-track" data-time-range="${i}" style="--start:${a.start/24*100}%;--end:${a.end/24*100}%"><div class="time-range-fill"></div><button type="button" class="time-range-handle start" data-range-handle="start" role="slider" aria-label="Start time" aria-valuemin="0" aria-valuemax="${a.end-1}" aria-valuenow="${a.start}" aria-valuetext="${time(a.start)}" style="left:${a.start/24*100}%"></button><button type="button" class="time-range-handle end" data-range-handle="end" role="slider" aria-label="End time" aria-valuemin="${a.start+1}" aria-valuemax="24" aria-valuenow="${a.end}" aria-valuetext="${time(a.end)}" style="left:${a.end/24*100}%"></button></div></div><details class="walking-steps-s" data-st-options="${i}" ${expanded.has(a)?'open':''} style="grid-column:1/-1;margin:3px 0 6px"><summary style="cursor:pointer;font-size:12px;color:#777">Options<span data-walk-summary="${i}">${steps?' · '+steps.toLocaleString()+' steps':''}</span>${insideOnly(a)?' · Primarily inside':''}</summary><div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:9px;font-size:12px"><span>Walking distance</span><div style="display:flex;align-items:center;gap:6px"><input aria-label="Walking distance for activity ${i+1}" type="number" min="0" step="${unit==='miles'?'any':'1'}" data-st-walking="${i}" value="${E(walkingUnitsValue(steps,unit))}" placeholder="Any" style="width:80px;min-width:0;padding:6px;border:1px solid #ddd;border-radius:8px"><select aria-label="Walking distance unit for activity ${i+1}" data-st-walk-unit="${i}" style="width:85px;padding:6px;border:1px solid #ddd;border-radius:8px">${options(unit,['steps','miles','minutes'])}</select></div></div><label style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px;font-size:12px;margin:8px 0 2px">Setting <select aria-label="Setting for activity ${i+1}" data-st-inside="${i}" style="width:171px;max-width:100%;padding:6px;border:1px solid #ddd;border-radius:8px"><option value="off" ${insideOnly(a)?'':'selected'}>Primarily outside</option><option value="on" ${insideOnly(a)?'selected':''}>Primarily inside</option></select></label></details><button class="tiny remove-s" data-st="remove" data-index="${i}" aria-label="Remove activity">×</button></div>`;
 }).join('');const mustSlot=byid('st-must-controls');if(mustSlot)mustSlot.innerHTML=ST.activities.map(mustControls).join('');}
function setWalkingInput(el){
 const i=Number(el.dataset.stWalking),a=ST.activities[i];if(!a)return;
 const raw=el.value.trim(),v=Number(raw),unit=a.walkingUnit||'steps';
 a.walkingSteps=raw!==''&&Number.isFinite(v)&&v>=0?Math.round(v*(unit==='miles'?WALK_STEPS_PER_MILE:unit==='minutes'?WALK_STEPS_PER_MINUTE:1)):0;
 delete a.walkingThousands;
 const steps=a.walkingSteps,summary=byid('st-activities')?.querySelector('[data-walk-summary="'+i+'"]');
 if(summary)summary.textContent=steps?' · '+steps.toLocaleString()+' steps':'';
 results();
}

function paintTimeRange(i){const bar=document.querySelector('[data-time-range="'+i+'"]');const a=ST.activities[i];if(!bar||!a)return;bar.style.setProperty('--start',a.start/24*100+'%');bar.style.setProperty('--end',a.end/24*100+'%');const row=bar.closest('.activity-s');row.querySelector('[data-time="start"]').textContent=time(a.start);row.querySelector('[data-time="end"]').textContent=time(a.end);for(const key of ['start','end']){const h=bar.querySelector('[data-range-handle="'+key+'"]');h.style.left=a[key]/24*100+'%';h.setAttribute('aria-valuenow',a[key]);h.setAttribute('aria-valuetext',time(a[key]));h.setAttribute('aria-valuemin',key==='start'?0:a.start+1);h.setAttribute('aria-valuemax',key==='start'?a.end-1:24)}}
function moveTimeHandle(i,key,value){const a=ST.activities[i];if(!a)return;const h=Math.round(Math.max(0,Math.min(24,value)));const next=key==='start'?Math.min(h,a.end-1):Math.max(h,a.start+1);if(next!==a[key]){a[key]=next;a.timeCustomized=true;}paintTimeRange(i);forecast();}
let activeTimeDrag=null;
document.addEventListener('pointerdown',e=>{if(state.page!=='stylist')return;const bar=e.target.closest('[data-time-range]');if(!bar)return;const i=Number(bar.dataset.timeRange),a=ST.activities[i],rect=bar.getBoundingClientRect();if(!a||!rect.width)return;const h=Math.max(0,Math.min(24,(e.clientX-rect.left)/rect.width*24));const explicit=e.target.closest('[data-range-handle]')?.dataset.rangeHandle;const key=explicit||(Math.abs(h-a.start)<=Math.abs(h-a.end)?'start':'end');activeTimeDrag={id:e.pointerId,i,key,bar};bar.setPointerCapture(e.pointerId);moveTimeHandle(i,key,h);e.preventDefault()});
document.addEventListener('pointermove',e=>{const d=activeTimeDrag;if(!d||e.pointerId!==d.id)return;const rect=d.bar.getBoundingClientRect();if(rect.width)moveTimeHandle(d.i,d.key,(e.clientX-rect.left)/rect.width*24)});
function finishTimeDrag(e){if(!activeTimeDrag||e.pointerId!==activeTimeDrag.id)return;const d=activeTimeDrag;activeTimeDrag=null;if(d.bar.hasPointerCapture(e.pointerId))d.bar.releasePointerCapture(e.pointerId);results();}
document.addEventListener('pointerup',finishTimeDrag);document.addEventListener('pointercancel',finishTimeDrag);
document.addEventListener('keydown',e=>{const h=e.target.closest('[data-range-handle]');if(state.page!=='stylist'||!h||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;const bar=h.closest('[data-time-range]'),i=Number(bar.dataset.timeRange),k=h.dataset.rangeHandle,a=ST.activities[i];let n=a[k];if(e.key==='ArrowLeft')n--;if(e.key==='ArrowRight')n++;if(e.key==='Home')n=k==='start'?0:a.start+1;if(e.key==='End')n=k==='start'?a.end-1:24;moveTimeHandle(i,k,n);results();e.preventDefault()});

function group(name){const n=String(name||'').toLowerCase();if(n==='tops'||n==='top')return 'top';if(['pants','skirts','shorts','bottoms'].includes(n))return 'bottom';if(['shoes','footwear'].includes(n))return 'shoe';if(['outerwear','jackets','coats'].includes(n))return 'outer';if(n==='dresses')return 'dress';if(n==='bags')return 'bag';return null}
function accessoryRole(g){if(g.category!=='Other')return null;return ({Hats:'hat',Scarves:'scarf',Gloves:'gloves',Belts:'belt',Tights:'tights',Jewelry:'jewelry','Hair accessories':'hair'})[g.subcategory]||null}
function roleOf(g){return accessoryRole(g)||group(g.category)}
// Tops have structured sleeve categories; dresses only have occasion subcategories.
// For dresses, use explicit sleeve descriptions in the name (never guess from warmth).
function minimumSleeveTemperature(g){
 const role=roleOf(g),sub=String(g.subcategory||'').trim().toLowerCase();
 const name=String(g.name||'').toLowerCase().replace(/[‐‑–—-]/g,' ');
 if(role==='top'){
  if(sub==='tank top')return SLEEVELESS_MIN_F;
  if(sub==='t-shirt'||sub==='short sleeve shirt')return SHORT_SLEEVE_MIN_F;
 }
 if(role==='dress'){
  if(/\b(?:sleeveless|strapless|spaghetti straps?|halter(?: neck)?|tank dress)\b/.test(name))return SLEEVELESS_MIN_F;
  if(/\b(?:short sleeve(?:s|d)?|cap sleeve(?:s|d)?)\b/.test(name))return SHORT_SLEEVE_MIN_F;
 }
 return null;
}
// Permission is based on the same coldest scheduled temperature as outfit warmth.
function tightsLayerAllowed(garment,coldest){
 return garment?.category!=='Pants'||(Number.isFinite(coldest)&&coldest<PANTS_TIGHTS_BELOW_F);
}
function warmth(g){return g?.layerBase?warmth(g.layerBase)+warmth(g.layerOuter):estimatedClo(g)*25} // °F contribution is a heuristic, not a physical conversion
// Each garment contributes its full estimated warmth directly.
// Estimated comfort temperature = comfort target - sum(garment warmth).
// A coat may be worn or removed across scheduled hours; no fractional
// insulation, fixed baseline subtraction, or temperature-dependent bonus.
function effectiveWarmth(raw){return raw}
function comfortError(temp,baseWarmth,extraWarmth=0,coatWarmth=0){
 const without=Math.abs(temp+baseWarmth+extraWarmth-COMFORT_TARGET);
 const withCoat=coatWarmth>0?Math.abs(temp+baseWarmth+extraWarmth+coatWarmth-COMFORT_TARGET):Infinity;
 return Math.min(without,withCoat);
}
// Evaluate removable layers separately at each scheduled hour.
// Scarves, hats and gloves may only be worn while the jacket is worn.
// Every displayed garment is available for warmth when needed, but need not
// stay on indoors or during a warmer part of the same schedule.
function layeredComfortError(temp,base,coat=null,scarf=null,gloves=null,hat=null,removable=0){
 if(removable)return Math.min(layeredComfortError(temp,base,coat,scarf,gloves,hat,0),layeredComfortError(temp,base-removable,coat,scarf,gloves,hat,0));
 let best=Math.abs(temp+base-COMFORT_TARGET);
 if(coat){
  const coatBase=base+warmth(coat);
  const extras=[scarf,gloves,hat].filter(Boolean);
  for(let mask=0;mask<(1<<extras.length);mask++){
   let added=0;
   for(let i=0;i<extras.length;i++)if(mask&(1<<i))added+=warmth(extras[i]);
   // An open jacket retains 80% of its estimated warmth.
   best=Math.min(best,Math.abs(temp+coatBase+added-COMFORT_TARGET),Math.abs(temp+base+0.8*warmth(coat)+added-COMFORT_TARGET));
  }
 }
 return best;
}
function scheduleHours(){const out=new Set();for(const a of ST.activities)for(let h=a.start;h<a.end;h++)out.add(h);return [...out].sort((a,b)=>a-b)}
// Shared by Stylist and saved travel outfits: use only scheduled hours.
function temperaturesForActivities(date,activities,weather){
 const indoorTemp=({Winter:65,Spring:70,Summer:75,Fall:70})[outfitSeason(date)];
 const indoors=a=>typeof a.insideOnly==='boolean'?a.insideOnly:a.type==='Home';
 return Array.from({length:24},(_,h)=>h).flatMap(h=>{
  const active=activities.filter(a=>h>=a.start&&h<a.end);
  return [...(active.some(indoors)?[indoorTemp]:[]),...(active.some(a=>!indoors(a))?[weather?.[h]?.temp]:[])];
 }).filter(Number.isFinite);
}
window.wardrobeScheduledTemperatures=temperaturesForActivities;
function scheduledTemperatures(){
 return temperaturesForActivities(ST.date,ST.activities.map(a=>({...a,insideOnly:insideOnly(a)})),ST.weather);
}
function outdoorScheduleHours(){return scheduleHours().filter(h=>ST.activities.some(a=>!insideOnly(a)&&h>=a.start&&h<a.end));}
// Weather codes 51 (slight drizzle) and 45/48 (fog) are allowed;
// moderate/dense drizzle, rain, freezing precipitation and storms are not.
function rainBeyondMist(w){
 if(!w)return false;
 const code=Number(w.code);
 if([53,55,56,57,61,63,65,66,67,80,81,82,95,96,99].includes(code))return true;
 // Hourly precipitation also includes snowfall water equivalent: don't infer rain from snow.
 if([71,73,75,77,85,86].includes(code)||Number(w.snow)>0)return false;
 return w.precipMm!=null&&Number.isFinite(Number(w.precipMm))&&Number(w.precipMm)>RAIN_MIST_MAX_MM_H;
}
function rainDuringOuting(){return outdoorScheduleHours().some(h=>rainBeyondMist(ST.weather?.[h]));}
function updateRainNotice(){
 const notice=byid('st-rain-notice');if(!notice)return;
 notice.style.display=rainDuringOuting()?'block':'none';
}
// Material restrictions apply only when rain heavier than mist is forecast.
// Keep the prior suede/nubuck restriction. Genuine fur is excluded in every
// category, but genuine leather is excluded only for jackets/outerwear.
// Leather shoes, bags, belts and other accessories remain eligible.
function rainSensitiveGarment(g){
 const materials=Array.isArray(g.materials)?g.materials:[g.materials||''];
 const name=String(g.name||'');
 const tags=Array.isArray(g.style_tags)?g.style_tags:[];
 const fauxPattern=/\b(faux|fake|vegan|synthetic|imitation|artificial|pu|polyurethane)\s*[- ]?\s*(leather|suede|nubuck|fur|shearling)\b|\b(pleather|leatherette)\b/gi;
 const genuineMaterialText=materials.map(m=>String(m).replace(fauxPattern,'')).join(' ');
 const descriptionText=[name,...tags].map(v=>String(v).replace(fauxPattern,'')).join(' ');
 const searchable=genuineMaterialText+' | '+descriptionText;
 const isFur=/\b(fur|shearling|mink)\b/i.test(searchable)||g.subcategory==='Fur coat';
 const isSuede=/\b(suede|nubuck)\b/i.test(searchable);
 const isLeather=/\bleather\b/i.test(searchable);
 return isFur||isSuede||(g.category==='Outerwear'&&isLeather);
}
// Require approval only for relationships that the trainer offers for evaluation.
// Use exactly the same trained relationship types as allPairs() in the
// compatibility trainer. A missing, excluded, or unreviewed trained pair is
// never an implicit approval.
const ROLE=(c,g)=>{const role=g?roleOf(g):c==='Tops'?'top':(['Pants','Skirts'].includes(c)?'bottom':c==='Shoes'?'shoe':c==='Outerwear'?'outer':c==='Bags'?'bag':c==='Dresses'?'dress':null);return role==='shoe'?'shoes':role;};
const TRAINABLE=new Set(['bottom|top','shoes|top','bottom|shoes','bottom|outer','outer|shoes','outer|top','dress|outer','dress|shoes','bag|top','bag|outer','bag|dress','bag|scarf','hat|outer','gloves|outer','gloves|top','hat|top','outer|scarf','scarf|top','dress|scarf','hat|scarf','gloves|scarf','gloves|hat','belt|bottom','belt|top','bottom|tights','dress|tights','shoes|tights','hair|top','jewelry|top','dress|jewelry']);
const trainedPairType=(a,b)=>pairTrainable(a,b);
function trainerEligible(a,b){return trainedPairType(a,b)&&homePairAllowed(a,b)&&sharedTrainableActivity(a,b)}
function validatedPair(a,b){const layeredDress=a?.layerBase?.category==='Dresses'?a:b?.layerBase?.category==='Dresses'?b:null;const jacket=layeredDress===a?b:a;if(layeredDress&&roleOf(jacket)==='outer')return [layeredDress.layerBase,layeredDress.layerOuter].every(g=>trainerEligible(g,jacket)&&state.pairs[[g.item_code,jacket.item_code].sort().join('::')]===true);if(a?.layerBase)return (a.layerBase.category!=='Dresses'||validatedPair(a.layerBase,b))&&validatedPair(a.layerOuter,b);if(b?.layerBase)return (b.layerBase.category!=='Dresses'||validatedPair(a,b.layerBase))&&validatedPair(a,b.layerOuter);const key=[a.item_code,b.item_code].sort().join('::');const requiredCross=TRAINABLE.has([ROLE(a.category,a),ROLE(b.category,b)].sort().join('|'));if(requiredCross&&(mandatoryCandidate(a)||mandatoryCandidate(b)))return state.pairs[key]===true;if(shoeOuterPair(a,b)||bagScarfPair(a,b))return trainerEligible(a,b)&&state.pairs[key]===true;return trainedPairType(a,b)?trainerEligible(a,b)&&state.pairs[key]===true:state.pairs[key]!==false}
function compatibleSet(items){return items.every((x,i)=>items.slice(i+1).every(y=>validatedPair(x,y)))}
function hasOccasion(g,type){return (g.occasions||[]).some(o=>String(o).trim().toLowerCase()===String(type).trim().toLowerCase())}
// A complete base outfit is either top + pants/skirt + shoes, or dress + shoes.
// Outerwear is an optional variation and never substitutes for a required item.
function validBaseOutfit(items,shoeOptional=false){
 const count=role=>items.filter(g=>group(g.category)===role).length;
 const dressLook=count('dress')===1&&(shoeOptional?count('shoe')<=1:count('shoe')===1)&&count('top')===0&&count('bottom')===0;
 const separatesLook=count('top')===1&&count('bottom')===1&&(shoeOptional?count('shoe')<=1:count('shoe')===1)&&count('dress')===0;
 return items.length===(dressLook?1+count('shoe'):2+count('shoe'))&&(dressLook||separatesLook);
}
const NONE='__NONE__';
const OPTIONAL_ROLES=new Set(['outer','shoe','bag','scarf','hat','gloves','belt','tights','jewelry','hair']);
const explicitlyNone=role=>lockedRoles.has(role)&&slotSelection[role]===NONE;
// Indexed, on-demand constraint solver. It searches for one valid completion
// of each visible garment choice, rather than materializing a Cartesian product.
// The remaining combinations are still reachable by changing/locking slots.
let outfitPoolCache=null;
function invalidateOutfitPool(){outfitPoolCache=null;stopOutfitJob();}
function* buildUncached(exact=null){
 const noShoe=false,noOuter=false,noBag=false;
 const homeOnly=ST.activities.length>0&&ST.activities.every(a=>a.type==='Home');
 const temperatures=scheduledTemperatures();
 const allInside=ST.activities.every(insideOnly);
 const coldest=temperatures.length?Math.min(...temperatures):null;

 const accessoryThresholds={hat:window.wardrobeStylistRules.hatBelow,scarf:60,gloves:50};
 const requiredWalkingSteps=ST.activities.reduce((n,a)=>n+walkingSteps(a),0);
 const outsideHours=outdoorScheduleHours();
 const outsideBelow=limit=>outsideHours.some(h=>{
  const temp=ST.weather?.[h]?.temp;
  return temp!=null&&Number.isFinite(Number(temp))&&Number(temp)<limit;
 });
 const excludeOpenToe=outsideBelow(60);
 const excludeShorts=outsideBelow(SHORTS_MIN_F);
 const excludeRainSensitive=rainDuringOuting();
 const by={top:[],bottom:[],dress:[],shoe:[],outer:[],bag:[],scarf:[],gloves:[],hat:[],belt:[],tights:[],jewelry:[],hair:[]};
 for(const garment of (exact?exact.items.filter(g=>!window.isWardrobeArchived?.(g)&&(seasonEligible(g)||mandatoryCandidate(g))):sourceItems())){
  const role=roleOf(garment);
  if(!role||(!mandatoryCandidate(garment)&&ST.activities.some(a=>!hasOccasion(garment,a.type))))continue;
  if(excludeShorts&&garment.subcategory==='Shorts')continue;
  const sleeveMin=minimumSleeveTemperature(garment);
  if(sleeveMin!==null&&outsideBelow(sleeveMin))continue;
  if(excludeRainSensitive&&rainSensitiveGarment(garment))continue;
  if(!mandatoryCandidate(garment)&&['hat','scarf','gloves'].includes(role)&&(allInside||coldest===null||coldest>=accessoryThresholds[role]))continue;
  if(role==='shoe'){
   if(excludeOpenToe&&['sandals','sandal heels'].includes(String(garment.subcategory||'').trim().toLowerCase()))continue;
   if(requiredWalkingSteps>0&&(shoeComfortSteps(garment)===null||shoeComfortSteps(garment)<requiredWalkingSteps))continue;
  }
  by[role].push(garment);
 }
 const topsAndDresses=[...by.top,...by.dress],layered=[];
 for(let i=0;i<topsAndDresses.length;i++)for(let j=i+1;j<topsAndDresses.length;j++){
  const a=topsAndDresses[i],b=topsAndDresses[j];
  if(!isLayerPair(a,b)||!trainerEligible(a,b)||state.pairs[[a.item_code,b.item_code].sort().join('::')]!==true)continue;
  for(const [base,outer] of layerDirections(a,b)){const code='layer:'+base.item_code+'+'+outer.item_code;

  layered.push({...base,category:a.category==='Dresses'||b.category==='Dresses'?'Dresses':'Tops',item_code:code,name:base.name+' + '+outer.name,layerBase:base,layerOuter:outer});}
 }
 const roles=['top','bottom','shoe','outer','scarf','gloves','hat','bag','belt','tights','jewelry','hair'];
 const allOptions={
  top:[...by.top.filter(g=>!baseOnly(g)||homeOnly),...by.dress,...layered],bottom:[...by.bottom,null],
  shoe:noShoe?[null]:homeOnly?[...by.shoe,null]:by.shoe,
  outer:noOuter?[null]:[null,...by.outer],
  scarf:[null,...by.scarf],gloves:[null,...by.gloves],hat:[null,...by.hat],
  bag:noBag?[null]:[null,...by.bag],belt:[null,...by.belt],tights:[null,...by.tights],jewelry:[null,...by.jewelry],hair:[null,...by.hair]
 };
 // Search top and bottom candidates by wear count; other roles by warmth.
 for(const role of roles)allOptions[role].sort((a,b)=>compareRoleGarments(role,a,b));
 const required=requirements();
 const optionMatches=(item,r)=>item&&actualItems([item]).some(g=>requirementMatch(g,r));
 const normalOption=item=>!item||actualItems([item]).every(g=>seasonEligible(g)&&ST.activities.every(a=>hasOccasion(g,a.type)));
 if(required.length)for(const role of roles.filter(r=>r!=='top'&&r!=='bottom'))allOptions[role].sort((a,b)=>Number(normalOption(b))-Number(normalOption(a))||Number(required.some(r=>optionMatches(b,r)))-Number(required.some(r=>optionMatches(a,r))));
 const suffix=required.map(r=>roles.map((_,i)=>roles.slice(i).some(role=>allOptions[role].some(g=>optionMatches(g,r)))));
 const optionCode=item=>item?.item_code||NONE;
 const validityCache=new Map();

 // Safe upper bounds for remaining warmth. These are optimistic: ignoring
 // compatibility can only make the bound larger, never discard a valid outfit.
 const maxWarmth=role=>Math.max(0,...allOptions[role].filter(Boolean).map(warmth));
 const roleWarmthMax={bottom:maxWarmth('bottom'),shoe:maxWarmth('shoe'),outer:maxWarmth('outer'),scarf:maxWarmth('scarf'),gloves:maxWarmth('gloves'),hat:maxWarmth('hat'),belt:0,tights:maxWarmth('tights')};
 const coldLimit=coldest===null||coldest>=HOT_THRESHOLD?null:COMFORT_TARGET-comfortTolerance()-coldest;
 const permits=(items,candidate)=>{
  if(!candidate)return true;
  // Belts require a positive Trainer vote with the chosen pants, even when
  // a pants subtype isn't eligible for belt training (no implicit fallback).
  const belt=roleOf(candidate)==='belt'?candidate:items.find(x=>roleOf(x)==='belt');
  if(belt){
    const bottom=roleOf(candidate)==='bottom'?candidate:items.find(x=>roleOf(x)==='bottom');
    if(bottom&&(!beltBottomAllowed(bottom)||!trainerEligible(belt,bottom)||
      state.pairs[[belt.item_code,bottom.item_code].sort().join('::')]!==true))return false;
  }
  return items.every(other=>!other||validatedPair(other,candidate));
 };
 const variants=[];
 const seen=new Set();
 let explored=0;
 function* findCompletion(forcedRole,forcedCode,fixedTop=null,fixedBottom=null){
  const fixed=new Map(exact?roles.map(role=>[role,exact.byRole.get(role)||NONE]):[]);

  if(forcedRole)fixed.set(forcedRole,forcedCode);
  if(fixedTop)fixed.set('top',fixedTop);
  if(fixedBottom)fixed.set('bottom',fixedBottom);
  const constraintKey=roles.map(role=>fixed.get(role)||'*').join('|');
  if(validityCache.has(constraintKey))return validityCache.get(constraintKey);
  const picked={};
  const selected=[];
  function* dfs(index){
   // Yield periodically so time-slider, weather, and activity controls stay responsive.
   if(++explored%64===0)yield null;
   if(required.some((r,k)=>!selected.some(g=>optionMatches(g,r))&&!suffix[k][index]))return null;
   // Skip an entire top or bottom branch when even the warmest eligible
   // remaining garments cannot make it warm enough. Especially important
   // for broad activity tags such as Date.
   if(index>=1&&index<=2&&!noOuter&&coldLimit!==null){
    const current=[picked.top,picked.bottom].filter(Boolean).reduce((sum,g)=>sum+warmth(g),0);
    const remaining=(index===1?roleWarmthMax.bottom:0)+roleWarmthMax.shoe+
      roleWarmthMax.outer+roleWarmthMax.scarf+roleWarmthMax.gloves+roleWarmthMax.hat+roleWarmthMax.tights;
    if(current+remaining<coldLimit-1e-8)return null;
   }
   // Prune a partial outfit as soon as even its warmest possible completion
   // cannot reach the comfort tolerance at the coldest scheduled hour. This avoids exhaustive
   // Date-activity searches over coats, scarves, hats, gloves, and bags.
   // For each future optional role, assume the warmest possible garment;
   // hence the bound is conservative and cannot reject a valid completion.
   if(index>=3&&index<=8&&!noOuter&&coldLimit!==null){
    const baseWarmth=[picked.top,picked.bottom,picked.shoe].filter(Boolean).reduce((sum,g)=>sum+warmth(g),0);
    const extraWarmth=['outer','scarf','gloves','hat','tights'].reduce((sum,role)=>{
     const roleIndex=roles.indexOf(role);
     return sum+(roleIndex<index?(picked[role]?warmth(picked[role]):0):roleWarmthMax[role]);
    },0);
    if(baseWarmth+extraWarmth< coldLimit-1e-8)return null;
   }
   // Tights are selected after optional outerwear. Do not reject a colder
   // outfit before the insulating tights underlayer has been evaluated.
   if(index===roles.length){
    // Scarves, hats and gloves each require an actual jacket, including in locked looks.
    if(!picked.outer&&(picked.scarf||picked.hat||picked.gloves))return null;
    const base=[picked.top,picked.bottom,picked.shoe].filter(Boolean);
    if(!validBaseOutfit(base,homeOnly||noShoe)||!meetsRequirements(selected))return null;
    const baseWarmth=base.reduce((sum,g)=>sum+warmth(g),0)+(picked.tights?warmth(picked.tights):0);
    const accessoryWarmth=['scarf','gloves','hat'].reduce((sum,role)=>sum+(picked[role]?warmth(picked[role]):0),0);
    const coat=picked.outer;
    // Match all selected insulating garments to the coldest scheduled temperature.
    const fullWarmth=baseWarmth+(coat?warmth(coat):0)+accessoryWarmth;
    const errors=temperatures.length?[temperatureError(coldest,fullWarmth)]:[];
    if(!noOuter&&temperatures.length&&!temperatureAllowed(coldest,fullWarmth))return null;
    const score=Math.max(0,100-Math.round((errors.length?errors.reduce((sum,e)=>sum+e,0)/errors.length:0)*4));
    return {garments:selected.filter(Boolean).slice(),score,layer:coat||null};
   }
   const role=roles[index];
   let choices=allOptions[role];
   // Dresses are displayed in the top slot and do not have a separate bottom.
   if(role==='bottom')choices=picked.top&&roleOf(picked.top)==='dress'?[null]:allOptions.bottom.filter(g=>g&&(!baseOnly(picked.top)||picked.top.layerBase||g.category==='Pants'));
   if(role==='belt'){
    // Belts are never inferred compatible: only an eligible, explicitly
    // approved belt–bottom and belt–visible-top pairings may enter an outfit.
    const bottom=picked.bottom;
    const shirt=picked.top?.layerOuter||picked.top;
    choices=bottom&&beltBottomAllowed(bottom)&&shirt?.category==='Tops'
      ?allOptions.belt.filter(b=>!b||(
        trainerEligible(b,bottom)&&trainerEligible(b,shirt)&&
        state.pairs[[b.item_code,bottom.item_code].sort().join('::')]===true&&
        state.pairs[[b.item_code,shirt.item_code].sort().join('::')]===true
      ))
      :[null];
   }
   // A single pair of tights may be worn underneath one dress or one bottom.
   if(role==='tights'){const garment=picked.bottom|| (roleOf(picked.top)==='dress'?(picked.top.layerBase||picked.top):null);choices=garment&&tightsLayerAllowed(garment,coldest)?choices.filter(t=>!t||(trainerEligible(t,garment)&&validatedPair(t,garment)&&(!picked.shoe||(trainerEligible(t,picked.shoe)&&validatedPair(t,picked.shoe))))):[null];}
   if(role==='jewelry'){
    const top=picked.top;
    const garments=(top?.layerBase?(top.layerBase.category==='Dresses'?[top.layerBase,top.layerOuter]:[top.layerOuter]):[top]).filter(g=>g&&['Tops','Dresses'].includes(g.category));
    choices=garments.length?choices.filter(g=>!g||garments.every(t=>trainerEligible(t,g)&&state.pairs[[t.item_code,g.item_code].sort().join('::')]===true)):[null];
   }
   if(role==='hair'){
    const tops=(picked.top?.layerBase?[picked.top.layerOuter]:[picked.top]).filter(g=>g?.category==='Tops');
    choices=tops.length?choices.filter(g=>!g||tops.every(t=>trainerEligible(t,g)&&validatedPair(t,g))):[null];
   }
    if(role==='top'&&!choices.length)return null;
   // Avoid optional-item searches for a missing required shoe.
   if(role==='shoe'&&!choices.length)return null;
   // A no-jacket look cannot acquire weather accessories.
   if(!picked.outer&&['scarf','gloves','hat'].includes(role))choices=[null];
   if(role==='hat'&&picked.outer)choices=choices.filter(g=>!g&&true||!!g&&pair(g,picked.outer));
   const forced=fixed.get(role);
   if(forced!==undefined)choices=choices.filter(x=>optionCode(x)===forced);
   for(const item of choices){
    if(!permits(selected,item))continue;
    picked[role]=item;
    if(item)selected.push(item);
    const found=yield* dfs(index+1);
    if(item)selected.pop();
    if(found)return found;
   }
   return null;
  }
  const result=yield* dfs(0);
  validityCache.set(constraintKey,result);
  return result;
 }
 if(exact)return yield* findCompletion(null,null);
 function add(variant){
  if(!variant)return;
  const key=variant.garments.map(g=>g.item_code).sort().join('::');
  if(!seen.has(key)){seen.add(key);variants.push(variant);}
 }
 // Finish each tied wear-count group before exposing its outfits so the
 // first visible shirt is also paired with the least-worn compatible bottom.
 for(let i=0;i<allOptions.top.length;i++){
  const top=allOptions.top[i];
  add(yield* findCompletion('top',optionCode(top)));
  const next=allOptions.top[i+1];
  if(variants.length&&(!next||topWearCount(next)!==topWearCount(top)))
   yield {groups:[{id:'all-outfits',variants:variants.slice()}]};
 }
 if(!variants.length)return [];
 // Keep the existing representative-per-choice search for other carousels.
 for(const role of roles.filter(r=>r!=='top')){
  for(const item of allOptions[role]){
   const code=optionCode(item);
   if(role==='bottom'&&code===NONE)continue;
   add(yield* findCompletion(role,code));
   yield {groups:[{id:'all-outfits',variants:variants.slice()}]};
  }
 }
 for(const top of layered.filter(g=>g.layerBase?.category==='Dresses'))for(const jacket of allOptions.outer){
  if(jacket&&!validatedPair(top,jacket))continue;
  add(yield* findCompletion('outer',optionCode(jacket),top.item_code));yield {groups:[{id:'all-outfits',variants:variants.slice()}]};
 }
 for(const t of allOptions.tights)for(const bottom of allOptions.bottom.filter(Boolean)){if(t&&(!tightsLayerAllowed(bottom,coldest)||!validatedPair(t,bottom)))continue;add(yield* findCompletion('tights',optionCode(t),null,bottom.item_code));yield {groups:[{id:'all-outfits',variants:variants.slice()}]};}
 for(const t of allOptions.tights)for(const dress of allOptions.top.filter(g=>roleOf(g)==='dress')){if(t&&!validatedPair(t,dress))continue;add(yield* findCompletion('tights',optionCode(t),dress.item_code));yield {groups:[{id:'all-outfits',variants:variants.slice()}]};}
 variants.sort(compareOutfits);
 return variants.length?[{id:'all-outfits',variants}]:[];
}
// Validate a precise saved travel outfit through the SAME Stylist search, with
// all roles locked (including absent roles). The temporary context is synchronous.
window.validateTravelPackingOutfit=function(outfit,hours,itemsByCode){
 const activities=structuredClone(outfit.activities||[]);
 if(!activities.length||!Array.isArray(outfit.slots))return false;
 for(const a of activities){
  if(!Number.isInteger(a.start)||!Number.isInteger(a.end)||a.start<0||a.end>24||a.start>=a.end)return false;
  const indoors=typeof a.insideOnly==='boolean'?a.insideOnly:a.type==='Home';
  if(!indoors)for(let h=a.start;h<a.end;h++)if(!Number.isFinite(hours?.[h]?.temp))return false;
 }
 const lookup=itemsByCode||new Map(state.items.map(g=>[g.item_code,g]));
 const byRole=new Map(),items=[],seen=new Set(),validRoles=new Set(['top','dress','bottom','shoe','outer','scarf','gloves','hat','bag','belt','tights','jewelry','hair']);
 for(const slot of outfit.slots){
  const role=slot.role==='dress'?'top':slot.role,codes=slot.codes||[];
  if(!validRoles.has(slot.role)||byRole.has(role)||!codes.length||codes.length>2)return false;
  const gs=codes.map(c=>lookup.get(c));
  if(gs.some((g,i)=>!g||seen.has(codes[i]))||new Set(codes).size!==codes.length)return false;
  if(codes.length===2){
   if(role!=='top'||!layerDirections(gs[0],gs[1]).some(([a,b])=>a===gs[0]&&b===gs[1])||((gs[0].category==='Dresses')!==(slot.role==='dress')))return false;
  }else if(roleOf(gs[0])!==slot.role)return false;
  codes.forEach(c=>seen.add(c));items.push(...gs);
  byRole.set(role,codes.length===2?'layer:'+codes.join('+'):codes[0]);
 }
 const prior={date:ST.date,activities:ST.activities,weather:ST.weather,packingValidation,travelSource};
 try{
  packingValidation=true;travelSource='';ST.date=outfit.date;ST.activities=activities;ST.weather=hours;
  if(!scheduledTemperatures().length)return false;
  const job=buildUncached({byRole,items});let step=job.next();
  while(!step.done)step=job.next();
  return !!step.value;
 } finally {
  ST.date=prior.date;ST.activities=prior.activities;ST.weather=prior.weather;packingValidation=prior.packingValidation;travelSource=prior.travelSource;
 }
};
// Cooperative outfit generation. It runs in bounded slices on the main thread,
// rather than holding up schedule controls for one long DFS computation.
let outfitJob=null;
let outfitJobToken=0;
function outfitKey(){return conditionsKey();}
function visibleOutfitGroups(groups){
 return groups.map(g=>({...g,variants:g.variants.filter(v=>v.garments.every(x=>
  !excludedLayerPairs.has(x.item_code)&&![x.item_code,x.layerBase?.item_code,x.layerOuter?.item_code].some(c=>c&&excludedItemCodes.has(c))
 )).sort(compareOutfits)})).filter(g=>g.variants.length);
}
function showOutfitLoading(){
 const slot=byid('st-outfit');
 if(slot)slot.innerHTML='<div class="outfit-loading-s" role="status" aria-live="polite"><span class="outfit-loading-ring-s" aria-hidden="true"></span><span>Finding matching outfits…</span></div>';
 if(byid('st-count'))byid('st-count').textContent='';
}
function stopOutfitJob(){
 ++outfitJobToken;
 if(outfitJob?.timer!=null)clearTimeout(outfitJob.timer);
 outfitJob=null;
}
function queueOutfitJob(key){
 if(outfitJob?.key===key&&outfitJob.items===state.items&&outfitJob.pairs===state.pairs)return;
 stopOutfitJob();
 const token=outfitJobToken;
 const job={token,key,items:state.items,pairs:state.pairs,iterator:buildUncached(),timer:null,groups:null,lastPaint:0,paintedCount:0};
 outfitJob=job;
 showOutfitLoading();
 function step(){
  if(outfitJob!==job||token!==outfitJobToken)return;
  try{
   if(outfitKey()!==key||state.items!==job.items||state.pairs!==job.pairs){stopOutfitJob();return;}
   const deadline=performance.now()+7;
   let value;
   do{
    value=job.iterator.next();
    if(value.done)break;
    if(value.value?.groups){job.groups=value.value.groups;if(!job.paintedCount)break;}
   }while(performance.now()<deadline);
   if(!value.done){
    const count=job.groups?.[0]?.variants.length||0;
    if(count>job.paintedCount&&(!job.paintedCount||performance.now()-job.lastPaint>=300)){
     job.paintedCount=count;job.lastPaint=performance.now();if(state.page==='stylist')results(true);
    }
    if(outfitJob===job)job.timer=setTimeout(step,0);return;
   }
   if(outfitJob!==job||outfitKey()!==key||state.items!==job.items||state.pairs!==job.pairs)return;
   outfitPoolCache={key,items:job.items,pairs:job.pairs,groups:value.value};
   outfitJob=null;
   if(state.page==='stylist')results(true);
  }catch(error){
   if(outfitJob!==job)return;
   outfitJob=null;
   const slot=byid('st-outfit');
   if(slot)slot.textContent='Unable to generate outfits. Try changing the schedule.';
   console.error('Outfit generation failed',error);
  }
 }
 job.timer=setTimeout(step,0);
}
function build(){
 const key=outfitKey();
 if(outfitPoolCache&&outfitPoolCache.key===key&&outfitPoolCache.items===state.items&&outfitPoolCache.pairs===state.pairs)return visibleOutfitGroups(outfitPoolCache.groups);
 queueOutfitJob(key);
 return outfitJob?.groups?visibleOutfitGroups(outfitJob.groups):null;
}
// Per-page randomized garment ordering: stable until refresh, independent of weather score.
// Using garment identities rather than array indices avoids reordering during UI rerenders.
const outfitOrderSeed=Math.floor(Math.random()*0xffffffff)>>>0;
function garmentOrderKey(role,code){
 // Keep None at the end; independently shuffle each role's real garments
 // once per browser load, not on each Stylist render or tab switch.
 if(!code||code===NONE)return 0x100000000;
 const key=role+'::'+code;
 let hash=(2166136261^outfitOrderSeed)>>>0;
 for(let i=0;i<key.length;i++)hash=Math.imul(hash^key.charCodeAt(i),16777619)>>>0;
 // Avalanche the hash so shared category/code prefixes do not cluster ties.
 hash=Math.imul(hash^(hash>>>16),0x85ebca6b)>>>0;
 hash=Math.imul(hash^(hash>>>13),0xc2b2ae35)>>>0;
 return (hash^(hash>>>16))>>>0;
}
function primaryGarment(item){
 if(item?.originalGarment)return primaryGarment(item.originalGarment);
 if(!item?.layerBase)return item;
 return item.layerBase.category==='Dresses'?item.layerBase:item.layerOuter;
}
function garmentWearCount(item){
 const primary=primaryGarment(item);
 const source=state.items.find(x=>x.item_code===primary?.item_code)||primary;
 return Math.max(0,Number(source?.wear_count)||0);
}
// Rank layered shirts by the outer shirt and layered dresses by the dress.
const topWearCount=garmentWearCount;
function bottomWearCount(item){
 const primary=primaryGarment(item);
 return primary&&['Pants','Skirts'].includes(primary.category)?garmentWearCount(primary):0;
}
function slotWarmth(item){
 if(item?.underTights)return warmth(item.originalGarment)+warmth(item.underTights);
 return warmth(item);
}
function compareRoleGarments(role,a,b){
 if(!a||!b)return Number(!a)-Number(!b);
 if(role==='top')return topWearCount(a)-topWearCount(b)||String(a.item_code).localeCompare(String(b.item_code));
 if(role==='bottom'){
  const wearDifference=bottomWearCount(a)-bottomWearCount(b);
  if(wearDifference)return wearDifference;
 }
 const difference=slotWarmth(a)-slotWarmth(b);
 return difference||String(a.item_code).localeCompare(String(b.item_code));
}
function compareOutfits(a,b){
 const at=garmentFor(a,'top'),bt=garmentFor(b,'top');
 return topWearCount(at)-topWearCount(bt)||
  bottomWearCount(garmentFor(a,'bottom'))-bottomWearCount(garmentFor(b,'bottom'))||
  compareRoleGarments('top',at,bt)||outfitOrderKey(a)-outfitOrderKey(b);
}
// Shared ordering for rendered counters, initial selection and swipe/arrow navigation.
function orderedSlotOptions(role,variants){
 const entries=new Map();
 for(const variant of variants){
  const item=displayGarment(variant,role),code=selectedCode(variant,role);
  const bottomWear=bottomWearCount(garmentFor(variant,'bottom'));
  const previous=entries.get(code);
  if(!previous||bottomWear<previous.bottomWear)entries.set(code,{code,item,bottomWear});
 }
 return [...entries.values()].sort((a,b)=>{
  if(role==='top'&&a.item&&b.item)return topWearCount(a.item)-topWearCount(b.item)||
    a.bottomWear-b.bottomWear||compareRoleGarments(role,a.item,b.item);
  return compareRoleGarments(role,a.item,b.item)||String(a.code).localeCompare(String(b.code));
 });
}
function outfitOrderKey(variant){
 const key=variant.garments.map(g=>String(g.item_code)).sort().join('::');
 let hash=(2166136261^outfitOrderSeed)>>>0;
 for(let i=0;i<key.length;i++){hash=Math.imul(hash^key.charCodeAt(i),16777619)>>>0;}
 return hash;
}
const SLOT_ORDER=['top','outer','bottom','shoe','bag','scarf','gloves','hat','tights','belt','jewelry','hair'];
// Foreground is a presentation preference, independent of outfit composition.
const stackForeground=new Map();
function renderGarmentCard(current,role){
 const primary=primaryGarment(current);
 const pair=current.underTights?[current.underTights,current.originalGarment]:current.layerBase?[current.layerBase,current.layerOuter]:null;
 const key=role+':'+current.item_code;
 const front=pair?.find(g=>g.item_code===stackForeground.get(key))||primary;
 const flag=(current.flagged===true||pair?.some(g=>g.flagged===true))?'<span class="stylist-flag-badge" aria-label="Flagged garment" title="Flagged">!</span>':'';
 const remove=(style='')=>'<button type="button" class="exclude-garment-s" style="z-index:6;'+style+'" data-st="exclude-item" data-item-code="'+E(front.item_code)+'" aria-label="Remove '+E(front.name)+' from outfit choices" title="Remove for this outfit">×</button>';
 const action=g=>g.item_code===front.item_code?'open-item':'raise-layer';
 const layer=(g,i)=>{
  const isFront=g.item_code===front.item_code;
  const side=i?'layer-outer-s':'layer-base-s';
  const photo='<img draggable="false" role="button" tabindex="0" style="inset:0;width:100%!important;height:100%!important;pointer-events:auto;cursor:pointer" data-st="'+action(g)+'" data-stack-key="'+E(key)+'" data-item-code="'+E(g.item_code)+'" aria-label="'+(isFront?'View ':'Bring forward ')+E(g.name)+'" src="'+E(getimage(g))+'" alt="'+E(g.name)+'">';
  // Rotate the photo and its remove control together, keeping the glyph upright.
  const control=isFront?remove('top:5px;right:5px;transform:rotate('+(i?-5:5)+'deg)'):'';
  return '<div class="'+side+'" style="position:absolute;top:5%;width:72%;height:90%;z-index:'+(isFront?3:1)+'">'+photo+control+'</div>';
 };
 const body=pair?'<div class="garment-s"><div class="layer-composite-s">'+pair.map(layer).join('')+'</div></div>':'<button type="button" class="garment-s" data-st="open-item" data-item-code="'+E(front.item_code)+'" aria-label="View '+E(front.name)+' details" style="-webkit-touch-callout:none;touch-action:pan-y"><img draggable="false" style="-webkit-user-select:none;user-select:none;-webkit-touch-callout:none;pointer-events:none" src="'+E(getimage(current))+'" alt="'+E(current.name)+'"><div class="name">'+E(current.name)+'</div></button>';
 return '<div class="garment-wrap-s">'+flag+(pair?'':remove())+body+'</div>';
}
document.addEventListener('keydown',e=>{if(state.page==='stylist'&&e.target.matches('.layer-composite-s img[data-st]')&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.target.click()}});
let slotSelection={};
// An unlocked None is a browsable preview, not a validation override or an implicit lock.
let previewNoneRoles=new Set();
let lockedRoles=new Set(['top']);
let suppressAnchorClick=false;
let lastClusterKey='';
let lastConditionsKey=null;
function clearAllLocks(){stackForeground.clear();lockedRoles.clear();slotSelection={};previewNoneRoles.clear();}
function removeFromOutfits(code){if(!code||code===NONE)return;excludedItemCodes.add(code);for(const role of SLOT_ORDER)if(slotSelection[role]===code||slotSelection[role]?.split('~tights~').includes(code)||(slotSelection[role]?.startsWith('layer:')&&slotSelection[role].slice(6).split('+').includes(code))){lockedRoles.delete(role);delete slotSelection[role];previewNoneRoles.delete(role)}results();}
function restoreExcluded(){excludedItemCodes.clear();excludedLayerPairs.clear();results();}
function removeLayerPair(code){excludedLayerPairs.add(code);lockedRoles.delete('top');delete slotSelection.top;results();}
function paintExclusions(){const slot=byid('st-excluded');if(slot){const items=excludedItems();slot.innerHTML=(items.length||excludedLayerPairs.size)?'<div class="excluded-title-s">Removed for this outfit ('+items.length+')</div><div class="excluded-items-s">'+[...items.map(g=>'<button type="button" class="excluded-chip-s" data-st="restore-one" data-item-code="'+E(g.item_code)+'" aria-label="Restore '+E(g.name)+'">'+E(g.name)+' <span aria-hidden="true">↩</span></button>'),...[...excludedLayerPairs].map(code=>'<button type="button" class="excluded-chip-s" data-st="restore-pair" data-pair-code="'+E(code)+'">'+E(code.replace('layer:','').replace('+',' + '))+' ↩</button>')].join('')+'</div><button type="button" class="random-outfit-s" data-st="restore-excluded" style="margin-top:10px">Restore removed items</button>':'';}}
function conditionsKey(){return JSON.stringify({activities:ST.activities.map(a=>[a.type,a.start,a.end,walkingSteps(a),insideOnly(a),a.mustInclude||[]]),source:travelSource,codes:travelSource?window.travelCodes?.(travelSource):null,date:ST.date,location:ST.location,weather:ST.weather});}
function garmentFor(v,role){return v.garments.find(x=>roleOf(x)===role||(role==='top'&&group(x.category)==='dress'))||null}
function tightsForSlot(v,role){return role==='bottom'?garmentFor(v,'tights'):null}
function displayGarment(v,role){const g=garmentFor(v,role),t=tightsForSlot(v,role);return t?(g?{...g,item_code:g.item_code+'~tights~'+t.item_code,underTights:t,originalGarment:g}:t):g}
function itemCode(v,role){return displayGarment(v,role)?.item_code||''}
function selectedCode(v,role){return itemCode(v,role)||(OPTIONAL_ROLES.has(role)?NONE:'')}
function matchingLocks(g,omit=null){return g.variants.filter(v=>[...lockedRoles].every(r=>r===omit||!slotSelection[r]||selectedCode(v,r)===slotSelection[r]))}
function optionsForSlot(g,role){const variants=matchingLocks(g,role);return role==='outer'&&slotSelection.top?.startsWith('layer:')&&variants.some(v=>selectedCode(v,'top')===slotSelection.top&&garmentFor(v,'top')?.layerBase?.category==='Dresses')?variants.filter(v=>selectedCode(v,'top')===slotSelection.top):variants}
function toggleLock(role){
 if(['scarf','hat','gloves'].includes(role)&&(previewNoneRoles.has('outer')||explicitlyNone('outer')))return;
 const g=build()?.[ST.cluster];if(!g)return;
 if(lockedRoles.has(role)){lockedRoles.delete(role);results();return}
 const code=slotSelection[role]||selectedCode(matchingLocks(g)[0]||g.variants[0],role);
 if(!code)return;
 if(code!==NONE&&!matchingLocks(g).some(v=>selectedCode(v,role)===code))return;
 if(role==='outer'&&code===NONE){for(const accessory of ['scarf','hat','gloves']){lockedRoles.delete(accessory);previewNoneRoles.add(accessory);slotSelection[accessory]=NONE;}}
 slotSelection[role]=code;previewNoneRoles.delete(role);lockedRoles.add(role);results();
}
function randomAnchor(){
 const groups=build(),g=groups?.[ST.cluster];if(!g)return;
 const pool=new Map();
 for(const v of matchingLocks(g))for(const role of SLOT_ORDER.filter(r=>r!=='tights')){
  const code=itemCode(v,role);if(code&&!pool.has(code))pool.set(code,{role,code});
 }
 const choices=[...pool.values()];if(!choices.length)return;
 // 70% uniformly random; 30% weighted to garments with fewer recorded wears.
 let selected;
 if(Math.random()<.30){
  const weights=choices.map(v=>1/Math.sqrt(1+Math.max(0,Number(state.items.find(x=>x.item_code===v.code)?.wear_count)||0)));
  let draw=Math.random()*weights.reduce((a,b)=>a+b,0);
  selected=choices[choices.length-1];
  for(let i=0;i<choices.length;i++){draw-=weights[i];if(draw<=0){selected=choices[i];break}}
 }else selected=choices[Math.floor(Math.random()*choices.length)];
 slotSelection[selected.role]=selected.code;
 lockedRoles.add(selected.role);
 results();
}
function emptyReason(){
 if(requirements().length)return 'No outfit satisfies all Must Include requirements, approved pairings, and the ±4.4°F temperature tolerance. Try removing a requirement or changing the schedule.';
 const work=ST.activities.map(a=>a.type);
 const tops=sourceItems().filter(x=>group(x.category)==='top'&&work.every(t=>hasOccasion(x,t)));
 const bottoms=sourceItems().filter(x=>group(x.category)==='bottom'&&work.every(t=>hasOccasion(x,t)));
 const shoes=sourceItems().filter(x=>group(x.category)==='shoe'&&work.every(t=>hasOccasion(x,t)));
 const basePairs=tops.flatMap(t=>bottoms.filter(b=>pair(t,b)).map(b=>[t,b]));
 const combos=basePairs.reduce((n,[t,b])=>n+shoes.filter(sh=>compatibleSet([t,b,sh])).length,0);
 const hours=scheduleHours();
 const temperatures=scheduledTemperatures();
 const context=temperatures.length?' Scheduled minimum: '+Math.round(Math.min(...temperatures))+'°F.':' Weather data unavailable for the selected hours.';
 if(!combos)return 'No approved top + bottom + shoe combinations meet the selected activity tags. Check that cloud decisions have finished loading.'+context;
 return combos+' approved complete combinations meet your activity tags, but none pass the remaining temperature/layer requirements.'+context+' Temperature eligibility still applies (maximum 5°F garment warmth at 72°F or above).';
}
function results(progressive=false){
 if(!byid('st-outfit'))return;
 updateRainNotice();
 paintExclusions();
 const nextConditionsKey=conditionsKey();
 if(lastConditionsKey!==null&&nextConditionsKey!==lastConditionsKey){clearAllLocks();lastClusterKey='';}
 lastConditionsKey=nextConditionsKey;
 const groups=build();if(!groups)return;
 byid('st-count').textContent='';
 ST.cluster=Math.min(ST.cluster,Math.max(0,groups.length-1));
 const g=groups[ST.cluster];
 if(!g&&outfitJob){showOutfitLoading();return;}
 if(!g){
  currentOutfitCodes=[];
  byid('st-outfit').innerHTML='<div class="empty-s">No matching outfits.<p style="margin-top:10px">'+E(emptyReason())+'</p></div>';
  return;
 }
 if(lastClusterKey!==g.id){
  lastClusterKey=g.id;
  // Preserve unlocked state after changing conditions or using Clear locks.
  slotSelection={};previewNoneRoles.clear();
 }
 // Start on the least-worn eligible top, breaking ties by bottom wear count.
 // This is an initial selection, not an additional lock.
 if(!slotSelection.top){
  const tops=orderedSlotOptions('top',g.variants).filter(x=>x.item);
  if(tops.length)slotSelection.top=tops[0].code;
  else lockedRoles.delete('top');
 }
 // If a lock has become impossible (e.g. data changed), recover without trapping the user.
 let matching=matchingLocks(g);
 if(!matching.length){clearAllLocks();matching=g.variants;}
 let chosen=matching.find(v=>SLOT_ORDER.filter(role=>role!=='tights').every(role=>!slotSelection[role]||lockedRoles.has(role)||previewNoneRoles.has(role)||selectedCode(v,role)===slotSelection[role]))||matching[0];
 // Keep temporary None selections visible without changing the validated outfit pool.
 for(const role of SLOT_ORDER)slotSelection[role]=previewNoneRoles.has(role)?NONE:selectedCode(chosen,role);
 const jacketRemoved=previewNoneRoles.has('outer')||explicitlyNone('outer');
 const displayedGarments=chosen.garments.filter(x=>!previewNoneRoles.has(roleOf(x))&&!(jacketRemoved&&['scarf','hat','gloves'].includes(roleOf(x))));
 currentTravelSlots=displayedGarments.map(x=>({role:roleOf(x),codes:x.layerBase?[x.layerBase.item_code,x.layerOuter.item_code]:[x.item_code]}));
  currentOutfitCodes=[...new Set(displayedGarments.flatMap(x=>x.layerBase?[x.layerBase.item_code,x.layerOuter.item_code]:[x.item_code]).filter(Boolean))];
 const baseGarments=displayedGarments.filter(g=>['top','dress','bottom','shoe','tights'].includes(roleOf(g)));
 const coat=displayedGarments.find(g=>group(g.category)==='outer');
 const baseWarmth=baseGarments.reduce((sum,g)=>sum+warmth(g),0);
 const accessoryWarmth=displayedGarments.filter(g=>['scarf','gloves','hat'].includes(roleOf(g))).reduce((sum,g)=>sum+warmth(g),0);
 const fullWarmth=baseWarmth+(coat?warmth(coat):0)+accessoryWarmth;
  const coreWarmth=displayedGarments.filter(g=>['top','dress','bottom','shoe'].includes(roleOf(g))).reduce((sum,g)=>sum+warmth(g),0);
  byid('st-count').textContent='Outfit comfort: '+(COMFORT_TARGET-fullWarmth).toFixed(1)+'–'+(COMFORT_TARGET-coreWarmth).toFixed(1)+'°F';
  if(outfitJob)byid('st-count').textContent+=' · Finding more outfits…';
  byid('st-count').title='Lower: all displayed insulating garments worn. Upper: selected top or dress configuration, bottom if applicable, and shoes only. Both use the '+COMFORT_TARGET+'°F comfort target; only the lower temperature is used for outfit eligibility. At scheduled temperatures of 72°F or above, outfits contributing at most 5°F of warmth are accepted.';
  const labels={top:'Top / dress',outer:'Jacket',bottom:'Pants / skirt',shoe:'Shoes',bag:'Bag',hat:'Hat',scarf:'Scarf',gloves:'Gloves',belt:'Belt',tights:'Tights',jewelry:'Jewelry',hair:'Hair accessories'};
 const noOuterWarning=(explicitlyNone('outer')||previewNoneRoles.has('outer'))&&(()=>{const temps=scheduledTemperatures();return temps.length>0&&!temperatureAllowed(Math.min(...temps),baseWarmth);})();
 const slots=SLOT_ORDER.filter(role=>role!=='tights').map(role=>{
  const possible=orderedSlotOptions(role,optionsForSlot(g,role)).map(x=>x.item);
  if(!requirements().length&&OPTIONAL_ROLES.has(role)&&!possible.includes(null))possible.push(null);
  const current=previewNoneRoles.has(role)||(jacketRemoved&&['scarf','hat','gloves'].includes(role))?null:displayGarment(chosen,role),code=current?.item_code||NONE;
  const actualGarments=possible.filter(Boolean);
  const index=actualGarments.findIndex(x=>x.item_code===code);
  const count=actualGarments.length,canCycle=possible.length>1;
  const isLocked=lockedRoles.has(role);
  return '<div class="stylist-slot'+(isLocked?' locked-slot':'')+'" data-swipe-role="'+role+'" aria-label="'+labels[role]+(isLocked?', locked':'')+'"><div class="slot-head">'+labels[role]+'<button type="button" class="slot-lock-s" data-st="toggle-lock" data-role="'+role+'" aria-pressed="'+isLocked+'" aria-label="'+(isLocked?'Unlock ':'Lock ')+labels[role]+'">'+(isLocked?'Locked':'Lock')+'</button></div>'+
   (current?renderGarmentCard(current,role):'<div class="slot-empty">No '+(role==='bag'?'bag':role==='outer'?'jacket':labels[role].toLowerCase())+(role==='outer'&&noOuterWarning?'<div style="font-size:11px;line-height:1.35;color:#a65b21;margin-top:5px;font-weight:500">Temperature requirements not met</div>':'')+'</div>')+
   (!canCycle?'':'<div class="slot-controls"><button type="button" data-st="cycle-slot" data-role="'+role+'" data-step="-1" '+(!canCycle?'disabled':'')+' aria-label="Previous '+labels[role]+'">‹</button><small>'+(current&&index>=0?(index+1)+' / '+count:'')+'</small><button type="button" data-st="cycle-slot" data-role="'+role+'" data-step="1" '+(!canCycle?'disabled':'')+' aria-label="Next '+labels[role]+'">›</button></div>')+'</div>';
 }).join('');
 // During background generation, retain the live garment nodes and snapshot button.
 // Only the carousel controls need to change when new alternatives arrive.
 const liveGrid=byid('st-outfit').querySelector('.stylist-slots');
 if(progressive&&liveGrid){
  const template=document.createElement('template');
  template.innerHTML=slots;
  const incoming=[...template.content.children],existing=[...liveGrid.children];
  if(incoming.length===existing.length&&incoming.every((next,i)=>{
   const old=existing[i];
   return next.className===old.className&&next.dataset.swipeRole===old.dataset.swipeRole&&
    [...next.children].filter(el=>!el.classList.contains('slot-controls')).map(el=>el.outerHTML).join('')===
    [...old.children].filter(el=>!el.classList.contains('slot-controls')).map(el=>el.outerHTML).join('');
  })){
   incoming.forEach((next,i)=>{
    const old=existing[i],before=old.querySelector('.slot-controls'),after=next.querySelector('.slot-controls');
    if(before&&after){if(before.outerHTML!==after.outerHTML)before.replaceWith(after);}
    else if(after)old.append(after);
    else if(before)before.remove();
   });
   return;
  }
 }
 byid('st-outfit').innerHTML='<div class="stylist-slots">'+slots+'</div>'+'<div style="margin:16px 4px 5px"><button type="button" data-st="record-wear" class="primary" style="width:100%;padding:13px 16px">'+(travelContext?'Add to date':'I’m wearing this')+'</button><button type="button" class="secondary" data-st="download-outfit" style="display:block;margin:8px auto 0;padding:7px 16px;font-size:12px">Save Image</button><p class="small" id="st-wear-confirmation" role="status" style="margin:8px 0 0;text-align:center"></p></div><div id="st-excluded" class="excluded-section-s"></div>';
 paintExclusions();
 const holder=byid('st-outfit');
 prepareOutfitSnapshot(holder.querySelector('[data-st="download-outfit"]'));
 holder.querySelectorAll('[data-swipe-role]').forEach(el=>{
  let startX=0,startY=0;
  el.addEventListener('dragstart',e=>e.preventDefault());
  el.addEventListener('touchstart',e=>{startX=e.touches[0].clientX;startY=e.touches[0].clientY},{passive:true});
  el.addEventListener('touchend',e=>{const dx=e.changedTouches[0].clientX-startX,dy=e.changedTouches[0].clientY-startY;if(Math.abs(dx)>35&&Math.abs(dx)>Math.abs(dy)*1.3)cycleSlot(el.dataset.swipeRole,dx<0?1:-1)},{passive:true});
 });
}
// Crop transparent or near-white margins before packing the actual wardrobe photos.
function snapshotCrop(img){
 const ratio=Math.min(1,700/Math.max(img.naturalWidth,img.naturalHeight));
 const cv=document.createElement('canvas');cv.width=Math.max(1,Math.round(img.naturalWidth*ratio));cv.height=Math.max(1,Math.round(img.naturalHeight*ratio));
 const cx=cv.getContext('2d',{willReadFrequently:true});cx.drawImage(img,0,0,cv.width,cv.height);
 const {data}=cx.getImageData(0,0,cv.width,cv.height);
 let l=cv.width,t=cv.height,r=-1,b=-1;
 for(let y=0;y<cv.height;y++)for(let x=0;x<cv.width;x++){const i=(y*cv.width+x)*4;if(data[i+3]>24&&Math.min(data[i],data[i+1],data[i+2])<242){l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y);}}
 if(r<l)return {img,sx:0,sy:0,sw:img.naturalWidth,sh:img.naturalHeight};
 l=Math.max(0,l-3);t=Math.max(0,t-3);r=Math.min(cv.width-1,r+3);b=Math.min(cv.height-1,b+3);
 return {img,sx:l*img.naturalWidth/cv.width,sy:t*img.naturalHeight/cv.height,sw:(r-l+1)*img.naturalWidth/cv.width,sh:(b-t+1)*img.naturalHeight/cv.height};
}
function packSnapshot(items,W,H){
 const gap=18,margin=26,aw=W-2*margin,ah=H-2*margin;
 // Several deterministic orderings, maximal free rectangles, and binary scale search.
 const orders=[(a,b)=>b.area-a.area,(a,b)=>b.h-a.h,(a,b)=>b.w-a.w,(a,b)=>Math.max(b.w,b.h)-Math.max(a.w,a.h)];
 function trial(order,scale){
  let free=[{x:0,y:0,w:aw+gap,h:ah+gap}],placed=[];
  for(const it of order){
   const w=it.w*scale+gap,h=it.h*scale+gap;
   const fits=free.filter(f=>f.w>=w&&f.h>=h).sort((a,b)=>Math.min(a.w-w,a.h-h)-Math.min(b.w-w,b.h-h)||a.y-b.y||a.x-b.x);
   if(!fits.length)return null;
   const p={x:fits[0].x,y:fits[0].y,w,h,it};placed.push(p);
   const next=[];
   for(const f of free){
    if(p.x>=f.x+f.w||p.x+w<=f.x||p.y>=f.y+f.h||p.y+h<=f.y){next.push(f);continue;}
    if(p.x>f.x)next.push({x:f.x,y:f.y,w:p.x-f.x,h:f.h});
    if(p.x+w<f.x+f.w)next.push({x:p.x+w,y:f.y,w:f.x+f.w-p.x-w,h:f.h});
    if(p.y>f.y)next.push({x:f.x,y:f.y,w:f.w,h:p.y-f.y});
    if(p.y+h<f.y+f.h)next.push({x:f.x,y:p.y+h,w:f.w,h:f.y+f.h-p.y-h});
   }
   free=next.filter((f,i)=>!next.some((g,j)=>i!==j&&g.x<=f.x&&g.y<=f.y&&g.x+g.w>=f.x+f.w&&g.y+g.h>=f.y+f.h&&(g.w>f.w||g.h>f.h||j<i)));
  }
  return placed;
 }
 let best=null,bestScale=0;
 for(const cmp of orders){const order=[...items].sort(cmp);let lo=0,hi=3;for(let i=0;i<25;i++){const mid=(lo+hi)/2,p=trial(order,mid);if(p){lo=mid;if(mid>bestScale){bestScale=mid;best=p;}}else hi=mid;}}
 if(!best)return [];
 // Enlarge individual images into remaining space, maintaining proportions and clearance.
 for(let pass=0;pass<3;pass++)for(const p of best){
  const cx=p.x+(p.w-gap)/2,cy=p.y+(p.h-gap)/2;
  let lo=1,hi=4;
  for(let i=0;i<18;i++){const s=(lo+hi)/2,w=(p.w-gap)*s,h=(p.h-gap)*s,x=cx-w/2,y=cy-h/2;
   const fits=x>=0&&y>=0&&x+w<=aw&&y+h<=ah&&!best.some(q=>q!==p&&x<q.x+q.w&&x+w+gap>q.x&&y<q.y+q.h&&y+h+gap>q.y);
   if(fits)lo=s;else hi=s;
  }
  const w=(p.w-gap)*lo,h=(p.h-gap)*lo;p.x=cx-w/2;p.y=cy-h/2;p.w=w+gap;p.h=h+gap;
 }
 const usedW=Math.max(...best.map(p=>p.x+p.w-gap)),usedH=Math.max(...best.map(p=>p.y+p.h-gap));
 const minX=Math.min(...best.map(p=>p.x)),minY=Math.min(...best.map(p=>p.y));
 return best.map(p=>({...p,x:p.x+margin+(aw-usedW-minX)/2,y:p.y+margin+(ah-usedH-minY)/2,w:p.w-gap,h:p.h-gap}));
}
async function prepareOutfitSnapshot(button){
 if(!button)return;
 const date=ST.date;button.disabled=true;button.textContent='Preparing…';button.outfitSnapshot=null;
 const slots=structuredClone(currentTravelSlots);
 const images=SLOT_ORDER.flatMap(role=>{
  const entry=slots.find(s=>s.role===role||(role==='top'&&s.role==='dress'));
  return (entry?.codes||[]).map(code=>state.items.find(g=>g.item_code===code)).filter(Boolean).map(g=>({src:getimage(g),name:g.name,role}));
 });
 try{
  const loaded=await Promise.all(images.map(({src,name,role})=>new Promise((resolve,reject)=>{
   if(!src){reject(Error('Missing image: '+name));return}
   const img=new Image();img.crossOrigin='anonymous';img.onload=()=>{try{resolve({...snapshotCrop(img),role});}catch(e){reject(e);}};img.onerror=()=>reject(Error('Could not load image: '+name));img.src=src;
  })));
  if(!loaded.length)throw Error('No outfit items');
  const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;
  const ctx=canvas.getContext('2d');if(!ctx)throw Error('Image export unavailable');
  ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
  const weights={top:1.15,jacket:1.2,pants:1.15,shoes:.85,bag:.8,scarf:.65,gloves:.55,hat:.65,tights:.65,belt:.58,jewelry:.48,'hair accessories':.48};
  const items=loaded.map(it=>{const size=550*(weights[it.role]||.72),s=size/Math.max(it.sw,it.sh);const w=it.sw*s,h=it.sh*s;return {...it,w,h,area:w*h};});
  const packed=packSnapshot(items,canvas.width,canvas.height);if(packed.length!==items.length)throw Error('Could not arrange outfit');
  for(const p of packed){const it=p.it;ctx.drawImage(it.img,it.sx,it.sy,it.sw,it.sh,p.x,p.y,p.w,p.h);}
  const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));if(!blob)throw Error('Could not create image');
  const file=new File([blob],'Outfit '+date+'.png',{type:'image/png'});
  if(button.isConnected)button.outfitSnapshot={blob,date,file};
 }catch(e){button.outfitSnapshotError=e.message;}
 finally{if(button.isConnected){button.disabled=false;button.textContent='Save Image';}}
}
async function downloadOutfitSnapshot(button){
 const status=byid('st-wear-confirmation'),snapshot=button.outfitSnapshot;
 if(!snapshot){if(status)status.textContent='Image not ready: '+(button.outfitSnapshotError||'Please try again');prepareOutfitSnapshot(button);return;}
 if(navigator.share&&navigator.canShare?.({files:[snapshot.file]})){
  try{await navigator.share({files:[snapshot.file]});if(status)status.textContent='';}
  catch(e){if(e.name!=='AbortError'&&status)status.textContent='Could not share image. Please try again.';}
  return;
 }
 const url=URL.createObjectURL(snapshot.blob),link=document.createElement('a');
 link.href=url;link.download=snapshot.file.name;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
 if(status)status.textContent='Outfit download requested.';
}
function cycleSlot(role,step){
 const g=build()?.[ST.cluster];if(!g)return;
 const variants=optionsForSlot(g,role);
 const options=orderedSlotOptions(role,variants).map(x=>x.code);
 if(!requirements().length&&OPTIONAL_ROLES.has(role)&&!options.includes(NONE))options.push(NONE);
 if(options.length<2)return;
 const current=slotSelection[role]||selectedCode(variants[0],role);
 const index=Math.max(0,options.indexOf(current));
 const code=options[(index+step+options.length)%options.length];
 if(['scarf','hat','gloves'].includes(role)&&code!==NONE&&(previewNoneRoles.has('outer')||explicitlyNone('outer')))return;
 slotSelection[role]=code;
 // Browsing None never changes the lock state. Only explicit locking can override.
 if(code===NONE&&!requirements().length){if(!lockedRoles.has(role))previewNoneRoles.add(role);else previewNoneRoles.delete(role);
  if(role==='outer'){for(const accessory of ['scarf','hat','gloves']){lockedRoles.delete(accessory);previewNoneRoles.add(accessory);slotSelection[accessory]=NONE;}}
  results();return;}
 previewNoneRoles.delete(role);
 if(role==='outer'&&code!==NONE){for(const accessory of ['scarf','hat','gloves'])previewNoneRoles.delete(accessory);}
 // If a lock is switched, preserve all other locks; update unlocked slots to a valid outfit.
 const matches=variants.filter(v=>selectedCode(v,role)===code);
 if(!matches.length)return;
 const v=matches[0];
 for(const r of SLOT_ORDER)if(!lockedRoles.has(r)||r===role)slotSelection[r]=selectedCode(v,r);
 results();
}

async function getWeather(){if(ST.lat==null||ST.lon==null)return;const request=locationRequestId, key=`${ST.lat},${ST.lon},${ST.date}`;if(travelContext){try{const w=await window.travelWeather(travelContext.place,travelContext.date);if(request!==locationRequestId||!travelContext)return;ST.weather=w.hours;ST.weatherKey=key;ST.weatherMessage=w.label;forecast();results();}catch(e){if(request===locationRequestId&&travelContext){ST.weather=null;ST.weatherMessage=e.message;forecast();results()}}return;}if(ST.weatherKey===key&&ST.weather)return;ST.weather=null;ST.weatherMessage='Loading forecast…';forecast();try{const url=`https://api.open-meteo.com/v1/forecast?latitude=${ST.lat}&longitude=${ST.lon}&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,snowfall,weather_code&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto&forecast_days=16`;const res=await fetch(url);if(!res.ok)throw Error('Forecast service unavailable');const d=await res.json();if(request!==locationRequestId)return;const hours=Array.from({length:24},(_,h)=>{const idx=d.hourly.time.indexOf(`${ST.date}T${String(h).padStart(2,'0')}:00`);return idx<0?null:{temp:d.hourly.apparent_temperature[idx],actualTemp:d.hourly.temperature_2m?.[idx]??null,rain:d.hourly.precipitation_probability[idx]??0,precipMm:d.hourly.precipitation?.[idx]??null,snow:d.hourly.snowfall[idx]??0,code:d.hourly.weather_code[idx]}});if(hours.every(x=>!x))throw Error('Forecast unavailable for this date (typically limited to the next 16 days)');ST.weather=hours;ST.weatherKey=key;ST.weatherMessage='';}catch(e){if(request!==locationRequestId)return;ST.weatherMessage=e.message;ST.weatherKey='';}forecast();results();}
let locationSuggestions=[],suggestionRequest=0,suggestionController=null;
function closeLocationSuggestions(){
 clearTimeout(locationTimer);++suggestionRequest;suggestionController?.abort();locationSuggestions=[];
 const panel=byid('st-location-results');if(panel){panel.hidden=true;panel.innerHTML='';}
 byid('st-location')?.setAttribute('aria-expanded','false');
}
const locationLabel=c=>[c.name,c.admin1,c.country].filter(Boolean).filter((v,i,a)=>a.indexOf(v)===i).join(', ');
async function searchLocation(){
 const input=byid('st-location'),panel=byid('st-location-results'),name=input?.value.trim();
 if(travelContext||!panel||!name||name.length<2){closeLocationSuggestions();return}
 const request=++suggestionRequest;suggestionController?.abort();suggestionController=new AbortController();
 panel.hidden=false;input.setAttribute('aria-expanded','true');panel.innerHTML='<div style="padding:10px;font-size:12px;color:#777">Searching…</div>';
 try{
  const [city,...regions]=name.split(',').map(v=>v.trim());
  const r=await fetch('https://geocoding-api.open-meteo.com/v1/search?name='+encodeURIComponent(city)+'&count=20&language=en&format=json',{signal:suggestionController.signal});
  if(!r.ok)throw Error('Location search unavailable');
  const d=await r.json();if(request!==suggestionRequest||input!==byid('st-location')||input.value.trim()!==name)return;
  locationSuggestions=(d.results||[]).filter(c=>regions.every(region=>[c.admin1,c.admin2,c.country,c.country_code].some(v=>String(v||'').toLowerCase().includes(region.toLowerCase())))).slice(0,8);
  panel.innerHTML=locationSuggestions.length?locationSuggestions.map((c,i)=>'<button type="button" data-st="choose-location" data-index="'+i+'" style="display:block;width:100%;text-align:left;padding:10px 12px;border:0;border-bottom:1px solid #eee;background:white;color:#222;font:inherit;font-size:13px">'+E(locationLabel(c))+'</button>').join(''):'<div style="padding:10px;font-size:12px;color:#777">No matching locations</div>';
 }catch(e){if(request===suggestionRequest&&e.name!=='AbortError')panel.innerHTML='<div style="padding:10px;font-size:12px;color:#777">'+E(e.message)+'</div>';}
}
function chooseLocation(index){
 const c=locationSuggestions[index];if(!c)return;
 closeLocationSuggestions();++locationRequestId;locationMode='manual';ST.geolocationTried=true;
 ST.lat=c.latitude;ST.lon=c.longitude;ST.location=locationLabel(c);ST.weather=null;ST.weatherKey='';
 if(byid('st-location'))byid('st-location').value=ST.location;
 ST.weatherMessage='Loading forecast…';forecast();results();getWeather();
}
async function useWorkLocation(){
 closeLocationSuggestions();
 const request=++locationRequestId;locationMode='work';
 const address=workAddress();ST.location=address;ST.lat=null;ST.lon=null;ST.weather=null;ST.weatherKey='';
 if(byid('st-location'))byid('st-location').value=address;
 ST.weatherMessage='Finding workplace forecast…';forecast();results();
 try{
  let coords=null;
  try{
   const r=await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&q=${encodeURIComponent(address)}`);
   if(r.ok){const d=await r.json();if(d.length)coords={lat:Number(d[0].lat),lon:Number(d[0].lon)}}
  }catch(e){}
  if(!coords){
   const city=address.split(',')[1]?.trim()||'Marlborough';
   const r=await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=10&language=en&format=json`);
   const d=await r.json();
   const match=d.results?.find(c=>c.country_code==='US'&&c.admin1==='Massachusetts')||d.results?.find(c=>c.country_code==='US');
   if(!match)throw Error('Work address not found. Update it in Settings.');
   coords={lat:match.latitude,lon:match.longitude};
  }
  if(request!==locationRequestId)return;
  ST.lat=coords.lat;ST.lon=coords.lon;await getWeather();
 }catch(e){if(request===locationRequestId){ST.weatherMessage=e.message;forecast();results()}}
}
function detect(explicit=false){
 closeLocationSuggestions();ST.geolocationTried=true;
 const request=++locationRequestId;locationMode=explicit?'manual':'auto';
 if(!navigator.geolocation){ST.weatherMessage='Location permission unavailable';forecast();return}
 ST.weatherMessage='Detecting location…';forecast();
 navigator.geolocation.getCurrentPosition(async p=>{
  if(request!==locationRequestId)return;
  ST.lat=p.coords.latitude;ST.lon=p.coords.longitude;ST.location='Current location';
  if(byid('st-location'))byid('st-location').value=ST.location;
  try{
   const r=await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${ST.lat}&lon=${ST.lon}&format=json&zoom=10&addressdetails=1`);
   const j=await r.json();if(request!==locationRequestId)return;
   if(j.address){ST.location=[j.address.city||j.address.town||j.address.village||j.address.municipality||j.address.county,j.address.state].filter(Boolean).join(', ');if(byid('st-location'))byid('st-location').value=ST.location}
  }catch(e){}
  if(request===locationRequestId)await getWeather();
 },()=>{if(request===locationRequestId){ST.weatherMessage='Location access denied. Search for a city instead.';forecast()}},{timeout:12000,maximumAge:600000});
}
function syncActivityLocation(){
 if(travelContext)return;
 if(workSelected()){
  if(locationMode!=='manual'&&(locationMode!=='work'||ST.location!==workAddress()))useWorkLocation();
 }else if(locationMode==='work'||!ST.geolocationTried){
  ST.geolocationTried=true;detect();
 }
}
window.addEventListener('wardrobe:work-address-changed',()=>{if(!travelContext&&workSelected())useWorkLocation()});
// Re-entering Stylist should reuse completed calculations and any in-progress
// job. Results are invalidated only when their actual inputs change.
window.stopWardrobeOutfitWork=stopOutfitJob;
window.addEventListener('wardrobe:changed',invalidateOutfitPool);
window.beginTravelStylist=function(ctx){
 if(!travelContext)normalSession={st:structuredClone(ST),locationMode,source:travelSource};
 ++locationRequestId;closeLocationSuggestions();travelContext=ctx;travelSource='';
 Object.assign(ST,{date:ctx.date,dateManual:true,location:ctx.place.name,lat:ctx.place.lat,lon:ctx.place.lon,weather:null,weatherKey:'',weatherMessage:'Loading weather…',activities:[defaultActivity('Daily')],cluster:0,variant:0});
 clearAllLocks();excludedItemCodes.clear();excludedLayerPairs.clear();invalidateOutfitPool();nav('stylist');getWeather();
};
window.leaveTravelStylist=function(){
 if(!travelContext)return;
 ++locationRequestId;travelContext=null;
 if(normalSession){Object.assign(ST,normalSession.st);locationMode=normalSession.locationMode;travelSource=normalSession.source;normalSession=null;}
 clearAllLocks();excludedItemCodes.clear();excludedLayerPairs.clear();invalidateOutfitPool();
};
window.renderStylist=function(m){if(!ST.dateManual)ST.date=defaultDate();setTitle("Stylist");m.innerHTML=body();schedule();forecast();results();syncActivityLocation();window.ensureTravelTrips?.().then(()=>{const el=byid('st-travel-source');if(!el)return;el.innerHTML='<option value="">Full wardrobe</option>'+(window.travelTrips?.()||[]).map(t=>'<option value="'+E(t.id)+'">'+E(t.name)+'</option>').join('');el.value=travelSource;}).catch(()=>{})};
document.addEventListener('click',e=>{if(suppressAnchorClick){suppressAnchorClick=false;e.preventDefault();e.stopImmediatePropagation()}},true);
document.addEventListener('click',e=>{if(state.page!=='stylist')return;const b=e.target.closest('[data-st]');if(!b)return;const act=b.dataset.st;if(act==='must-add'){openMustPicker(ST.activities.length===1?0:null);return}if(act==='must-remove'){ST.activities[+b.dataset.index]?.mustInclude?.splice(+b.dataset.requirement,1);saveMustSchedule();clearAllLocks();schedule();results();return}if(act==='raise-layer'){if(detailTapTimer)clearTimeout(detailTapTimer);detailTapTimer=null;detailTapCode=null;stackForeground.set(b.dataset.stackKey,b.dataset.itemCode);results();return}if(act==='open-item'){const code=b.dataset.itemCode,role=b.closest('[data-swipe-role]')?.dataset.swipeRole;if(detailTapTimer&&detailTapCode===code){clearTimeout(detailTapTimer);detailTapTimer=null;detailTapCode=null;if(role)toggleLock(role);}else{if(detailTapTimer)clearTimeout(detailTapTimer);detailTapCode=code;detailTapTimer=setTimeout(()=>{detailTapTimer=null;detailTapCode=null;openItemDetail(code,'stylist','matches')},320);}return}if(act==='toggle-lock'){toggleLock(b.dataset.role);return}if(act==='exclude-item'){removeFromOutfits(b.dataset.itemCode);return}if(act==='exclude-pair'){removeLayerPair(b.dataset.itemCode);return}if(act==='restore-pair'){excludedLayerPairs.delete(b.dataset.pairCode);results();return}if(act==='restore-excluded'){restoreExcluded();return}if(act==='restore-one'){excludedItemCodes.delete(b.dataset.itemCode);results();return}if(act==='travel-back'){nav('travel');return}if(act==='download-outfit'){downloadOutfitSnapshot(b);return}if(act==='record-wear'){if(travelContext){window.saveTravelOutfit(travelContext,ST.activities.map(a=>({...a,insideOnly:insideOnly(a)})),structuredClone(currentTravelSlots));return}const list=currentOutfitCodes.map(code=>state.items.find(x=>x.item_code===code)).filter(Boolean);if(!list.length)return;for(const x of list)x.wear_count=Math.max(0,Number(x.wear_count)||0)+1;persist();const message=byid('st-wear-confirmation');if(message)message.textContent='Recorded +1 wear for '+list.length+' items.';return}if(act==='random-anchor'){randomAnchor();return}if(act==='clear-locks'){clearAllLocks();results();return} if(act==='cycle-slot'){cycleSlot(b.dataset.role,Number(b.dataset.step));return}if(act==='set-anchor'){toggleLock(b.dataset.role);return}if(act==='choose-location'){chooseLocation(Number(b.dataset.index));return}if(act==='detect'){detect(true);return}if(act==='search')searchLocation();if(act==='add'){ST.activities.push(defaultActivity('Daily'));schedule();syncActivityLocation();forecast();results()}if(act==='remove'){if(ST.activities.length>1){ST.activities.splice(+b.dataset.index,1);schedule();syncActivityLocation();forecast();results()}}if(act==='vibe'){ST.vibe=b.dataset.vibe;ST.cluster=0;ST.variant=0;schedule();results()}if(act==='family'){ST.cluster=+b.dataset.index;ST.variant=0;slotSelection={};lastClusterKey='';results()}if(act==='previous'||act==='next'){const g=build()?.[ST.cluster];if(g)ST.variant=(ST.variant+(act==='next'?1:-1)+g.variants.length)%g.variants.length;results()}});
document.addEventListener('change',e=>{if(state.page!=='stylist')return;const el=e.target;if(el.id==='st-travel-source'){travelSource=el.value;clearAllLocks();excludedItemCodes.clear();excludedLayerPairs.clear();invalidateOutfitPool();results();return}if(el.id==='st-date'){ST.date=el.value||defaultDate();ST.dateManual=true;ST.activities.forEach(a=>{if(!a.timeCustomized){const [start,end]=ACTIVITY_DEFAULT_TIMES[a.type]||[9,17];a.start=start;a.end=end;}});schedule();const label=byid('st-date-label');if(label)label.textContent=dateLabel(ST.date);ST.weatherKey='';getWeather()}if(el.dataset.stInside!=null){const a=ST.activities[+el.dataset.stInside];if(a){setInsideOnly(a.type,el.value==='on');schedule();results();}return}if(el.dataset.stWalkUnit!=null){
 const i=+el.dataset.stWalkUnit,a=ST.activities[i];if(!a)return;
 const steps=walkingSteps(a);a.walkingUnit=el.value;
 const input=el.closest('.walking-steps-s')?.querySelector('[data-st-walking]');
 if(input){input.value=walkingUnitsValue(steps,a.walkingUnit);input.step=a.walkingUnit==='miles'?'any':'1'}
 return;
}if(el.dataset.stWalking!=null){setWalkingInput(el);return}if(el.dataset.stActivity!=null){
 const i=+el.dataset.stActivity,k=el.dataset.key,a=ST.activities[i];
 if(!a)return;
 if(k==='type'){
  const defaults=defaultActivity(el.value);
  a.type=defaults.type;if(!a.timeCustomized){a.start=defaults.start;a.end=defaults.end;applyTodayStart(a);}
 }else{
  const previous=a[k];a[k]=+el.value;
  if(a.end<=a.start){if(k==='start')a.start=a.end-1;else a.end=a.start+1}
  if(a[k]!==previous)a.timeCustomized=true;
 }
 if(k==='type')syncActivityLocation();
 schedule();forecast();results();
}});
document.addEventListener('input',e=>{if(state.page==='stylist'&&e.target.dataset.stWalking!=null){setWalkingInput(e.target);return}if(state.page==='stylist'&&e.target.id==='st-location'&&!travelContext){closeLocationSuggestions();locationTimer=setTimeout(searchLocation,200)}});
document.addEventListener('focusin',e=>{if(state.page==='stylist'&&!travelContext&&e.target.id==='st-location')e.target.select()});
document.addEventListener('pointerdown',e=>{if(state.page==='stylist'&&!e.target.closest('#st-location,#st-location-results')){const input=byid('st-location');if(input&&input.value!==ST.location)input.value=ST.location;closeLocationSuggestions()}});
document.addEventListener('keydown',e=>{if(state.page!=='stylist'||e.target.id!=='st-location'||travelContext)return;if(e.key==='Escape'){closeLocationSuggestions();e.target.value=ST.location;return}if(e.key==='Enter'){e.preventDefault();clearTimeout(locationTimer);if(locationSuggestions.length===1)chooseLocation(0);else searchLocation()}if(e.key==='ArrowDown'){const first=byid('st-location-results')?.querySelector('button');if(first){e.preventDefault();first.focus()}}});
})();
