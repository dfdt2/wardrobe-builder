/* Travel planner: references existing wardrobe item codes, never deletes garments. */
(()=>{
let trips=[],loaded=false,loading=null,active=null,view='days',busy=false;
const root=()=>document.getElementById('main'), find=id=>trips.find(t=>t.id===id), current=()=>find(active);
const plan=t=>t.plan||{days:{},manual:[],outfits:[]};
const codes=t=>[...new Set([...plan(t).manual,...plan(t).outfits.flatMap(o=>o.slots.flatMap(s=>s.codes))])];
window.travelCodes=id=>find(id)?codes(find(id)):[];
window.travelTrips=()=>trips;
window.activeTravelWardrobeId=()=>state.page==='travel'&&view==='wardrobe'&&!draft&&current()?active:null;
window.bulkRemoveFromPacking=async(id,items)=>{const t=find(id);if(!t)throw Error('Trip unavailable');if(busy)throw Error('Trip is busy');const selected=new Set(items);const affected=plan(t).outfits.filter(o=>o.slots.some(s=>s.codes.some(c=>selected.has(c))));if(!confirm('Remove '+selected.size+' selected garments from this trip? '+(affected.length?affected.length+' affected outfits will also be removed. ':'')+'Main wardrobe remains unchanged.'))return false;busy=true;try{const n=structuredClone(t);const p=plan(n);const affectedIds=new Set(affected.map(o=>o.id));p.manual=[...new Set([...p.manual,...codes(t).filter(c=>!selected.has(c)&&affected.some(o=>o.slots.some(s=>s.codes.includes(c))))])].filter(c=>!selected.has(c));p.outfits=p.outfits.filter(o=>!affectedIds.has(o.id));await save(n);return true}finally{busy=false}};
window.ensureTravelTrips=async()=>{if(loaded)return trips;if(loading)return loading;loading=(async()=>{try{trips=await window.travelCloud('list');loaded=true;return trips}finally{loading=null}})();return loading};
const dates=(a,b)=>{let d=new Date(a+'T12:00:00Z'),end=new Date(b+'T12:00:00Z'),out=[];while(d<=end&&out.length<366){out.push(d.toISOString().slice(0,10));d.setUTCDate(d.getUTCDate()+1)}return out};
const nice=d=>new Date(d+'T12:00:00').toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric',year:'numeric'});
const button=(label,act,arg='',cls='secondary')=>'<button type="button" class="'+cls+'" data-tr="'+act+'" data-arg="'+esc(arg)+'">'+esc(label)+'</button>';
const card=s=>'<section class="panel" style="padding:14px;margin:12px 0;border:1px solid #e5e5e5;border-radius:12px">'+s+'</section>';
const photo=t=>t.cover?'<img style="width:100%;height:170px;object-fit:cover;border-radius:10px" src="'+esc(t.cover)+'" alt="Trip cover">':'';
const img=code=>{const g=state.items.find(x=>x.item_code===code);return '<div style="min-width:0;text-align:center"><img style="width:100%;height:85px;object-fit:contain" src="'+esc(g?image(g):'')+'" alt=""><small>'+esc(g?.name||code+' (unavailable)')+'</small></div>'};
const cache=new Map();
let travelWeatherTimer=null;
async function json(url){const r=await fetch(url);if(!r.ok)throw Error('Weather service unavailable');return r.json()}

// Search names separately from administrative qualifiers; supplement GeoNames with ArcGIS populated-place search.
const regionAliases={nh:'new hampshire',ny:'new york',ma:'massachusetts',vt:'vermont',me:'maine',ct:'connecticut',ri:'rhode island',nj:'new jersey',pa:'pennsylvania',ca:'california',fl:'florida',tx:'texas',wa:'washington',dc:'district of columbia',usa:'united states',us:'united states',uk:'united kingdom'};
const placeNorm=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const regionNorm=v=>regionAliases[placeNorm(v)]||placeNorm(v);
async function searchDestinations(query){
 const parts=query.trim().split(/\s*,\s*/).filter(Boolean),name=parts[0],qualifiers=parts.slice(1).map(regionNorm);
 const variants=[...new Set([name,query.trim(),...(parts.length===1?name.split(/\s+/).slice(0,-1).map((_,i,a)=>a.slice(0,a.length-i).join(' ')):[])])].filter(v=>v.length>=2).slice(0,4);
 const geo=variants.map(v=>json('https://geocoding-api.open-meteo.com/v1/search?'+new URLSearchParams({name:v,count:'100',language:'en',format:'json'})).then(d=>(d.results||[]).map(p=>({name:[p.name,p.admin1,p.country].filter(Boolean).join(', '),lat:p.latitude,lon:p.longitude,city:p.name,country:p.country,region:p.admin1,county:p.admin2}))));
 const arc=json('https://geocode.arcgis.com/arcgis/rest/services/World/GeocodeServer/findAddressCandidates?'+new URLSearchParams({SingleLine:query,f:'json',outFields:'City,Region,RegionAbbr,Country,PlaceName,Addr_type,Subregion',category:'Populated Place',maxLocations:'30'})).then(d=>(d.candidates||[]).map(p=>({name:p.address,lat:p.location.y,lon:p.location.x,city:p.attributes.PlaceName||p.attributes.City||p.address.split(',')[0],country:p.attributes.Country==='USA'?'United States':p.attributes.Country,region:p.attributes.Region,county:p.attributes.Subregion})));
 const settled=await Promise.allSettled([...geo,arc]);if(settled.every(s=>s.status==='rejected'))throw Error('Destination search unavailable. Please try again.');
 const all=settled.flatMap(s=>s.status==='fulfilled'?s.value:[]).filter(p=>Number.isFinite(p.lat)&&Number.isFinite(p.lon));
 const score=p=>{const n=placeNorm(p.city),q=placeNorm(name),regions=[p.region,p.country,p.county,...p.name.split(',')].map(regionNorm);return (n===q?100:n.startsWith(q)?50:0)+qualifiers.reduce((sum,v)=>sum+(regions.includes(v)?40:-100),0)+(placeNorm(p.name).startsWith(placeNorm(query))?15:0)};
 const ranked=all.sort((a,b)=>score(b)-score(a));const out=[];
 for(const p of ranked){if(qualifiers.length&&!qualifiers.every(v=>[p.region,p.country,p.county,...p.name.split(',')].map(regionNorm).includes(v)))continue;if(out.some(x=>placeNorm(x.city)===placeNorm(p.city)&&Math.hypot(x.lat-p.lat,x.lon-p.lon)<.08))continue;out.push(p);}
 return out.slice(0,30);
}

window.travelWeather=async(place,date)=>{
 const key=JSON.stringify([place.lat,place.lon,date]),old=cache.get(key);if(old&&Date.now()-old.at<3600000)return old.promise;
 const promise=(async()=>{
 const base='latitude='+place.lat+'&longitude='+place.lon+'&temperature_unit=fahrenheit&timezone=auto';
 const days=(Date.parse(date+'T12:00:00Z')-Date.now())/86400000;
 const read=(d,target)=>Array.from({length:24},(_,h)=>{const i=d.hourly.time.indexOf(target+'T'+String(h).padStart(2,'0')+':00');return i<0||d.hourly.apparent_temperature[i]==null?null:{temp:d.hourly.apparent_temperature[i],actualTemp:d.hourly.temperature_2m?.[i]??null,rain:d.hourly.precipitation_probability?.[i]??null,precipMm:d.hourly.precipitation?.[i]??null,snow:d.hourly.snowfall?.[i]??0,code:d.hourly.weather_code?.[i]??0}});
 if(days>=-1&&days<15){try{const d=await json('https://api.open-meteo.com/v1/forecast?'+base+'&forecast_days=16&past_days=1&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,snowfall,weather_code');const hours=read(d,date);if(hours.filter(Boolean).length>=23)return {hours,label:'Forecast · feels like'};}catch(e){}}
 if(days<-6){try{const d=await json('https://archive-api.open-meteo.com/v1/archive?'+base+'&start_date='+date+'&end_date='+date+'&hourly=temperature_2m,apparent_temperature,precipitation,snowfall,weather_code');const hours=read(d,date);if(hours.filter(Boolean).length>=23)return {hours,label:'Historical weather · feels like'};}catch(e){}}
 const year=new Date().getUTCFullYear()-1,month=date.slice(5,7),day=date.slice(8,10);
 const samples=await Promise.allSettled(Array.from({length:5},(_,i)=>{const y=year-i;const last=new Date(Date.UTC(y,+month,0)).getUTCDate();const target=y+'-'+month+'-'+String(Math.min(+day,last)).padStart(2,'0');return json('https://archive-api.open-meteo.com/v1/archive?'+base+'&start_date='+target+'&end_date='+target+'&hourly=temperature_2m,apparent_temperature').then(d=>read(d,target))}));
 const hours=Array.from({length:24},(_,h)=>{const vals=samples.filter(s=>s.status==='fulfilled').map(s=>s.value[h]?.temp).filter(Number.isFinite);const actual=samples.filter(s=>s.status==='fulfilled').map(s=>s.value[h]?.actualTemp).filter(Number.isFinite);return vals.length?{temp:vals.reduce((a,b)=>a+b,0)/vals.length,actualTemp:actual.length?actual.reduce((a,b)=>a+b,0)/actual.length:null,rain:null,precipMm:null,snow:0,code:null}:null});
 if(hours.filter(Boolean).length<23)throw Error('Weather unavailable');return {hours,label:'Climate estimate · feels like · precipitation unknown'};
 })();cache.set(key,{at:Date.now(),promise});try{return await promise}catch(e){cache.delete(key);throw e}
};
async function save(t){const saved=await window.travelCloud('save',t);const i=trips.findIndex(x=>x.id===saved.id);if(i<0)trips.push(saved);else trips[i]=saved;return saved}
window.bulkAddToPacking=async(id,selected)=>{await window.ensureTravelTrips();const trip=find(id);if(!trip)throw Error('Packing trip not found.');const next=structuredClone(trip);next.plan.manual=[...new Set([...(next.plan.manual||[]),...selected])];return save(next)};
async function mutate(fn){if(busy)return;busy=true;try{await fn()}catch(e){alert(e.message||String(e))}finally{busy=false;if(state.page==='travel')render()}}
let draft=null,calendarState=null,coverRequest=0;
const dateKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
const dateText=d=>d?new Date(d+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):'';
const samePlace=(a,b)=>a&&b&&a.lat===b.lat&&a.lon===b.lon&&a.name===b.name;
function segments(t){const out=[];for(const d of dates(t.start_date,t.end_date)){const p=t.plan.days[d];if(!p)continue;const prev=out.at(-1);if(prev&&samePlace(prev.place,p)&&dates(prev.end,d).length===2)prev.end=d;else out.push({start:d,end:d,place:p})}return out}
function edit(t){closeModal();draft={trip:t?structuredClone(t):{id:crypto.randomUUID(),name:'',start_date:'',end_date:'',cover:null,plan:{days:{},manual:[],outfits:[]}},isNew:!t,places:t?segments(t):[],coverMode:t?.plan?.coverInfo?.mode||(t?.cover?'manual':'auto'),coverInfo:t?.plan?.coverInfo||null,notes:t?.plan?.notes||'',search:'',results:[],status:''};calendarState=null;render()}
function draftField(){const el=document.getElementById('tr-setup-name');if(el)draft.trip.name=el.value;const notes=document.getElementById('tr-setup-notes');if(notes)draft.notes=notes.value}
function setup(m){
 const d=draft,t=d.trip,hasDates=!!(t.start_date&&t.end_date);
 setTitle(d.isNew?'Add packing':'Edit packing');
 m.innerHTML='<section class="tr-setup"><div class="tr-setup-bar"><button type="button" data-tr="setup-back" aria-label="Back">‹</button><button type="button" data-tr="setup-save" '+(busy?'disabled':'')+'>Done</button></div><label class="tr-heading" for="tr-setup-name">Packing name</label><input id="tr-setup-name" class="tr-field" placeholder="e.g. Italy trip" value="'+esc(t.name)+'"><h3>Location</h3><div class="tr-city-search"><input class="tr-field" id="tr-setup-city" placeholder="Search city" value="'+esc(d.search)+'"><button type="button" data-tr="setup-search">Search</button></div><div id="tr-setup-results">'+(d.status?'<p class="small">'+esc(d.status)+'</p>':'')+d.results.map((p,i)=>'<button type="button" class="tr-city-result" data-tr="setup-city" data-arg="'+i+'">'+esc(p.name)+'</button>').join('')+'</div><div class="tr-location-list">'+d.places.map((r,i)=>'<div class="tr-location-row"><div><strong>'+esc(r.place.name)+'</strong><button type="button" class="tr-range-link" data-tr="setup-location-dates" data-arg="'+i+'" '+(!hasDates?'disabled':'')+'>'+esc(r.start&&r.end?dateText(r.start)+' – '+dateText(r.end):'Assign dates')+'</button></div><button type="button" data-tr="setup-remove-city" data-arg="'+i+'" aria-label="Remove destination">×</button></div>').join('')+'</div><h3>Schedule</h3><button type="button" class="tr-field tr-schedule" data-tr="setup-calendar"><span aria-hidden="true">▦</span> '+esc(hasDates?dateText(t.start_date)+' – '+dateText(t.end_date):'When are you leaving?')+'</button><h3>Cover image</h3><div class="tr-cover-preview">'+(t.cover?'<img src="'+esc(t.cover)+'" alt="Trip cover">':'<span>No cover image yet</span>')+'</div>'+(d.coverChoices?.length>1?'<div class="tr-cover-actions" style="justify-content:center;align-items:center"><button type="button" data-tr="setup-cover-prev" aria-label="Previous city photo">‹</button><span class="small">'+(d.coverIndex+1)+' / '+d.coverChoices.length+'</span><button type="button" data-tr="setup-cover-next" aria-label="Next city photo">›</button></div>':'')+(d.coverInfo?.source?'<p class="tr-credit"><a href="'+esc(d.coverInfo.source)+'" target="_blank" rel="noopener noreferrer">Image source and license</a></p>':'')+'<div class="tr-cover-actions"><label class="tr-photo-label">Choose photo<input type="file" id="tr-setup-photo" accept="image/*"></label><button type="button" data-tr="setup-auto-cover" '+(!d.places.length?'disabled':'')+'>Browse city photos</button>'+(t.cover?'<button type="button" data-tr="setup-clear-cover">Remove</button>':'')+'</div><p id="tr-cover-status" class="small"></p><h3>Notes</h3><textarea class="tr-field" id="tr-setup-notes" rows="3" placeholder="Optional notes">'+esc(d.notes)+'</textarea></section>';
 document.getElementById('tr-setup-city').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();searchDraftCity()}};
 document.getElementById('tr-setup-photo').onchange=async e=>{const file=e.target.files[0];if(!file)return;draftField();const ref=draft,request=++coverRequest;try{const photo=await cover(file);if(draft!==ref||request!==coverRequest)return;ref.coverChoices=[];ref.trip.cover=photo;ref.coverMode='manual';ref.coverInfo=null;render()}catch(err){alert(err.message)}};
}
async function searchDraftCity(){if(!draft)return;draftField();const ref=draft,query=document.getElementById('tr-setup-city')?.value.trim();if(!query)return;ref.search=query;ref.status='Searching…';ref.results=[];render();try{const matches=await searchDestinations(query);if(draft!==ref||ref.search!==query)return;draftField();ref.results=matches;ref.status=ref.results.length?'':'No matching cities';render()}catch(e){if(draft===ref){ref.status=e.message;render()}}}
function firstPlace(d){return [...d.places].sort((a,b)=>(a.start||'9999').localeCompare(b.start||'9999'))[0]?.place}
function coverStep(delta){if(!draft?.coverChoices?.length)return;draftField();const d=draft;d.coverIndex=(d.coverIndex+delta+d.coverChoices.length)%d.coverChoices.length;const item=d.coverChoices[d.coverIndex];d.trip.cover=item.url;d.coverInfo={mode:'auto',source:item.source,place:d.coverPlace};d.coverMode='auto';render()}
async function autoCover(){if(!draft)return;draftField();const ref=draft,p=firstPlace(ref);if(!p)return;const request=++coverRequest;ref.coverMode='auto';ref.coverChoices=[];ref.coverIndex=0;ref.coverPlace=p.name;ref.trip.cover=null;ref.coverInfo=null;render();const status=document.getElementById('tr-cover-status');if(status)status.textContent='Finding city photos…';try{
 const city=p.city||p.name.split(',')[0],country=p.country||p.name.split(',').at(-1).trim();
 const wiki=async params=>json('https://en.wikipedia.org/w/api.php?'+new URLSearchParams({...params,format:'json',origin:'*'}));
 const result=await wiki({action:'query',titles:city+'|'+city+', '+country+'|'+p.name.split(',').slice(0,2).join(','),redirects:'1',prop:'coordinates|pageprops',ppprop:'disambiguation'});
 const norm=v=>String(v).toLowerCase().replace(/[^a-z0-9]/g,'');
 const page=Object.values(result.query?.pages||{}).find(x=>!x.missing&&x.pageprops?.disambiguation===undefined&&x.coordinates?.some(c=>Math.hypot(c.lat-p.lat,(c.lon-p.lon)*Math.cos(p.lat*Math.PI/180))<.5)&&[city,city+', '+country,p.name.split(',').slice(0,2).join(',')].some(n=>norm(n)===norm(x.title)));
 if(!page)throw Error('No verified city article found');
 const scenic=/skyline|panoram|cityscape|aerial|city view|downtown|waterfront|harbou?r|bridge|architecture|street|square|landmark|tower|skyscraper|cathedral|palace|city hall|park|montage|overview/i;
 const unsafe=/shoot|gunman|gunfire|murder|massacre|attack|terror|suspect|victim|crime|police|arrest|weapon|disaster|explosion|firearm|portrait|headshot|mugshot|protest|riot|warfare|military|memorial|cemetery|funeral/i;
 const commons=async params=>json('https://commons.wikimedia.org/w/api.php?'+new URLSearchParams({...params,format:'json',origin:'*'}));
 const data=await wiki({action:'query',pageids:String(page.pageid),prop:'images',imlimit:'max'});
 const names=(Object.values(data.query?.pages||{})[0]?.images||[]).map(x=>x.title).filter(n=>/\.(jpe?g|png|webp)$/i.test(n)&&scenic.test(n)&&!unsafe.test(n)).sort((a,b)=>Number(/skyline|panoram|cityscape|aerial|montage/i.test(b))-Number(/skyline|panoram|cityscape|aerial|montage/i.test(a))).slice(0,35);
 if(!names.length)throw Error('No suitable scenic city photos found');
 const files=await commons({action:'query',titles:names.join('|'),prop:'imageinfo',iiprop:'url|size|extmetadata',iiurlwidth:'900'});
 const choices=Object.values(files.query?.pages||{}).flatMap(x=>{const i=x.imageinfo?.[0],meta=i?.extmetadata||{};const desc=[x.title,meta.ImageDescription?.value,meta.ObjectName?.value,meta.Categories?.value].join(' ').replace(/<[^>]*>/g,' ');if(!i?.thumburl||!i.descriptionurl||i.width<600||i.width/i.height<1.15||unsafe.test(desc)||!meta.LicenseShortName?.value)return [];return [{url:i.thumburl,source:i.descriptionurl,title:x.title}]});
 choices.sort((a,b)=>Number(/skyline|panoram|cityscape|aerial/i.test(b.title))-Number(/skyline|panoram|cityscape|aerial/i.test(a.title)));
 if(!choices.length)throw Error('No suitable scenic city photos found');
 if(draft!==ref||request!==coverRequest||ref.coverMode!=='auto')return;ref.coverChoices=choices.slice(0,12);ref.coverIndex=0;coverStep(0);
 }catch(e){if(draft===ref&&request===coverRequest){const el=document.getElementById('tr-cover-status');if(el)el.textContent=e.message+'. You can upload your own photo.'}}}
