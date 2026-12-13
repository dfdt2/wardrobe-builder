/* Supabase cloud adapter. Client only uses publishable/anon key, never service role. */
(() => {
const CFGKEY='wardrobe-cloud-config-v1'; const cloud={client:null,user:null,busy:false,connected:false,ready:false,saving:false,queued:false,baselinePairs:{},baselineGarments:{},dirty:false};
const allowed=['item_code','name','category','subcategory','brand','colors','materials','pattern','occasions','seasons','style_tags','image_path','insulation_clo_estimate','wear_count','layering_role','flagged'];
const config=()=>{try{return JSON.parse(localStorage.getItem(CFGKEY))||{}}catch{return {}}};
const message=(m)=>{let el=document.getElementById('cloudmsg');if(el)el.textContent=m;console.info('[Wardrobe sync]',m)};
function getClient(){let c=config();if(!c.url||!c.key)throw Error('Enter the Supabase project URL and publishable/anon key first.');if(!window.supabase?.createClient)throw Error('Supabase library unavailable. Serve this app over HTTP(S), with internet access.');return cloud.client ||= window.supabase.createClient(c.url,c.key);}
async function login(){let email=document.getElementById('cloudemail')?.value?.trim();let password=document.getElementById('cloudpassword')?.value;if(!email||!password)throw Error('Enter email and password.');let sb=getClient();let {data,error}=await sb.auth.signInWithPassword({email,password});if(error)throw error;cloud.user=data.user;cloud.connected=true;if(localStorage.getItem('wardrobe-sync-pending')!=='1'){await loadAll();}else message('Signed in. You have pending local changes; review or back them up before loading cloud data.');}
async function signup(){let email=document.getElementById('cloudemail')?.value?.trim();let password=document.getElementById('cloudpassword')?.value;if(!email||!password)throw Error('Enter email and password.');let {data,error}=await getClient().auth.signUp({email,password});if(error)throw error;cloud.user=data.user||null;message(data.session?'Account created and signed in.':'Account created. If email confirmation is enabled, confirm the email, then sign in.');}
function safeGarment(x){normalizeOccasions([x]);let o={};for(let k of allowed)if(x[k]!==undefined)o[k]=x[k];if(o.insulation_clo_estimate==null||o.insulation_clo_estimate==='')delete o.insulation_clo_estimate; // Never overwrite cloud-calculated insulation with an old blank local value.
if(x._storage_path)o.image_path=x._storage_path;for(let k of ['image_path'])if(o[k]?.startsWith('images/'))delete o[k];return o}
// One-time metadata migration for the long/short-sleeve split and thin layering tops.
// The cloud snapshot remains the baseline so auto-sync sends only these modified fields.
function upgradeTopMetadata(items){
 const thinIntimissimi={'TOP-008':.080,'TOP-014':.090,'TOP-018':.080,'TOP-043':.090,'TOP-097':.090,'TOP-124':.090};
 // Apply the user's corrected top warmth values if the cloud still has
 // the original estimates. Leave any later, manually changed value alone.
 const warmthCorrections={
  'TOP-111':[.320,.800],'TOP-016':[.400,.780],'TOP-116':[.320,.600],
  'TOP-029':[.650,.480],'TOP-027':[.550,.470],'TOP-025':[.500,.460],
  'TOP-028':[.400,.450],'TOP-083':[.390,.450],'TOP-084':[.380,.440],
  'TOP-024':[.450,.230],'TOP-058':[.350,.240],'TOP-114':[.260,.285]
 };
 let changed=false;
 for(const x of items){
  if(x.category!=='Tops')continue;
  if(x.subcategory==='Shirt'){
   x.subcategory=/(sleeveless|halter)/i.test(x.name||'')?'Tank top':/(short.sleeve|cap.sleeve|puff.sleeve|flutter.sleeve)/i.test(x.name||'')?'Short Sleeve Shirt':'Long Sleeve Shirt';
   changed=true;
  }
  const priorAndNew=warmthCorrections[x.item_code];
  if(priorAndNew&&Math.abs(Number(x.insulation_clo_estimate)-priorAndNew[0])<.000001){
   x.insulation_clo_estimate=priorAndNew[1];
   changed=true;
  }
  const target=thinIntimissimi[x.item_code];
  if(target!==undefined&&/intimissimi/i.test(x.brand||'')&&Number(x.insulation_clo_estimate)>target){
   x.insulation_clo_estimate=target;
   changed=true;
  }
 }
 return changed;
}
// Replace only an existing garment's photo, preserving its ID, metadata and pair votes.
// Upload first; commit the garment's new storage path only after both cloud writes succeed.
window.replaceWardrobeGarmentImage=async function(itemCode,webpDataUrl){
 if(!cloud.ready||!cloud.user)throw Error('Sign in and load cloud data before editing an existing photo.');
 const garment=state.items.find(x=>x.item_code===itemCode);
 if(!garment)throw Error('Garment no longer exists.');
 if(typeof webpDataUrl!=='string'||!/^data:image\/(?:webp|png|jpeg);base64,/i.test(webpDataUrl))throw Error('Invalid edited image.');
 const sb=getClient(),{data:auth,error:authError}=await sb.auth.getUser();
 if(authError)throw authError;
 if(!auth?.user||auth.user.id!==cloud.user.id)throw Error('Your session has expired. Please sign in.');
 const uid=auth.user.id;
 // Confirm ownership and current cloud photo without touching the original garment.
 const {data:existing,error:readError}=await sb.from('garments').select('image_path').eq('owner_id',uid).eq('item_code',itemCode).maybeSingle();
 if(readError)throw readError;
 if(!existing)throw Error('This garment is not in your cloud wardrobe.');
 const response=await fetch(webpDataUrl),blob=await response.blob();
 const mime=blob.type.toLowerCase();
 const extensions={'image/webp':'webp','image/png':'png','image/jpeg':'jpg'};
 const extension=extensions[mime];
 if(!extension||!blob.size)throw Error('The edited photo could not be exported. Please try again.');
 const path=uid+'/'+encodeURIComponent(itemCode.toLowerCase())+'-edited-'+Date.now()+'.'+extension;
 const {error:uploadError}=await sb.storage.from('garment-images').upload(path,blob,{contentType:mime,upsert:false});
 if(uploadError)throw uploadError;
 const {error:updateError}=await sb.from('garments').update({image_path:path}).eq('owner_id',uid).eq('item_code',itemCode);
 if(updateError){
  await sb.storage.from('garment-images').remove([path]).catch(()=>{});
  throw updateError;
 }
 const oldPath=existing.image_path;
 const {data:publicUrl}=sb.storage.from('garment-images').getPublicUrl(path);
 garment._storage_path=path;
 garment.image_path=publicUrl.publicUrl;
 if(cloud.baselineGarments[itemCode])cloud.baselineGarments[itemCode].image_path=path;
 // The photo is already committed in Supabase. A full local cache must not
 // turn a successful cloud save into a failed photo edit.
 try{await window.writeWardrobeCache();}
 catch(error){console.warn('Photo saved in Supabase; local cache not updated',error);}
 window.dispatchEvent(new Event('wardrobe:photo-saved'));
 // An old owned image can be removed only after successful replacement.
 if(typeof oldPath==='string'&&oldPath.startsWith(uid+'/')&&oldPath!==path){
  await sb.storage.from('garment-images').remove([oldPath]).catch(()=>{});
 }
 render();
 return path;
};
// Upload new photos before putting the garment into the browser cache.
window.prepareNewGarmentPhoto=async function(garment){
 if(!garment.image_path?.startsWith('data:'))return;
 if(!cloud.ready||!cloud.user)throw Error('Sign in and load your cloud wardrobe before adding a photo.');
 const sb=getClient(),{data:auth,error:authError}=await sb.auth.getUser();
 if(authError||auth?.user?.id!==cloud.user.id)throw Error('Sign in again before adding a photo.');
 const blob=await fetch(garment.image_path).then(r=>r.blob());
 const ext={'image/webp':'webp','image/png':'png','image/jpeg':'jpg'}[blob.type];
 if(!ext||!blob.size)throw Error('Unsupported or empty garment photo.');
 const path=auth.user.id+'/'+encodeURIComponent(garment.item_code.toLowerCase())+'.'+ext;
 const {error}=await sb.storage.from('garment-images').upload(path,blob,{contentType:blob.type,upsert:false});
 if(error)throw error;
 garment._storage_path=path;
 garment.image_path=sb.storage.from('garment-images').getPublicUrl(path).data.publicUrl;
};
async function migrateEmbeddedPhotos(sb,uid){
 for(const garment of state.items){
  if(!garment.image_path?.startsWith('data:'))continue;
  const source=garment.image_path;
  const blob=await fetch(source).then(r=>r.blob());
  const ext={'image/webp':'webp','image/png':'png','image/jpeg':'jpg'}[blob.type];
  if(!ext||!blob.size)continue;
  const path=uid+'/'+encodeURIComponent(garment.item_code.toLowerCase())+'-migrated-'+Date.now()+'.'+ext;
  const {error}=await sb.storage.from('garment-images').upload(path,blob,{contentType:blob.type,upsert:false});
  if(error)throw error;
  if(garment.image_path!==source)continue;
  garment._storage_path=path;
  garment.image_path=sb.storage.from('garment-images').getPublicUrl(path).data.publicUrl;
  await window.writeWardrobeCache();
 }
}
async function uploadImages(sb,uid){let count=0;for(let x of state.items){if(!x.image_path?.startsWith('images/'))continue;let path=`${uid}/${x.item_code.toLowerCase()}.webp`;let blob=await fetch(x.image_path).then(r=>{if(!r.ok)throw Error('Cannot read '+x.image_path);return r.blob()});let {error}=await sb.storage.from('garment-images').upload(path,blob,{upsert:true,contentType:blob.type||'image/webp'});if(error)throw Error('Image upload for '+x.item_code+': '+error.message);x.image_path=path;count++}return count}
async function uploadAll(){pruneIneligiblePairs();if(!confirm('Upload the local wardrobe and pair decisions to this Supabase account? Existing matching item codes and pairs will be updated.'))return;let sb=getClient(),user=(await sb.auth.getUser()).data.user;if(!user)throw Error('Sign in first.');cloud.user=user;message('Uploading images and garments…');let n=await uploadImages(sb,user.id);let rows=state.items.map(x=>({...safeGarment(x),owner_id:user.id}));let {error}=await sb.from('garments').upsert(rows,{onConflict:'owner_id,item_code'});if(error)throw error;let {data:items,error:readerr}=await sb.from('garments').select('id,item_code').eq('owner_id',user.id);if(readerr)throw readerr;let ids=Object.fromEntries(items.map(x=>[x.item_code,x.id]));let pairs=Object.entries(state.pairs).map(([key,v])=>{let [a,b]=key.split('::').map(k=>ids[k]);if(!a||!b)return null;let [garment_a_id,garment_b_id]=[a,b].sort();return {owner_id:user.id,garment_a_id,garment_b_id,decision:v}}).filter(Boolean);if(pairs.length){let {error}=await sb.from('compatibility').upsert(pairs,{onConflict:'owner_id,garment_a_id,garment_b_id'});if(error)throw error}cloud.connected=true;cloud.ready=true;cloud.baselinePairs={...state.pairs};cloud.baselineGarments=Object.fromEntries(state.items.map(x=>[x.item_code,safeGarment(x)]));localStorage.setItem('wardrobe-sync-user',user.id);localStorage.removeItem('wardrobe-sync-pending');reportCloudCount(pairs.length,'saved');message(`Saved ${rows.length} garments, ${pairs.length} pair decisions, and ${n} images in Supabase. Auto-sync enabled.`);}
async function fetchAllRows(sb,table,columns,uid){let out=[];for(let from=0;;from+=500){const {data,error}=await sb.from(table).select(columns).eq('owner_id',uid).range(from,from+499);if(error)throw error;out.push(...(data||[]));if(!data||data.length<500)break;}return out;}
function reportCloudCount(count,status){window.wardrobeCloudCount=count;window.wardrobeSyncStatus=status;window.dispatchEvent(new Event('wardrobe:sync-status'));}
async function loadAll(){let sb=getClient(),user=(await sb.auth.getUser()).data.user;if(!user)throw Error('Sign in first.');cloud.user=user;let items=await fetchAllRows(sb,'garments','*',user.id);items.sort((a,b)=>String(a.item_code).localeCompare(String(b.item_code)));let relationships=await fetchAllRows(sb,'compatibility','garment_a_id,garment_b_id,decision',user.id);if(!items.length){message('Supabase wardrobe is empty.');}let byId=Object.fromEntries(items.map(x=>[x.id,x.item_code]));let pairs={};for(let p of relationships){let a=byId[p.garment_a_id],b=byId[p.garment_b_id];if(a&&b)pairs[pairKey(a,b)]=p.decision}
for (let x of items) {
  if (!x.image_path) continue;

  const path = x.image_path;

  if (path.startsWith('http') || path.startsWith('data:')) {
    continue;
  }

  if (path.startsWith('images/')) {
    continue;
  }

  const { data } = sb.storage.from('garment-images').getPublicUrl(path);
  x._storage_path = path;
  x.image_path = data.publicUrl;
}
normalizeOccasions(items);state.items=items;state.pairs=pairs;pruneIneligiblePairs();state.category='All';state.subcategory='All';cloud.connected=true;cloud.ready=true;cloud.baselinePairs={...state.pairs};cloud.baselineGarments=Object.fromEntries(state.items.map(x=>[x.item_code,safeGarment(x)]));const upgraded=upgradeTopMetadata(state.items);localStorage.setItem('wardrobe-sync-user',user.id);localStorage.removeItem('wardrobe-sync-pending');await window.writeWardrobeCache();if(upgraded)persist();reportCloudCount(Object.keys(state.pairs).length,'saved');render();message(`Loaded ${items.length} garments and ${Object.keys(pairs).length} decisions from Supabase. Auto-sync enabled.`)}

// Auto-sync only after a deliberate cloud load/upload. This prevents stale browser data
// from silently overwriting the cloud on sign-in.
let timer;
let deletingGarment=false;
// Cloud-first permanent deletion. Do not let the background upsert race the DELETE.
window.deleteWardrobeGarmentPermanently=async function(code){
 if(deletingGarment)throw Error('Another deletion is already in progress.');
 if(!cloud.ready||!cloud.user)throw Error('Connect and load your Supabase wardrobe before permanently deleting an item.');
 deletingGarment=true;
 clearTimeout(timer);
 try{
  // An in-flight sync must finish before deleting or it could restore this row.
  for(let i=0;cloud.saving&&i<150;i++)await new Promise(resolve=>setTimeout(resolve,100));
  if(cloud.saving)throw Error('Cloud synchronization is still busy. Please retry.');
  const sb=getClient(),{data:{user},error:authError}=await sb.auth.getUser();
  if(authError||!user||user.id!==cloud.user.id)throw Error('Your Supabase session expired. Sign in again.');
  const garment=state.items.find(x=>x.item_code===code);
  if(!garment)throw Error('Item no longer exists in the wardrobe.');
  const {data:row,error:findError}=await sb.from('garments').select('id,image_path').eq('owner_id',user.id).eq('item_code',code).maybeSingle();
  if(findError)throw findError;
  if(!row)throw Error('Item not found in Supabase. Reload cloud data before attempting deletion.');
  const {data:deleted,error:deleteError}=await sb.from('garments').delete().eq('owner_id',user.id).eq('id',row.id).eq('item_code',code).select('id');
  if(deleteError)throw deleteError;
  if(deleted?.length!==1)throw Error('Supabase did not confirm the deletion. The local item has been preserved.');
  // Foreign keys cascade-delete Trainer compatibility decisions.
  state.items=state.items.filter(x=>x.item_code!==code);
  for(const key of Object.keys(state.pairs))if(key.split('::').includes(code))delete state.pairs[key];
  delete cloud.baselineGarments[code];
  for(const key of Object.keys(cloud.baselinePairs))if(key.split('::').includes(code))delete cloud.baselinePairs[key];
  if(state.selected===code)state.selected=null;
  ensureCleanout();
  saveCleanout();
  persist();
  // Remove only an image stored under the authenticated owner's private prefix.
  // A storage error does not undo a successful database deletion.
  let imageWarning='';
  if(typeof row.image_path==='string'&&row.image_path.startsWith(user.id+'/')){
   const {error:imageError}=await sb.storage.from('garment-images').remove([row.image_path]);
   if(imageError)imageWarning=' The database entry was deleted, but its uploaded photo could not be removed: '+imageError.message;
  }
  return imageWarning;
 }finally{
  deletingGarment=false;
  if(cloud.queued){clearTimeout(timer);timer=setTimeout(()=>void drain(),300);}
 }
};
window.addEventListener('wardrobe:changed',()=>{
  if(!cloud.ready || !cloud.user)return;
  cloud.dirty=true;try{localStorage.setItem('wardrobe-sync-pending','1')}catch(error){console.warn('Pending marker could not be written',error)}reportCloudCount(window.wardrobeCloudCount??null,'pending');clearTimeout(timer);
  timer=setTimeout(()=>{cloud.queued=true;void drain();},300);
});
async function drain(){
  if(cloud.saving || deletingGarment || !cloud.queued || !cloud.ready)return;
  cloud.saving=true;cloud.queued=false;
  try{
    let sb=getClient(), user=(await sb.auth.getUser()).data.user;
    if(!user || user.id!==cloud.user.id)throw Error('Session expired. Sign in again.');
    reportCloudCount(window.wardrobeCloudCount??null,'saving');message('Saving changes…');
    await uploadImages(sb,user.id);
    await migrateEmbeddedPhotos(sb,user.id);
    const snapshot=JSON.parse(JSON.stringify({items:state.items.map(safeGarment),pairs:state.pairs}));
    // Patch only locally changed fields, preserving cloud-side edits on other fields.
    for(const row of snapshot.items){
      const baseline=cloud.baselineGarments[row.item_code];
      if(!baseline){
        const {error}=await sb.from('garments').upsert({...row,owner_id:user.id},{onConflict:'owner_id,item_code'});
        if(error)throw error;
      }else{
        const delta={};
        for(const [key,value] of Object.entries(row)){
          if(key==='item_code')continue;
          if(JSON.stringify(value)!==JSON.stringify(baseline[key]))delta[key]=value;
        }
        if(Object.keys(delta).length){
          const {error}=await sb.from('garments').update(delta).eq('owner_id',user.id).eq('item_code',row.item_code);
          if(error)throw error;
        }
      }
    }
    const changedKeys=Object.keys(snapshot.pairs).filter(k=>cloud.recovering||snapshot.pairs[k]!==cloud.baselinePairs[k]);
    const removed=Object.keys(cloud.baselinePairs).filter(k=>!(k in snapshot.pairs));
    let pairCount=window.wardrobeCloudCount??Object.keys(snapshot.pairs).length;
    if(changedKeys.length||removed.length){
    const items=await fetchAllRows(sb,'garments','id,item_code',user.id);
    const ids=Object.fromEntries(items.map(x=>[x.item_code,x.id]));
    const pairs=changedKeys.map(key=>{const v=snapshot.pairs[key];
      const [a,b]=key.split('::').map(k=>ids[k]);
      if(!a||!b)return null;
      const [garment_a_id,garment_b_id]=[a,b].sort();
      return {owner_id:user.id,garment_a_id,garment_b_id,decision:v};
    }).filter(Boolean);
    for(let i=0;i<pairs.length;i+=250){const {error}=await sb.from('compatibility').upsert(pairs.slice(i,i+250),{onConflict:'owner_id,garment_a_id,garment_b_id'});if(error)throw error;}
    const existing=removed.length?await fetchAllRows(sb,'compatibility','id,garment_a_id,garment_b_id',user.id):[];
    const removedIds=new Set(removed.map(k=>k.split('::').map(code=>ids[code]).sort().join('::')));
    const obsolete=existing.filter(p=>removedIds.has(p.garment_a_id+'::'+p.garment_b_id)).map(p=>p.id);
    for(let i=0;i<obsolete.length;i+=250){const {error}=await sb.from('compatibility').delete().eq('owner_id',user.id).in('id',obsolete.slice(i,i+250));if(error)throw error;}
    pairCount=Object.keys(snapshot.pairs).length;
    }
    cloud.recovering=false;
    cloud.baselinePairs={...snapshot.pairs};
    cloud.baselineGarments=Object.fromEntries(snapshot.items.map(x=>[x.item_code,x]));
    if(JSON.stringify(state.pairs)===JSON.stringify(snapshot.pairs) && JSON.stringify(state.items.map(safeGarment))===JSON.stringify(snapshot.items)){cloud.dirty=false;localStorage.removeItem('wardrobe-sync-pending');}
    else cloud.queued=true;
    reportCloudCount(pairCount,'saved');message('All changes saved to Supabase.');
  }catch(e){console.error(e);reportCloudCount(window.wardrobeCloudCount??null,'failed');message('Sync failed — local changes retained. Retry by making another change or loading this page while signed in. '+e.message);cloud.queued=true;}
  finally{cloud.saving=false;if(cloud.queued){clearTimeout(timer);timer=setTimeout(()=>void drain(),5000);}}
}

// Clean-out rotation uses a dedicated owner-protected Supabase record.
window.travelCloud=async function(action,payload){
 const sb=getClient(),{data:{user},error:authError}=await sb.auth.getUser();
 if(authError)throw authError;if(!user)throw Error('Sign in to save trips.');
 let q=sb.from('trips');
 if(action==='list')q=q.select('*').eq('owner_id',user.id).order('start_date');
 else if(action==='save')q=q.upsert({...payload,owner_id:user.id,updated_at:new Date().toISOString()}).select().single();
 else if(action==='delete')q=q.delete().eq('id',payload).eq('owner_id',user.id);
 else throw Error('Invalid travel action');
 const {data,error}=await q;if(error)throw error;return data;
};
window.loadCleanoutCloud=async function(){
 const sb=getClient(),{data:{user},error:authError}=await sb.auth.getUser();
 if(authError)throw authError;
 if(!user)return null;
 const {data,error}=await sb.from('closet_cleanout').select('rotation').eq('owner_id',user.id).maybeSingle();
 if(error)throw error;
 return data?.rotation||null;
};
window.saveCleanoutCloud=async function(rotation){
 const sb=getClient(),{data:{user},error:authError}=await sb.auth.getUser();
 if(authError)throw authError;
 if(!user)throw Error('Sign in to synchronize closet cleanout.');
 const {error}=await sb.from('closet_cleanout').upsert({owner_id:user.id,rotation,updated_at:new Date().toISOString()},{onConflict:'owner_id'});
 if(error)throw error;
};
const original=renderSettings;
renderSettings=function(m){
 original(m);
 const c=config();
 // The cloud database is the intended source of truth. Keep maintenance tools out of the main UI.
 m.innerHTML=`<section class="page" style="max-width:650px;margin:auto">
 <div class="detailsrow" style="margin-bottom:20px"><label>App version</label><span id="app-version" style="font-variant-numeric:tabular-nums">${esc(window.wardrobeAppVersion||'Unknown')}</span></div>
 <div style="margin:-8px 0 24px"><button class="secondary" type="button" id="app-update" style="width:100%;padding:12px">Check for updates</button><p id="app-update-status" class="hint" role="status" aria-live="polite"></p><button class="secondary" type="button" id="app-refresh" style="width:100%;padding:12px">Force refresh app</button></div>
 <h2>Wardrobe sync</h2>
 <p class="hint">Supabase is your primary wardrobe. Update this device with the latest cloud garments and compatibility decisions.</p>
 <button class="primary" type="button" id="cloudload" style="width:100%;padding:15px;font-size:16px">Update wardrobe</button>
 <p class="note" style="margin:10px 0 18px">Downloads the current Supabase wardrobe to this device. Unsynced local edits could be replaced.</p>
 <p id="cloudmsg" class="hint">${cloud.user?'Signed in: '+esc(cloud.user.email):'Not signed in on this device. Open Connection settings below.'}</p>
 <details style="margin-top:22px;border-top:1px solid #e8e8e8;padding-top:17px">
  <summary style="cursor:pointer;font-weight:600">Connection settings</summary>
  <p class="hint" style="margin-top:12px">Only change these if connecting a different account or restoring your connection.</p>
  <div class="field"><label>Supabase project URL</label><input id="cloudurl" placeholder="https://example.supabase.co" value="${esc(c.url||'')}"></div>
  <div class="field"><label>Publishable / anon key</label><input id="cloudkey" placeholder="sb_publishable_… or legacy anon key" value="${esc(c.key||'')}"></div>
  <button class="secondary" id="cloudsave">Save connection settings</button>
  <div class="field"><label>Email</label><input id="cloudemail" type="email" autocomplete="email"></div>
  <div class="field"><label>Password</label><input id="cloudpassword" type="password" autocomplete="current-password"></div>
  <div class="toolbar"><button class="primary" id="cloudlogin">Sign in</button><button class="secondary" id="cloudlogout">Sign out</button><button class="secondary" id="cloudsignup">Create account</button></div>
  <details style="margin:20px 0;border-top:1px solid #eee;padding-top:14px">
   <summary style="cursor:pointer;font-size:13px;color:#666">Advanced: upload local wardrobe to Supabase</summary>
   <p class="hint">Only use this when intentionally transferring locally stored items to the cloud. It may overwrite existing cloud records. Normally use Update wardrobe instead.</p>
   <button class="secondary" id="cloudupload">Upload this wardrobe to Supabase</button>
  </details>
 </details>
 ${window.wardrobeAppRules?window.wardrobeAppRules():''}
 </section>`;
 const updateStatus=document.getElementById('app-update-status');
 const freshUrl=()=>{const u=new URL(location.href);u.searchParams.set('_app_refresh',Date.now().toString());return u;};
 const reloadApp=()=>{if(cloud.saving||cloud.dirty||cloud.queued||localStorage.getItem('wardrobe-sync-pending')==='1'){updateStatus.textContent='Wardrobe changes are still syncing. Retry after they finish.';return;}location.replace(freshUrl().href);};
 document.getElementById('app-refresh').onclick=reloadApp;
 document.getElementById('app-update').onclick=async e=>{
 const btn=e.currentTarget;btn.disabled=true;updateStatus.textContent='Checking published version…';
 try{const response=await fetch(freshUrl(),{cache:'no-store'});if(!response.ok)throw Error('Published app unavailable');const html=await response.text();const latest=html.match(/APP_VERSION\s*=\s*['"]([\d.]+)['"]/)?.[1];if(!latest)throw Error('Version not found');const current=window.wardrobeAppVersion;const a=latest.split('.').map(Number),b=String(current).split('.').map(Number);let comparison=0;for(let i=0;i<Math.max(a.length,b.length);i++){comparison=(a[i]||0)-(b[i]||0);if(comparison)break;}
 if(comparison>0){updateStatus.textContent='Version '+latest+' available. Refreshing…';reloadApp();}
 else if(comparison<0){updateStatus.textContent='Published version '+latest+' is older than this device. Deployment may still be propagating.';}
 else updateStatus.textContent='Up to date · '+latest;
 }catch(err){updateStatus.textContent='Could not check updates. You can still try Force refresh app.';}finally{btn.disabled=false;}
 };

};
document.addEventListener('click',async e=>{const id=e.target.closest('button')?.id;if(!id?.startsWith('cloud'))return;try{if(id==='cloudsave'){let url=document.getElementById('cloudurl').value.trim().replace(/\/$/,'');let key=document.getElementById('cloudkey').value.trim();if(!/^https:\/\/.+\.supabase\.co$/.test(url)||!key)throw Error('Enter a valid Supabase project URL and key.');localStorage.setItem(CFGKEY,JSON.stringify({url,key}));cloud.client=null;message('Connection settings saved.');}else if(id==='cloudlogin')await login();else if(id==='cloudsignup')await signup();else if(id==='cloudlogout'){await getClient().auth.signOut();cloud.user=null;cloud.ready=false;localStorage.removeItem('wardrobe-sync-user');message('Signed out.');}else if(id==='cloudupload')await uploadAll();else if(id==='cloudload'){if(localStorage.getItem('wardrobe-sync-pending')==='1'||cloud.dirty||cloud.saving||cloud.queued){message('Unsynced local changes detected. Sync must finish before updating from Supabase; this prevents overwriting local edits.');return}if(confirm('Update this device from Supabase? This replaces the local wardrobe with the current cloud records.'))await loadAll()}}catch(err){message('Error: '+err.message)}});
// Track existing session when visiting settings.
(async()=>{try{await window.wardrobeCacheReady;let c=config();if(c.url&&c.key){let {data}=await getClient().auth.getUser();cloud.user=data.user||null;
if(cloud.user&&localStorage.getItem('wardrobe-sync-user')===cloud.user.id){
  if(localStorage.getItem('wardrobe-sync-pending')==='1'){
    cloud.ready=true;cloud.queued=true;cloud.recovering=true;cloud.baselinePairs={...state.pairs};void drain();
  }else {await loadAll();if(state.items.some(x=>x.image_path?.startsWith('data:'))){cloud.dirty=true;cloud.queued=true;localStorage.setItem('wardrobe-sync-pending','1');void drain();}}
}}}catch(err){console.warn('Startup cloud sync:',err)}})();
})();