function openCalendar(index=null){draftField();const t=draft.trip,r=index===null?t:draft.places[index];const a=index===null?t.start_date:r.start,b=index===null?t.end_date:r.end;const initial=new Date((a||t.start_date||dateKey(new Date()))+'T12:00:00');calendarState={index,a:a||'',b:b||'',month:new Date(initial.getFullYear(),initial.getMonth(),1),picking:false};render()}
function calendar(m){const c=calendarState,t=draft.trip,mo=c.month,y=mo.getFullYear(),n=mo.getMonth(),offset=new Date(y,n,1).getDay(),cells=Array.from({length:42},(_,i)=>new Date(y,n,1-offset+i));setTitle(c.index===null?'Schedule':'Destination dates');m.innerHTML='<section class="tr-calendar"><div class="tr-setup-bar"><button type="button" data-tr="calendar-back" aria-label="Back">‹</button></div><div class="tr-month"><strong>'+esc(mo.toLocaleDateString('en-US',{month:'long',year:'numeric'}))+'</strong><button type="button" data-tr="calendar-prev" aria-label="Previous month">‹</button><button type="button" data-tr="calendar-next" aria-label="Next month">›</button></div><div class="tr-calendar-grid">'+['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map(x=>'<span class="tr-weekday">'+x+'</span>').join('')+cells.map(d=>{const k=dateKey(d),selected=k===c.a||k===c.b,range=c.a&&c.b&&k>=c.a&&k<=c.b,disabled=c.index!==null&&(k<t.start_date||k>t.end_date);return '<button type="button" data-tr="calendar-day" data-arg="'+k+'" class="'+(d.getMonth()!==n?'tr-other-month ':'')+(range?'tr-in-range ':'')+(selected?'tr-selected':'')+'" '+(disabled?'disabled':'')+' aria-pressed="'+!!selected+'"><span>'+d.getDate()+'</span></button>'}).join('')+'</div><p class="tr-cal-hint">'+(c.picking?'Select the end date':'Tap a start date, then an end date')+'</p><button class="primary tr-calendar-done" data-tr="calendar-done" '+(!c.a?'disabled':'')+'>'+esc(c.a?dateText(c.a)+(c.b&&c.b!==c.a?' – '+dateText(c.b):'')+' | Done':'Done')+'</button></section>'}
function finishCalendar(){const c=calendarState,t=draft.trip;if(!c.a)return;const b=c.b||c.a;if(dates(c.a,b).length>=366){alert('Select at most 365 days.');return}if(c.index===null){const oldA=t.start_date,oldB=t.end_date;t.start_date=c.a;t.end_date=b;for(const r of draft.places){if(draft.places.length===1||!r.start||!r.end||(r.start===oldA&&r.end===oldB)){if(draft.places.length===1){r.start=c.a;r.end=b}else{r.start=r.end=''}}else{r.start=r.start<c.a?c.a:r.start;r.end=r.end>b?b:r.end;if(r.start>r.end)r.start=r.end=''}}}else{const r=draft.places[c.index];r.start=c.a;r.end=b}calendarState=null;render();if(draft.coverMode==='auto'&&firstPlace(draft)?.name!==draft.coverInfo?.place)autoCover()}
function saveDraft(){draftField();const d=draft,t=d.trip;if(!t.name.trim()||!t.start_date||!t.end_date||!d.places.length){alert('Enter a packing name, destination and schedule.');return}const mapping={};for(const r of d.places){if(!r.start||!r.end||r.start<t.start_date||r.end>t.end_date){alert('Assign dates to every destination.');return}for(const k of dates(r.start,r.end)){if(mapping[k]&&!samePlace(mapping[k],r.place)){alert('Destination ranges overlap on '+dateText(k)+'. Adjust the ranges.');return}mapping[k]=r.place}}if(dates(t.start_date,t.end_date).some(k=>!mapping[k])){alert('Assign a destination to every trip day.');return}mutate(async()=>{const next=structuredClone(t);next.name=next.name.trim();next.plan.days={...Object.fromEntries(Object.entries(next.plan.days||{}).filter(([k])=>k<next.start_date||k>next.end_date)),...mapping};next.plan.notes=d.notes;next.plan.coverInfo=d.coverInfo||{mode:d.coverMode};await save(next);++coverRequest;draft=null;calendarState=null;active=next.id;view='days'})}
async function cover(file){const url=URL.createObjectURL(file);try{const im=new Image();im.src=url;await im.decode();const scale=Math.min(1,850/Math.max(im.width,im.height));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.width*scale));c.height=Math.max(1,Math.round(im.height*scale));c.getContext('2d').drawImage(im,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.78)}finally{URL.revokeObjectURL(url)}}
function assign(t,date){modal('<h3>Assign destination</h3><form id="tr-location"><label>From<input name="start" type="date" min="'+t.start_date+'" max="'+t.end_date+'" value="'+esc(date||t.start_date)+'" required></label><label>Through<input name="end" type="date" min="'+t.start_date+'" max="'+t.end_date+'" value="'+esc(date||t.end_date)+'" required></label><label>Search city<input name="city" required placeholder="Padua"></label><button class="primary" type="submit">Find destinations</button>'+button('Cancel','cancel')+'<div id="tr-choices"></div></form>');
 document.getElementById('tr-location').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.target),a=f.get('start'),b=f.get('end'),box=document.getElementById('tr-choices');if(a>b||a<t.start_date||b>t.end_date){box.textContent='Invalid date range';return}box.textContent='Searching…';try{const matches=await searchDestinations(f.get('city'));box.replaceChildren();for(const place of matches){const el=document.createElement('button');el.type='button';el.className='secondary';el.textContent=place.name;el.onclick=()=>mutate(async()=>{const n=structuredClone(current());for(const d of dates(a,b))n.plan.days[d]=place;await save(n);closeModal()});box.append(el)}if(!box.children.length)box.textContent='No matching cities'}catch(err){box.textContent=err.message}};
}
function wear(o){const items=[...new Set(o.slots.flatMap(s=>s.codes))].map(c=>state.items.find(g=>g.item_code===c)).filter(Boolean);if(!items.length)return alert('No original garments available.');if(!confirm('Record one wear for '+items.length+' garments?'))return;for(const g of items)g.wear_count=Math.max(0,Number(g.wear_count)||0)+1;persist();alert('Recorded wear.')}
// Match the Stylist's lower outfit comfort temperature (all insulating layers).
const insulatingRoles=new Set(['top','dress','bottom','shoe','tights','outer','scarf','gloves','hat']);
function outfitMinimum(o){
 const target=window.wardrobeStylistRules?.target;
 if(!Number.isFinite(target))return null;
 const items=new Map(state.items.map(g=>[g.item_code,g]));
 const selected=new Set(o.slots.filter(s=>insulatingRoles.has(s.role)).flatMap(s=>s.codes));
 if(!selected.size)return null;
 let warmth=0;
 for(const code of selected){const g=items.get(code);if(!g)return null;warmth+=estimatedClo(g)*25}
 return Number.isFinite(warmth)?target-warmth:null;
}
function outfitDelta(o,hours){
 const scheduled=window.wardrobeScheduledTemperatures?.(o.date,o.activities||[],hours)||[];
 const low=scheduled.length?Math.min(...scheduled):null;
 const min=outfitMinimum(o);
 if(min===null||!Number.isFinite(low))return null;
 const delta=Number((low-min).toFixed(1));
 return {text:(delta>0?'+':'')+(delta===0?'0.0':delta.toFixed(1))+'°F',outsideBand:Math.abs(delta)>5,cold:delta<-5,description:'Scheduled minimum '+low.toFixed(1)+'°F minus outfit minimum '+min.toFixed(1)+'°F'};
}
// Daily umbrella outlook uses the same hourly forecast as the day header.
// Do not treat snowfall or a missing climate precipitation field as rain.
function travelRainExpected(hours){
 let known=false;
 for(const w of hours||[]){
  if(!w)continue;
  if(w.code!=null||Number.isFinite(w.precipMm)||Number.isFinite(w.rain))known=true;
  const code=w.code;
  if([51,53,55,56,57,61,63,65,66,67,80,81,82,95,96,99].includes(code))return true;
  if([71,73,75,77,85,86].includes(code)||Number(w.snow)>0)continue;
  if(Number.isFinite(w.precipMm)&&w.precipMm>0.2||Number.isFinite(w.rain)&&w.rain>=70)return true;
 }
 return known?false:null;
}
function paintTravelRain(el,expected){
 if(!el)return;
 el.hidden=expected===false;
 el.textContent=expected===true?'Bring an umbrella!':expected===null?'Rain forecast unavailable':'';
 el.classList.toggle('tr-rain-unknown',expected===null);
}
const deltaMarker=o=>'<span class="tr-outfit-delta" data-tr-delta="'+esc(o.id)+'" style="display:none;margin-left:auto;font-weight:600;white-space:nowrap;flex-shrink:0"></span>';
function outfit(o,showDelta=false){return card('<div style="display:flex;align-items:flex-start;gap:4px"><strong>'+esc(o.activities.map(a=>a.type+' '+a.start+':00–'+a.end+':00').join(' · '))+'</strong>'+(showDelta?deltaMarker(o):'')+'</div><div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(68px,1fr));gap:6px;margin:8px 0">'+o.slots.flatMap(s=>s.codes).map(img).join('')+'</div>'+'<div class="tr-outfit-actions" style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">'+button('Edit outfit','edit-outfit',o.id).replace('class="secondary"','class="secondary" style="grid-column:1/-1"')+button("I'm wearing this",'wear',o.id)+button('Remove outfit','remove-outfit',o.id)+'</div>')}
// Manual travel outfit edits are isolated until Save, and use wardrobe codes.
// Keep the existing role/layer representation for warmth and packing tools.
const editRole=g=>({Tops:'top',Dresses:'dress',Pants:'bottom',Skirts:'bottom',Shoes:'shoe',Outerwear:'outer',Bags:'bag',Specialty:'specialty'})[g?.category]||
 ({Scarves:'scarf',Gloves:'gloves',Hats:'hat',Tights:'tights',Jewelry:'jewelry',Belts:'belt','Hair accessories':'hair'})[g?.subcategory]||null;
const editGarment=c=>state.items.find(g=>g.item_code===c);
function removeEditCode(slots,i,j){
 const slot=slots[i];slot.codes.splice(j,1);
 if(!slot.codes.length)slots.splice(i,1);
 else if(slot.codes.length===1)slot.role=editRole(editGarment(slot.codes[0]))||slot.role;
}
function addEditCode(slots,g,index=slots.length){
 const role=editRole(g);if(!role||slots.some(s=>s.codes.includes(g.item_code)))return;
 if(role==='top'||role==='dress'){
  for(const s of slots){
   if(!['top','dress'].includes(s.role)||s.codes.length!==1)continue;
   const other=editGarment(s.codes[0]);if(!other)continue;
   const pair=layerDirections(other,g)[0];
   if(pair){s.codes=pair.map(x=>x.item_code);s.role=editRole(pair[0]);return;}
  }
 }
 slots.splice(Math.min(index,slots.length),0,{role,codes:[g.item_code]});
}
function replaceEditCode(slots,i,j,g){
 const slot=slots[i],old=slot.codes[j];
 if(old===g.item_code||slots.some(s=>s.codes.includes(g.item_code)))return;
 if(slot.codes.length===1){slots[i]={role:editRole(g),codes:[g.item_code]};return;}
 // Preserve a valid layered top/dress pair, or keep the pieces as separate slots.
 const other=editGarment(slot.codes[j===0?1:0]);
 const pairs=other?layerDirections(other,g):[];
 if(pairs.length){slot.codes=pairs[0].map(x=>x.item_code);slot.role=editRole(pairs[0][0]);return;}
 removeEditCode(slots,i,j);addEditCode(slots,g,i+(j===0?0:1));
}
function openOutfitEditor(t,id){
 const original=plan(t).outfits.find(o=>o.id===id);if(!original||busy)return;
 const edited=structuredClone(original),snapshot=JSON.stringify(original);
 let saving=false,pick=null;
 const itemName=c=>editGarment(c)?.name||c+' (unavailable)';
 function options(values,selected){return values.map(v=>'<option value="'+esc(v)+'" '+(v===selected?'selected':'')+'>'+esc(v==='Other'?'Accessories':v)+'</option>').join('')}
 function paint(){
  modal('<h3>Edit outfit</h3><p class="small">'+esc(nice(edited.date))+' · '+esc(edited.activities.map(a=>a.type+' '+a.start+':00–'+a.end+':00').join(' · '))+'</p>'+
   '<div id="tr-editor-items" style="display:grid;gap:8px">'+edited.slots.flatMap((s,i)=>s.codes.map((c,j)=>{
    const g=editGarment(c);return '<div style="display:grid;grid-template-columns:54px minmax(0,1fr);gap:10px;align-items:center;border:1px solid #e5e5e5;border-radius:10px;padding:8px">'+
    (g?'<img loading="lazy" src="'+esc(image(g))+'" alt="" style="width:54px;height:64px;object-fit:contain">':'<span></span>')+
    '<div style="min-width:0"><strong style="overflow-wrap:anywhere">'+esc(itemName(c))+'</strong><div style="display:flex;gap:6px;margin-top:5px"><button class="secondary" type="button" data-tr-edit="replace" data-i="'+i+'" data-j="'+j+'">Replace</button><button class="secondary" type="button" data-tr-edit="remove" data-i="'+i+'" data-j="'+j+'">Remove</button></div></div></div>';
   })).join('')+'</div>'+
   '<button type="button" class="secondary" style="width:100%;margin-top:10px" data-tr-edit="add">+ Add garment</button>'+
   '<p class="small">Manual edits update this outfit and the trip wardrobe. Stylist compatibility and weather rules are not enforced; check the temperature difference after saving.</p>'+
   '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><button type="button" class="secondary" data-tr-edit="cancel">Cancel</button><button type="button" class="primary" data-tr-edit="save" '+(!edited.slots.length?'disabled':'')+'>Save outfit</button></div>');
  bind();
 }
 function choose(i=null,j=null){
  const old=i===null?null:editGarment(edited.slots[i].codes[j]);
  pick={i,j,category:old?.category||'All',sub:'All'};
  modal('<h3>'+ (i===null?'Add garment':'Replace garment')+'</h3>'+
   (i===null?'':'<p class="small">Replacing '+esc(itemName(edited.slots[i].codes[j]))+'</p>')+
   '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><label>Category<select id="tr-edit-cat">'+options(['All',...Object.keys(WARDROBE_CATEGORIES)],pick.category)+'</select></label><label>Type<select id="tr-edit-sub"></select></label></div>'+
   '<input id="tr-edit-search" type="search" placeholder="Search wardrobe" aria-label="Search wardrobe" style="width:100%;margin:8px 0">'+
   '<div id="tr-edit-choices" style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;max-height:48dvh;overflow:auto"></div>'+
   '<button type="button" class="secondary" style="width:100%;margin-top:10px" data-tr-edit="back">Back to outfit</button>');
  const cat=document.getElementById('tr-edit-cat'),sub=document.getElementById('tr-edit-sub'),search=document.getElementById('tr-edit-search'),box=document.getElementById('tr-edit-choices');
  function showItems(){
   const used=new Set(edited.slots.flatMap(s=>s.codes)),query=search.value.trim().toLowerCase();
   const available=state.items.filter(g=>editRole(g)&&!used.has(g.item_code)&&!window.isWardrobeArchived?.(g)&&
    (cat.value==='All'||g.category===cat.value)&&(sub.value==='All'||g.subcategory===sub.value)&&
    [g.name,g.brand,g.category,g.subcategory].join(' ').toLowerCase().includes(query));
   box.innerHTML=available.map(g=>'<button type="button" class="secondary" data-tr-edit="choose" data-code="'+esc(g.item_code)+'" style="min-width:0;display:grid;gap:4px;align-content:start;justify-items:center;padding:6px;margin:0"><img loading="lazy" src="'+esc(image(g))+'" alt="" style="width:100%;height:78px;object-fit:contain"><span style="font-size:12px;overflow-wrap:anywhere">'+esc(g.name)+'</span></button>').join('')||'<p class="small" style="grid-column:1/-1">No matching garments.</p>';
  }
  function showTypes(){sub.innerHTML=options(['All',...(WARDROBE_CATEGORIES[cat.value]||[])],'All');showItems()}
  cat.onchange=showTypes;sub.onchange=showItems;search.oninput=showItems;
  showTypes();bind();
 }
 function bind(){
  document.querySelector('#modalroot .modal').onclick=async e=>{
   const b=e.target.closest('[data-tr-edit]');if(!b||saving)return;
   const i=Number(b.dataset.i),j=Number(b.dataset.j);
   switch(b.dataset.trEdit){
    case 'replace':choose(i,j);break;
    case 'remove':removeEditCode(edited.slots,i,j);paint();break;
    case 'add':choose();break;
    case 'back':paint();break;
    case 'choose':{
     const g=editGarment(b.dataset.code);if(!g||!editRole(g)||edited.slots.some(s=>s.codes.includes(g.item_code)))return;
     if(pick.i===null)addEditCode(edited.slots,g);else replaceEditCode(edited.slots,pick.i,pick.j,g);
     paint();break;
    }
    case 'cancel':closeModal();break;
    case 'save':{
     if(busy||!edited.slots.length)return;
     saving=busy=true;b.disabled=true;b.textContent='Saving…';
     try{
      const latest=find(t.id),next=latest&&structuredClone(latest),idx=next?.plan.outfits.findIndex(o=>o.id===id)??-1;
      if(idx<0||JSON.stringify(next.plan.outfits[idx])!==snapshot)throw Error('This outfit has changed. Cancel and reopen the editor.');
      next.plan.outfits[idx]=edited;
      await save(next);closeModal();if(state.page==='travel')render();
     }catch(err){alert(err.message||String(err));b.disabled=false;b.textContent='Save outfit'}
     finally{saving=busy=false}
     break;
    }
   }
  };
 }
 paint();
}

// Packing optimizer: reduce the union of selected outfit codes, without adding
// new garments, touching manual packing entries, or changing the user's wardrobe.
const packRank=g=>({Outerwear:0,Shoes:1,Pants:2,Skirts:2,Tops:3,Dresses:3,Bags:4,Other:5})[g?.category]??6;
const packCodes=o=>o.slots.flatMap(s=>s.codes);
const packingEligible=o=>new Set(packCodes(o)).size>2;
const packingProtected=outfits=>new Set(outfits.filter(o=>!packingEligible(o)).flatMap(packCodes));
const packMin=(o,items)=>{
 const target=window.wardrobeStylistRules?.target;
 const gs=[...new Set(o.slots.filter(s=>insulatingRoles.has(s.role)).flatMap(s=>s.codes))].map(c=>items.get(c));
 if(!Number.isFinite(target)||!gs.length||gs.some(g=>!g))return null;
 const val=target-gs.reduce((sum,g)=>sum+estimatedClo(g)*25,0);
 return Number.isFinite(val)?val:null;
};
const packingTolerance=()=>window.wardrobeStylistRules?.tolerance??2.2;
const packingYield=()=>new Promise(resolve=>setTimeout(resolve,0));
let packingSession=null;
const packingLive=s=>packingSession===s&&state.page==='travel'&&active===s.tripId&&!!document.getElementById('tr-pack-optimizer');
const packingSigned=x=>(x>0?'+':'')+x.toFixed(1)+'°F';
// Store the actual changes rather than the target item, so the same rejected
// proposal cannot reappear under another target, but a different proposal may.
function packingSignature(replacements){
 return JSON.stringify(replacements.map(({original,next})=>[original.id,original.slots.flatMap((slot,i)=>slot.codes.flatMap((c,j)=>c===next.slots[i].codes[j]?[]:[[slot.role,i,j,c,next.slots[i].codes[j]]]))]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))));
}
const rejectedPacking=p=>Array.isArray(p.packingRejected)?p.packingRejected.filter(x=>typeof x==='string'):[];
function packingValid(o,hours,items,baseline){
 const min=packMin(o,items);
 return Number.isFinite(min)&&Number.isFinite(baseline)&&Math.abs(min-baseline)<=packingTolerance()+1e-8&&window.validateTravelPackingOutfit(o,hours,items);
}
// Search the fewest changed garment positions first. Every position keeps its
// category and original slot/layer structure; the Stylist checks the complete look.
async function packingReplacement(o,target,pool,items,hours,s){
 if(!packingEligible(o))return null;
 const positions=o.slots.flatMap((slot,i)=>slot.codes.map((c,j)=>({i,j,c})));
 if(positions.some(p=>!items.has(p.c)))return null;
 const draft=structuredClone(o),baseline=s.baselines.get(o.id);
 if(!Number.isFinite(baseline))return null;
 const choices=positions.map(p=>pool.filter(c=>c!==target&&c!==p.c&&items.get(c)?.category===items.get(p.c)?.category&&(
  items.get(p.c).category!=='Other'||items.get(c).subcategory===items.get(p.c).subcategory)));
 const mandatory=positions.map(p=>p.c===target);
 const required=mandatory.filter(Boolean).length;
 const maxChanges=Math.min(2,positions.length);
 let nodes=0,checked=0,limited=false;
 const suffix=mandatory.map((_,i)=>mandatory.slice(i).filter(Boolean).length);
 async function dfs(i,left,used){
  if(!packingLive(s))return null;
  if(++nodes%180===0){await packingYield();if(!packingLive(s))return null;}
  if(nodes>24000||checked>=1600){limited=true;return null;}
  if(i===positions.length){
   if(left!==0)return null;
   checked++;
   const min=packMin(draft,items);
   if(!Number.isFinite(min)||Math.abs(min-baseline)>packingTolerance()+1e-8)return null;
   return packingValid(draft,hours,items,baseline)?structuredClone(draft):null;
  }
  if(left<suffix[i]||left>positions.length-i)return null;
  const p=positions[i], opts=mandatory[i]?choices[i]:[p.c,...choices[i]];
  for(const c of opts){
   if(used.has(c))continue;
   const changed=c!==p.c;if(changed&&left===0)continue;
   draft.slots[p.i].codes[p.j]=c;used.add(c);
   const result=await dfs(i+1,left-Number(changed),used);
   used.delete(c);draft.slots[p.i].codes[p.j]=p.c;
   if(result)return result;
   if(limited||!packingLive(s))break;
  }
  return null;
 }
 for(let count=required;count<=maxChanges&&!limited;count++){
  const found=await dfs(0,count,new Set());if(found)return found;
 }
 if(limited||positions.length>maxChanges)s.limited=true;
 return null;
}
function packingItem(c,items){
 const g=items.get(c);
 return '<div style="text-align:center;min-width:0"><img alt="" src="'+esc(g?image(g):'')+'" style="width:100%;height:76px;object-fit:contain"><div style="font-size:12px;overflow-wrap:anywhere">'+esc(g?.name||c)+'</div></div>';
}
function packingPaint(s,html){
 if(!packingLive(s))return;
 document.getElementById('tr-pack-body').innerHTML=html;
}
function openPackingOptimizer(t){
 if(busy)return;
 if(!window.validateTravelPackingOutfit){alert('Please refresh to load the latest Stylist version.');return}
 const items=new Map(state.items.map(g=>[g.item_code,g]));
 const s={tripId:t.id,baselines:new Map(plan(t).outfits.map(o=>[o.id,packMin(o,items)])),limited:false,sessionBusy:false,proposal:null};
 packingSession=s;
 modal('<div id="tr-pack-optimizer"><div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><h3 style="margin:0">Optimize packing</h3><button type="button" class="secondary" id="tr-pack-close" aria-label="Close optimizer">Close</button></div><div id="tr-pack-body" aria-live="polite"></div></div>');
 const host=document.getElementById('tr-pack-optimizer');
 host.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b||packingSession!==s)return;
  if(b.id==='tr-pack-close'){if(!s.sessionBusy){packingSession=null;closeModal()}return;}
  if(s.sessionBusy)return;
  if(b.id==='tr-pack-reject'&&s.proposal){await rejectPackingSuggestion(s);return;}
  if(b.id==='tr-pack-restart'){await findPackingSuggestion(s);return;}
  if(b.id==='tr-pack-approve'&&s.proposal)await approvePackingSuggestion(s);
 });
 findPackingSuggestion(s);
}
async function findPackingSuggestion(s){
 if(!packingLive(s))return;
 s.proposal=null;s.limited=false;
 const t=current(),p=plan(t),items=new Map(state.items.map(g=>[g.item_code,g])),outfits=p.outfits;
 // Small outfits stay intact and their garment codes remain packed.
 const eligible=outfits.filter(packingEligible),protectedCodes=packingProtected(outfits);
 const frequency=new Map();for(const o of eligible)for(const c of new Set(packCodes(o)))frequency.set(c,(frequency.get(c)||0)+1);
 const pool=[...frequency.keys()].filter(c=>items.has(c)&&!window.isWardrobeArchived?.(items.get(c))).sort((a,b)=>frequency.get(b)-frequency.get(a)||a.localeCompare(b));
 const rejected=new Set(rejectedPacking(p));
 const targets=pool.filter(c=>!p.manual.includes(c)&&!protectedCodes.has(c)).sort((a,b)=>packRank(items.get(a))-packRank(items.get(b))||frequency.get(a)-frequency.get(b));
 const count=codes(t).length;
 const status='<p class="small">'+count+' packed items</p>';
 const snapshot=JSON.stringify(p), weather=new Map();let unavailable=0;
 packingPaint(s,status+'<p>Checking selected outfits against current weather and approvals…</p>');
 try{
  for(let k=0;k<targets.length;k++){
   if(!packingLive(s))return;
   const target=targets[k],affected=eligible.filter(o=>packCodes(o).includes(target)), replacements=[];
   packingPaint(s,status+'<p>Checking '+(k+1)+' of '+targets.length+' · '+esc(items.get(target).name)+'</p>');
   await packingYield();
   for(const original of affected){
    if(!packingLive(s))return;
    const place=p.days[original.date];
    const allInside=original.activities?.length&&original.activities.every(a=>typeof a.insideOnly==='boolean'?a.insideOnly:a.type==='Home');
    if(!weather.has(original.date)){
     try{weather.set(original.date,allInside&&!place?[]:(place?await window.travelWeather(place,original.date):null)?.hours??null);}catch(e){weather.set(original.date,null);}
    }
    const hours=weather.get(original.date);
    if(hours===null&&!allInside){unavailable++;break;}
    const next=await packingReplacement(original,target,pool,items,hours||[],s);
    if(!next)break;
    replacements.push({original,next,hours:hours||[]});
   }
   if(replacements.length!==affected.length||!affected.length)continue;
   const next=structuredClone(t),map=new Map(replacements.map(r=>[r.original.id,r.next]));
   next.plan.outfits=next.plan.outfits.map(o=>map.get(o.id)||o);
   const after=new Set(codes(next)),removed=codes(t).filter(c=>!after.has(c));
   if(!removed.includes(target)||after.size>=count)continue;
   const signature=packingSignature(replacements);
   if(rejected.has(signature))continue;
   s.proposal={target,replacements,snapshot,signature,removed,after:after.size};
   const rows=replacements.map(({original,next})=>{
    const changes=original.slots.flatMap((slot,i)=>slot.codes.flatMap((c,j)=>c===next.slots[i].codes[j]?[]:[[c,next.slots[i].codes[j]]]));
    const minChange=packMin(next,items)-packMin(original,items);
    const day=dates(t.start_date,t.end_date).indexOf(original.date)+1;
    return '<section style="border-top:1px solid #eee;padding:10px 0"><strong>'+(day?'Day '+day+' · ':'')+esc(dateText(original.date))+'</strong><p class="small" style="margin:4px 0">'+esc(original.activities.map(a=>a.type+' '+a.start+':00–'+a.end+':00').join(' · '))+' · minimum comfort '+packingSigned(minChange)+'</p>'+changes.map(([a,b])=>'<div style="display:grid;grid-template-columns:1fr 24px 1fr;align-items:center;gap:6px;margin:8px 0">'+packingItem(a,items)+'<span style="text-align:center">→</span>'+packingItem(b,items)+'</div>').join('')+'</section>';
   }).join('');
   packingPaint(s,'<p style="margin:12px 0;color:#2d8560;font-weight:600;font-size:16px">'+count+' → '+after.size+' packed items · '+removed.length+' fewer</p>'+rows+'<p class="small">No longer needed: '+removed.map(c=>esc(items.get(c)?.name||c)).join(', ')+'</p><div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><button class="secondary" id="tr-pack-reject">Reject changes</button><button class="primary" id="tr-pack-approve">Approve changes</button></div>');
   return;
  }
  packingPaint(s,status+'<p>No more packing reductions found'+(s.limited?' with up to two substitutions per outfit':'')+'.</p>'+(unavailable?'<p class="small">Some outfits could not be checked because weather was unavailable.</p>':''));
 }catch(e){packingPaint(s,status+'<p>'+esc(e.message||'Unable to optimize packing.')+'</p><button class="secondary" id="tr-pack-restart">Try again</button>')}
}
async function rejectPackingSuggestion(s){
 if(!packingLive(s)||busy||!s.proposal)return;
 const t=current(),proposal=s.proposal;
 if(JSON.stringify(plan(t))!==proposal.snapshot){await findPackingSuggestion(s);return;}
 const next=structuredClone(t);
 next.plan.packingRejected=[...new Set([...rejectedPacking(plan(t)),proposal.signature])];
 s.sessionBusy=true;busy=true;packingPaint(s,'<p>Saving rejection…</p>');
 try{await save(next);s.proposal=null;}
 catch(e){packingPaint(s,'<p>Could not save rejection: '+esc(e.message||String(e))+'</p><button class="secondary" id="tr-pack-reject">Reject changes</button>');return;}
 finally{s.sessionBusy=false;busy=false;}
 if(packingLive(s))await findPackingSuggestion(s);
}
async function approvePackingSuggestion(s){
 if(!packingLive(s)||busy||!s.proposal)return;
 const proposal=s.proposal,t=current(),items=new Map(state.items.map(g=>[g.item_code,g]));
 if(JSON.stringify(plan(t))!==proposal.snapshot){await findPackingSuggestion(s);return;}
 const pool=new Set(plan(t).outfits.filter(packingEligible).flatMap(packCodes));
 if(packingProtected(plan(t).outfits).has(proposal.target)||!proposal.replacements.every(r=>packingEligible(r.original)&&packCodes(r.next).every(c=>pool.has(c))&&packingValid(r.next,r.hours,items,s.baselines.get(r.original.id)))){
  packingPaint(s,'<p>Outfit rules or wardrobe data changed. Please check again.</p><button class="secondary" id="tr-pack-restart">Check again</button>');return;
 }
 const next=structuredClone(t),map=new Map(proposal.replacements.map(r=>[r.original.id,r.next]));
 next.plan.outfits=next.plan.outfits.map(o=>map.has(o.id)?{...o,slots:map.get(o.id).slots}:o);
 s.sessionBusy=true;busy=true;packingPaint(s,'<p>Saving approved substitutions…</p>');
 try{await save(next);s.proposal=null;render();}
 catch(e){packingPaint(s,'<p>Could not save changes: '+esc(e.message||String(e))+'</p><button class="secondary" id="tr-pack-restart">Check again</button>');return;}
 finally{s.sessionBusy=false;busy=false;}
 if(packingLive(s))await findPackingSuggestion(s);
}
// Estimated folded/packed volumes in litres. Ranges are heuristic, not measured
// garment dimensions; bulk, fabric and compression vary.
function suitcaseVolume(g){
 if(!g)return [1,4];
 const sub=String(g.subcategory||'').toLowerCase(),name=String(g.name||'').toLowerCase(),fabric=(Array.isArray(g.materials)?g.materials.join(' '):String(g.materials||'')).toLowerCase(),desc=name+' '+fabric+' '+sub;
 const thin=/silk|chiffon|sheer|satin/.test(desc),heavy=/wool|fleece|cable.knit|boucl[eé]|chunky/.test(desc);
 switch(g.category){
  case 'Outerwear':
   if(/fur coat|shearling|genuine fur/.test(desc))return [9,15];
   if(/puffer|down jacket|quilted/.test(desc))return [5,10];
   if(/trench|coat/.test(desc))return heavy?[6,10]:/leather/.test(desc)?[5,9]:[3.5,6.5];
   if(/cardigan/.test(sub))return heavy?[1.8,3.5]:[1.2,2.5];
   if(/robe/.test(sub))return thin?[0.7,1.5]:[2,4];
   return /leather/.test(desc)?[3.5,6]:[2.5,5];
  case 'Shoes':
   if(/boot/.test(sub))return /ankle|chelsea/.test(name)?[4,6]:[6,10];
   if(/sneaker|running/.test(desc))return [3.5,5.5];
   if(/sandals|flats/.test(sub))return [1.5,3];
   return [2.5,4.5];
  case 'Tops':
   if(/sweatshirt|hoodie/.test(desc))return [1.5,2.8];
   if(/sweater/.test(sub))return heavy?[1.8,3.2]:[1.2,2.4];
   if(/tank|t-shirt|short sleeve/.test(sub))return thin?[0.3,0.6]:[0.5,0.9];
   return thin?[0.35,0.7]:[0.6,1.2];
  case 'Pants':
   if(/jeans|denim/.test(desc))return [1.5,2.8];
   if(/shorts/.test(desc))return [0.4,0.8];
   if(/pajama|lounge/.test(desc))return thin?[0.4,0.9]:[0.7,1.4];
   if(/legging/.test(sub))return [0.5,1.0];
   return heavy?[1.4,2.5]:[0.9,1.8];
  case 'Skirts':return /mini/.test(sub)?[0.35,0.8]:heavy?[1.2,2.3]:[0.7,1.5];
  case 'Dresses':return thin?[0.6,1.4]:heavy?[1.6,3.0]:[1,2.2];
  case 'Bags':return /tote|backpack/.test(desc)?[3,6]:/clutch|wallet|mini/.test(desc)?[0.5,1.2]:/leather|hobo|structured/.test(desc)?[2,4]:[1,2.5];
  case 'Other':
   if(sub==='scarves')return thin?[0.15,0.4]:heavy?[0.7,1.6]:[0.4,1];
   if(sub==='hats')return /headband/.test(name)?[0.15,0.35]:[0.4,0.9];
   if(sub==='gloves')return [0.2,0.5];
   if(sub==='tights')return [0.15,0.35];
   if(sub==='belts')return [0.15,0.4];
   if(sub==='jewelry'||sub==='hair accessories')return [0.03,0.15];
   return [0.2,0.7];
  case 'Specialty':return [0.3,1.2];
  default:return [1,3];
 }
}
function suitcaseEstimate(t,wornId,reserve,items){
 const worn=plan(t).outfits.find(o=>o.id===wornId&&o.date===t.start_date);
 const wornCodes=new Set(worn?packCodes(worn):[]);
 const packed=codes(t).filter(c=>!wornCodes.has(c)),groups=new Map();
 let low=0,high=0,unknown=0;
 for(const c of packed){
  const g=items.get(c),[l,h]=suitcaseVolume(g),category=g?.category||'Unknown';
  if(!g)unknown++;
  low+=l;high+=h;
  const group=groups.get(category)||{category,count:0,low:0,high:0,items:[]};
  group.count++;group.low+=l;group.high+=h;group.items.push({name:g?.name||c,low:l,high:h});groups.set(category,group);
 }
 return {packed:packed.length,worn:wornCodes.size,low:low+reserve,high:high+reserve,mid:(low+high)/2+reserve,garmentMid:(low+high)/2,reserve,unknown,groups:[...groups.values()].sort((a,b)=>(b.low+b.high)-(a.low+a.high))};
}
function suitcaseSummary(t){
 const first=plan(t).outfits.filter(o=>o.date===t.start_date).slice().sort((a,b)=>Math.min(...a.activities.map(x=>x.start))-Math.min(...b.activities.map(x=>x.start)))[0];
 const capacity=39,reserve=5,items=new Map(state.items.map(g=>[g.item_code,g]));
 const est=suitcaseEstimate(t,first?.id||'',reserve,items),pct=Math.round(est.mid/capacity*100);
 const fmt=v=>Number(v.toFixed(1)).toLocaleString('en-US',{maximumFractionDigits:1});
 const span=x=>Math.min(100,Math.max(0,x));
 const status=est.high<=capacity?'Likely fits':est.low>capacity?'Likely too full':'Borderline fit';
 const color=est.high<=capacity?'#2d8560':est.low>capacity?'#b42318':'#916020';
 const clothingPct=span(est.garmentMid/capacity*100),reservePct=span(Math.min(reserve/capacity*100,100-clothingPct));
 const rows=est.groups.map(g=>({name:g.category==='Other'?'Accessories':g.category,count:g.count,value:(g.low+g.high)/2}));
 rows.push({name:'Underwear, bras, socks, etc.',value:reserve});
 const max=Math.max(...rows.map(r=>r.value),1);
 return '<section class="tr-suitcase-summary" style="border:1px solid #e2e3ea;border-radius:12px;padding:16px;margin:12px 16px 20px"><h3 style="font-size:14px;color:var(--ui-secondary,#666);font-weight:600;margin:0 0 8px">Estimated suitcase usage</h3><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><strong style="font-size:22px;white-space:nowrap">'+fmt(est.mid)+' / 39 L</strong><strong style="color:'+color+';font-size:13px;text-align:right">'+status+'</strong></div><div role="img" aria-label="'+pct+' percent full" style="height:14px;border-radius:8px;background:#e5e5e5;overflow:hidden;display:flex;margin:10px 0 6px"><span style="width:'+clothingPct+'%;background:#6366a6;flex:none"></span><span style="width:'+reservePct+'%;background:#b3b9db;flex:none"></span></div><div style="display:flex;justify-content:space-between;align-items:baseline;gap:8px;font-size:12px;color:var(--ui-secondary,#666)"><span>'+fmt(est.garmentMid)+' L clothing + 5 L essentials</span><strong style="white-space:nowrap">'+pct+'% full</strong></div><div style="display:grid;gap:7px;margin:14px 0 10px;padding-top:12px;border-top:1px solid #eee">'+rows.map(r=>'<div style="display:grid;grid-template-columns:minmax(0,1.65fr) minmax(30px,1fr) 44px;align-items:center;gap:8px;font-size:12px"><span>'+esc(r.name)+(r.count?' ('+r.count+')':'')+'</span><div style="height:8px;background:#e5e5e5;border-radius:4px;overflow:hidden"><div style="width:'+span(r.value/max*100)+'%;height:100%;background:#838cac;border-radius:4px"></div></div><span style="text-align:right;white-space:nowrap">'+fmt(r.value)+' L</span></div>').join('')+'</div><p class="small" style="margin:8px 0 0">'+est.packed+' packed · '+est.worn+' worn on Day 1 · estimated range '+fmt(est.low)+'–'+fmt(est.high)+' L'+(est.unknown?' · '+est.unknown+' unknown garment(s)':'')+'</p></section>';
}
const travelWardrobeScroll={cat:0,sub:0};
function wardrobe(t){const all=codes(t);return '<div id="tr-wardrobe-grid"></div>'+all.filter(c=>!state.items.some(g=>g.item_code===c)).map(c=>card(esc(c)+' (unavailable) '+button('Remove','remove-item',c))).join('')}
function removePicker(t){modal('<h3>Remove garments from trip</h3>'+state.items.filter(g=>codes(t).includes(g.item_code)).map(g=>card(esc(g.name)+' '+button('Remove','remove-item',g.item_code))).join('')+button('Cancel','cancel'))}

function picker(t){modal('<h3>Add garments</h3><input id="tr-filter" placeholder="Search garments"><div id="tr-pick" style="max-height:55vh;overflow:auto"></div>'+button('Add selected','confirm-items','', 'primary')+button('Cancel','cancel'));const chosen=new Set(),box=document.getElementById('tr-pick');function paint(){const q=document.getElementById('tr-filter').value.toLowerCase();box.innerHTML=state.items.filter(g=>!codes(t).includes(g.item_code)&&[g.name,g.brand,g.category,g.subcategory].join(' ').toLowerCase().includes(q)).map(g=>'<label style="display:flex;align-items:center;gap:8px;padding:6px"><input type="checkbox" data-tr-check="'+esc(g.item_code)+'" '+(chosen.has(g.item_code)?'checked':'')+'><img style="width:45px;height:45px;object-fit:contain" src="'+esc(image(g))+'">'+esc(g.name)+'</label>').join('')}box.onchange=e=>{const c=e.target.dataset.trCheck;if(c)e.target.checked?chosen.add(c):chosen.delete(c)};document.getElementById('tr-filter').oninput=paint;document.querySelector('[data-tr="confirm-items"]').onclick=()=>mutate(async()=>{const n=structuredClone(current());n.plan.manual=[...new Set([...n.plan.manual,...chosen])];await save(n);closeModal()});paint()}
window.renderTravel=function(m){if(travelWeatherTimer!==null){clearInterval(travelWeatherTimer);travelWeatherTimer=null;}if(draft)return calendarState?calendar(m):setup(m);setTitle('Travel');if(!loaded){m.innerHTML='<section class="page">Loading trips…</section>';window.ensureTravelTrips().then(()=>{if(state.page==='travel')render()}).catch(e=>{if(state.page==='travel')m.innerHTML='<section class="page">'+esc(e.message)+' '+button('Retry','retry')+'</section>'});return}
 const t=current();if(!t){
 const suitcase='<svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="7" width="15" height="14" rx="2"/><path d="M9 7V4a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v3M8 8v12m7-12v12M19 15h4m-2-2v4"/></svg>';
 const shortDate=d=>new Date(d+'T12:00:00').toLocaleDateString('en-US',{month:'numeric',day:'numeric',year:'numeric'});
 m.innerHTML='<section class="travel-landing"><div class="travel-trip-grid">'+trips.map(x=>{
 const places=[...new Set(Object.entries(plan(x).days||{}).filter(([d])=>d>=x.start_date&&d<=x.end_date).map(([,p])=>p.name.split(',')[0]))];
 return '<article class="travel-trip-tile"><button type="button" class="travel-cover" data-tr="open" data-arg="'+esc(x.id)+'" aria-label="Open '+esc(x.name)+'">'+(x.cover?'<img src="'+esc(x.cover)+'" alt="">':'<span class="travel-cover-placeholder">'+suitcase+'</span>')+'</button><div class="travel-trip-meta"><button type="button" class="travel-trip-name" data-tr="open" data-arg="'+esc(x.id)+'">'+esc(x.name)+'</button><button type="button" class="travel-trip-menu" data-tr="menu" data-arg="'+esc(x.id)+'" aria-label="Trip options">⋮</button></div><div class="travel-trip-dates">'+esc(shortDate(x.start_date))+' – '+esc(shortDate(x.end_date))+'</div><div class="travel-trip-places">'+places.map(p=>'<span>'+esc(p)+'</span>').join('')+'</div></article>';
 }).join('')+'<button type="button" class="travel-create-tile" data-tr="create">'+suitcase+'<span>Create packing</span></button></div></section>';return
 }
 const p=plan(t),ds=dates(t.start_date,t.end_date),outside=p.outfits.filter(o=>!ds.includes(o.date));
 const places=[...new Set(ds.map(d=>p.days[d]?.name?.split(',')[0]).filter(Boolean))];
 const icon=(name,cls='')=>'<svg class="tr-icon '+cls+'" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+({calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',pin:'<path d="M20 10c0 5-8 11-8 11S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',refresh:'<path d="M20 5v6h-6M20 11a8 8 0 1 0 0 5"/>',note:'<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8ZM14 2v6h6M8 13h8m-8 4h5"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',cloud:'<path d="M6 19a5 5 0 1 1 .8-9.9A6 6 0 0 1 18 10a4.5 4.5 0 0 1-.5 9Z"/>',rain:'<path d="M6 16a4.5 4.5 0 1 1 1-8.9A5.5 5.5 0 0 1 17.5 8a4 4 0 0 1 0 8H6Zm2 3-1 3m5-3-1 3m5-3-1 3"/>',snow:'<path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 3 3-3m-6 16 3-3 3 3"/>',therm:'<path d="M9 14.5V5a3 3 0 0 1 6 0v9.5a5 5 0 1 1-6 0Z"/><path d="M12 10v7"/>',storm:'<path d="M6 15a4.5 4.5 0 1 1 1-8.9A5.5 5.5 0 0 1 17.5 7a4 4 0 0 1 0 8h-2M12 13l-3 5h4l-2 4"/>'}[name]||'')+'</svg>';
 const weatherIcon=w=>{if(w.label.startsWith('Climate'))return 'therm';const counts={};for(const h of w.hours){if(!h||h.code==null)continue;const c=h.code,k=c>=95?'storm':(c>=71&&c<=77||c===85||c===86)?'snow':c>=51?'rain':c>=1?'cloud':'sun';counts[k]=(counts[k]||0)+1}return Object.keys(counts).sort((a,b)=>counts[b]-counts[a])[0]||'therm'};
 const short=d=>new Date(d+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'});
 const weekday=d=>new Date(d+'T12:00:00').toLocaleDateString('en-US',{weekday:'short'});
 const daily=d=>{const i=ds.indexOf(d),place=p.days[d],outfits=p.outfits.filter(o=>o.date===d);return '<section class="tr-day"><div class="tr-day-meta"><strong class="tr-day-number">Day '+(i+1)+'</strong><span class="tr-day-date" title="'+esc(nice(d))+'"><span class="tr-date-full">'+esc(new Date(d+'T12:00:00').toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'}))+'</span><span class="tr-date-compact">'+esc(weekday(d)+', '+short(d))+'</span></span><button class="tr-day-place" type="button" data-tr="assign" data-arg="'+esc(d)+'" aria-label="Change destination">'+icon('pin')+esc(place?.name?.split(',')[0]||'Set location')+'</button><span class="tr-weather" data-tr-weather="'+esc(d)+'">'+(place?'Loading…':'')+'</span>'+(place?'<button type="button" class="tr-weather-refresh" data-tr="refresh-weather" data-arg="'+esc(d)+'" aria-label="Refresh weather">'+icon('refresh')+'</button>':'')+'</div><div class="tr-rain-notice" data-tr-rain="'+esc(d)+'" role="status" aria-live="polite" hidden></div>'+outfits.map(o=>outfit(o,!!place)).join('')+(place?'<button class="tr-add-outfit" type="button" data-tr="style" data-arg="'+esc(d)+'">Add outfit</button>':'<button class="tr-add-outfit" type="button" data-tr="assign" data-arg="'+esc(d)+'">Assign destination</button>')+'</section>'};
 setTitle(t.name);
 m.innerHTML='<section class="tr-detail"><header class="tr-hero '+(t.cover?'has-cover':'')+'">'+(t.cover?'<img class="tr-hero-image" src="'+esc(t.cover)+'" alt="">':'')+'<div class="tr-hero-shade"></div><div class="tr-hero-controls"><button type="button" data-tr="list" aria-label="All trips">‹</button><button type="button" data-tr="menu" data-arg="'+esc(t.id)+'" aria-label="Trip options">⋮</button></div><div class="tr-hero-text"><h2>'+esc(t.name)+'</h2><div>'+icon('calendar')+esc(dateText(t.start_date)+' – '+dateText(t.end_date))+'</div><div>'+icon('pin')+esc(places.join(' · ')||'No destination')+'</div>'+(p.notes?'<div class="tr-hero-notes">'+icon('note')+esc(p.notes)+'</div>':'')+(p.coverInfo?.source?'<a class="tr-hero-credit" href="'+esc(p.coverInfo.source)+'" target="_blank" rel="noopener noreferrer">Image credit</a>':'')+'</div></header><div class="tr-detail-tabs" role="tablist"><button type="button" role="tab" aria-selected="'+(view==='days')+'" class="'+(view==='days'?'active':'')+'" data-tr="days">Outfits</button><button type="button" role="tab" aria-selected="'+(view==='wardrobe')+'" class="'+(view==='wardrobe'?'active':'')+'" data-tr="wardrobe">Travel wardrobe <span>'+codes(t).length+'</span></button></div>'+(view==='wardrobe'?'<div class="tr-detail-wardrobe">'+wardrobe(t)+'</div>':ds.map(daily).join('')+(outside.length?'<section class="tr-day"><h3>Saved outfits outside current trip dates</h3>'+outside.map(o=>card(esc(nice(o.date))+outfit(o))).join('')+'</section>':'')+(p.outfits.length>1?'<div style="padding:14px 16px 0"><button class="secondary" style="width:100%" type="button" data-tr="optimize-packing">Optimize packing</button></div>':'')+(p.outfits.length||p.manual.length?suitcaseSummary(t):''))+'</section>';
 if(view==='wardrobe'){const grid=m.querySelector('#tr-wardrobe-grid');renderWardrobe(grid,state.items.filter(g=>codes(t).includes(g.item_code)));const prev=travelWardrobeScroll;grid.querySelector('.catbar').scrollLeft=prev.cat;grid.querySelector('.subbar').scrollLeft=prev.sub;grid.addEventListener('scroll',e=>{if(e.target.matches?.('.catbar'))prev.cat=e.target.scrollLeft;if(e.target.matches?.('.subbar'))prev.sub=e.target.scrollLeft},true);}
 async function paintWeather(d,force=false){
  const place=p.days[d];if(!place)return;
  const el=m.querySelector('[data-tr-weather="'+d+'"]');if(!el)return;
  const day=el.closest('.tr-day'),markers=day.querySelectorAll('[data-tr-delta]'),rain=day.querySelector('[data-tr-rain]');
  const request=Symbol();el.travelWeatherRequest=request;
  if(force)cache.delete(JSON.stringify([place.lat,place.lon,d]));
  el.textContent='Loading…';el.removeAttribute('title');el.removeAttribute('aria-label');
  if(rain){rain.hidden=true;rain.textContent='';}
  for(const marker of markers){marker.style.display='none';marker.textContent='';}
  try{
   const w=await window.travelWeather(place,d);if(!el.isConnected||el.travelWeatherRequest!==request)return;
   const vals=w.hours.map(x=>x?.temp).filter(Number.isFinite);if(!vals.length)throw Error('Weather unavailable');
   const low=Math.min(...vals);
   paintTravelRain(rain,travelRainExpected(w.hours));
   const range=Math.round(Math.max(...vals))+' / '+Math.round(low)+'°F';el.innerHTML=icon(weatherIcon(w))+esc(range);el.title=w.label;el.setAttribute('aria-label',range+'; '+w.label);
   for(const marker of markers){
    const o=p.outfits.find(o=>o.id===marker.dataset.trDelta);
    const delta=o?outfitDelta(o,w.hours):null;
    if(!delta)continue;
    marker.textContent=delta.text;marker.style.color=delta.outsideBand?'#b42318':'#2563a6';
    marker.title=delta.description;marker.setAttribute('aria-label',delta.text+'; '+delta.description+(delta.cold?'; outfit may not be warm enough':delta.outsideBand?'; outside the five-degree band':''));
    marker.style.display='inline-flex';
   }
  }catch(e){if(el.isConnected&&el.travelWeatherRequest===request){el.textContent='Weather unavailable';paintTravelRain(rain,null);}}
 }
 if(view==='days'){
  m.querySelectorAll('[data-tr="refresh-weather"]').forEach(b=>b.onclick=()=>paintWeather(b.dataset.arg,true));
  for(const d of ds)paintWeather(d);
  const detail=m.querySelector('.tr-detail');
  travelWeatherTimer=setInterval(()=>{
   if(!detail?.isConnected||state.page!=='travel'||active!==t.id||view!=='days'){clearInterval(travelWeatherTimer);travelWeatherTimer=null;return;}
   if(document.hidden)return;
   for(const d of ds){const place=p.days[d];if(!place)continue;const c=cache.get(JSON.stringify([place.lat,place.lon,d]));if(!c||Date.now()-c.at>=3600000)paintWeather(d);}
  },15*60*1000);
 }

};
window.saveTravelOutfit=(ctx,activities,slots)=>mutate(async()=>{const t=find(ctx.tripId);if(!t||!slots.length)throw Error('No outfit to save');const n=structuredClone(t);n.plan.outfits.push({id:crypto.randomUUID(),date:ctx.date,activities,slots});await save(n);active=t.id;view='days';nav('travel')});
document.addEventListener('click',e=>{const b=e.target.closest('[data-tr]');if(!b)return;const a=b.dataset.tr,v=b.dataset.arg,t=current();if(a==='setup-back'){draftField();if(confirm('Discard unsaved trip changes?')){++coverRequest;draft=null;calendarState=null;render()}return}if(a==='setup-save'){saveDraft();return}if(a==='setup-search'){searchDraftCity();return}if(a==='setup-city'){draftField();const p=draft.results[+v];if(!p)return;const first=!draft.places.length;draft.places.push({place:p,start:first?draft.trip.start_date:'',end:first?draft.trip.end_date:''});draft.search='';draft.results=[];draft.status='';render();if(first&&draft.coverMode==='auto')autoCover();return}if(a==='setup-remove-city'){draftField();draft.places.splice(+v,1);render();if(draft.coverMode==='auto'){++coverRequest;draft.trip.cover=null;draft.coverInfo=null;render();autoCover()}return}if(a==='setup-calendar'){openCalendar();return}if(a==='setup-location-dates'){openCalendar(+v);return}if(a==='setup-cover-prev'||a==='setup-cover-next'){coverStep(a==='setup-cover-prev'?-1:1);return}if(a==='setup-auto-cover'){autoCover();return}if(a==='setup-clear-cover'){draftField();++coverRequest;draft.coverChoices=[];draft.trip.cover=null;draft.coverInfo=null;draft.coverMode='manual';render();return}if(a==='calendar-back'){calendarState=null;render();return}if(a==='calendar-prev'||a==='calendar-next'){const c=calendarState;c.month=new Date(c.month.getFullYear(),c.month.getMonth()+(a==='calendar-next'?1:-1),1);render();return}if(a==='calendar-day'){const c=calendarState;if(!c.picking){c.a=v;c.b='';c.picking=true}else{if(v<c.a){c.b=c.a;c.a=v}else c.b=v;c.picking=false}render();return}if(a==='calendar-done'){finishCalendar();return}if(a==='cancel'){closeModal();return}if(a==='retry'){loaded=false;render();return}if(a==='create'){edit();return}if(a==='menu'){const trip=find(v);if(!trip)return;modal('<h3>'+esc(trip.name)+'</h3>'+button('Edit trip','edit-from-list',v)+button('Delete trip','delete',v)+button('Cancel','cancel'));return}if(a==='edit-from-list'){const trip=find(v);if(trip)edit(trip);return}if(a==='open'){active=v;view='days';render();return}if(a==='list'){active=null;render();return}if(a==='delete'){closeModal();if(confirm('Delete this trip and its plans? Original garments will not be deleted.'))mutate(async()=>{await window.travelCloud('delete',v);trips=trips.filter(x=>x.id!==v);if(active===v)active=null});return}if(!t)return;if(a==='optimize-packing'){openPackingOptimizer(t);return}if(a==='edit'){edit(t);return}if(a==='wardrobe'){view='days';window.openUnifiedTravelWardrobe(t.id);return}if(a==='days'){view=a;render();return}if(a==='assign'){assign(t,v);return}if(a==='style'){window.beginTravelStylist({tripId:t.id,date:v,place:t.plan.days[v]});return}if(a==='add-items'){picker(t);return}if(a==='remove-items'){removePicker(t);return}if(a==='item'){openItemDetail(v,'travel');return}if(a==='edit-outfit'){openOutfitEditor(t,v);return}if(a==='wear'){const o=t.plan.outfits.find(x=>x.id===v);if(o)wear(o);return}if(a==='remove-outfit'){if(confirm('Remove this outfit and its unused automatically added garments?'))mutate(async()=>{const n=structuredClone(t);n.plan.outfits=n.plan.outfits.filter(o=>o.id!==v);await save(n)});return}if(a==='remove-item'){closeModal();const affected=t.plan.outfits.filter(o=>o.slots.some(s=>s.codes.includes(v)));if(confirm('Remove garment from this trip? '+affected.length+' affected outfits will be removed. Main wardrobe remains unchanged.'))mutate(async()=>{const n=structuredClone(t);n.plan.manual=n.plan.manual.filter(c=>c!==v);n.plan.outfits=n.plan.outfits.filter(o=>!affected.some(x=>x.id===o.id));await save(n)})}});
})();