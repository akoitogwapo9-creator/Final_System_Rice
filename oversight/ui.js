const $=id=>document.getElementById(id);
const names={overview:'Overview',online:'Online now',alerts:'Review queue',sessions:'Devices & sessions',audit:'Activity audit log',farms:'Farm records',production:'Rice production',inventory:'Inventory',dispatch:'Distribution',accounts:'User accounts',zones:'Barangays',landing:'Landing page',branding:'Municipal identity',publicView:'View landing page',settings:'Registry settings'};
const paths=['M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z','M3 3v18h18M8 16v-4m5 4V6m5 10V9','M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4m-9 4v10','M3 21v-3q0-5 7-5t7 5v3M10 3a4 4 0 1 0 .01 0M17 4q6 4 0 7m1 3q4 1 3 7','M3 12h4l3-8 4 16 3-8h4'];
function icon(i){const s=document.createElementNS('http://www.w3.org/2000/svg','svg');s.setAttribute('viewBox','0 0 24 24');s.setAttribute('width','19');s.setAttribute('height','19');s.innerHTML='<path d="'+paths[i]+'" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"/>';return s}
function node(tag,text,cls){const n=document.createElement(tag);n.textContent=text??'';if(cls)n.className=cls;return n}
const fmt=x=>Number(x).toLocaleString('en-PH',{maximumFractionDigits:4});
const time=x=>x?new Date(x).toLocaleString('en-PH',{timeZone:'Asia/Manila',month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'}):'No sign-in';
const labels={farmers:'Farm registry',lft_technicians:'LFT accounts',admin_accounts:'Administrators',system_settings:'System settings',app_settings:'App settings',sessions:'Authentication',registry_distribution:'Distribution',registry_stock:'Inventory'};
const eventNames={SESSION_START:'Session started',SESSION_END:'Session ended',INSERT:'Created',UPDATE:'Updated',VERIFY:'Verification',DELETE:'Deleted',ARCHIVE:'Archived',RESTORE:'Restored'};
let view='overview',cursors=[null],filters={},rows=[],timer,refresh,seq=0,pending=false;
function show(id){
 if(pending||!discard())return;
 dirty=false;epoch++;if(id!=="publicView")frame.removeAttribute("src");
 view=id;for(const k in names){$(k).hidden=k!==id;$('nav-'+k).setAttribute('aria-current',String(k===id))}
 $('title').textContent=names[id];$('feedback').textContent='';
 if(id!=='audit'){cursors=[null];filters={};$('filters').reset()}
 if(!$('workspace').hidden){loadPanel(id);request('read');window.scrollTo(0,0)}
}
Object.keys(names).forEach((k,i)=>{const b=node('button',names[k]);if([0,5,9].includes(i))$('menu').append(node('small',['MONITOR','REGISTRY','ADMINISTRATION'][[0,5,9].indexOf(i)]));b.prepend(icon([0,4,4,3,4,2,1,2,1,3,0,0,2,0,1][i]));b.id='nav-'+k;b.onclick=()=>show(k);$('menu').append(b)});
document.querySelector('[data-open]').onclick=()=>show('audit');
function lock(msg=''){
 dirty=false;saving=false;epoch++;$('drawer').close();for(const k of ['presenceTable','presenceSummary','presenceCount','connections','placeList','farmList','dispatchList','identity','studio','queue','detail','config'])$(k).replaceChildren();clearTimeout(timer);clearTimeout(refresh);timer=null;seq++;pending=false;rows=[];filters={};cursors=[null];
 $('workspace').hidden=true;$('login').hidden=false;$('password').value='';$('error').textContent=msg;
 for(const k of ['staff','events','latest','metrics','week','trend','review','coverage','seasons','stock','distribution','sync','feedback'])$(k).replaceChildren();
 $('filters').reset();show('overview');
}
function table(id,headers,records,empty='No records found.'){
 const container=typeof id==='string'?$(id):id;container.replaceChildren();
 if(!records.length){container.append(node('p',empty));return}
 const wrap=node('div','','scroll'), t=node('table'),head=t.createTHead().insertRow(),body=t.createTBody();
 headers.forEach(h=>head.append(node('th',h)));
 records.forEach(record=>{const tr=body.insertRow();record.forEach(v=>{const c=tr.insertCell();if(v instanceof Node)c.append(v);else{c.textContent=v??'—';if(String(v).length>26)c.className='long'}})});
 wrap.append(t);container.append(wrap);
}
function pair(a,b){const r=node('div','','row');r.append(a,b);return r}
function tag(s){return node('span',s,'tag '+(/delet|disabled|archiv/i.test(s)?'red':/pending|updated|ended/i.test(s)?'warn':''))}
function options(name,list,labels,all){
 const select=$('filters').elements[name],old=select.value;
 if(select.options.length===list.length+1&&list.every((v,i)=>select.options[i+1].value===v))return;
 select.replaceChildren(new Option(all,''),...list.map(v=>new Option(labels[v]||v,v)));select.value=old;
}
function deviceName(d){
 if(d?.model)return d.model;
 if(d?.os==='iOS')return 'iPhone / iPod';
 if(d?.os==='iPadOS')return 'iPad';
 return d?[d.os,d.type].join(' ')+' (model unavailable)':'Not recorded';
}
function changedFields(e){
 if(e.target_table==='sessions')return 'Session event';
 const keys=e.changed_fields||[];
 if(!keys.length)return 'No field details recorded';
 const names=keys.map(k=>k==='value'?'Setting value (detail unavailable)':k.replace(/([a-z])([A-Z])/g,'$1 $2').replace(/_/g,' ').replace(/^./,c=>c.toUpperCase()));
 return (e.action==='INSERT'?'Created · ':e.action==='DELETE'?'Removed · ':'')+names.join(', ');
}
function deviceColumns(e){
 const info=e.device_info;
 return [deviceName(info),info?.type,info?.os,info?.browser,info?.location||'Unavailable'];
}
const logHeaders=['Time · Manila','Account','Action','Module','Record ID','Changed fields','Device name','Type','OS','Browser','Sign-in location (approx.)'];
const monitorTab=crypto.randomUUID();
let model='';
navigator.userAgentData?.getHighEntropyValues(['model']).then(h=>{model=h.model||''}).catch(()=>{});
$('goOnline').onclick=()=>show('online');
function draw(d){
 const live=Array.isArray(d.online), members=live?d.online:[];
 const guests=members.filter(m=>m.role==='Visitor').length;
 const summary=live?members.length+' active tabs · '+(members.length-guests)+' signed in · '+guests+' guests':'Live status unavailable';
 $('presenceSummary').textContent=$('presenceCount').textContent=summary;
 $('nav-online').lastChild.textContent=live?'Online now ('+members.length+')':'Online now';
 if(view==='online')table('presenceTable',['Account / guest','Role','Device name','Type','OS','Browser','Current page','Last seen · Manila'],members.map(m=>[m.name,m.role,deviceName(m.device),m.device?.type,m.device?.os,m.device?.browser,tag(m.page),new Date(m.seen).toLocaleTimeString('en-PH',{timeZone:'Asia/Manila'})]),live?'No visible tabs.':'Could not load active tabs. Retrying…');

 const {coverage,production:p,staff,stock,trend}=d;
 const sum=k=>coverage.reduce((n,b)=>n+Number(b[k]),0),active=staff.filter(s=>s.status==='Active / Certified').length;
 $('metrics').replaceChildren();
 [['Active farms',p.farms,coverage.length+' barangays',0],['Registered area',fmt(sum('area'))+' ha','Active parcels',1],['Enabled accounts',active+' / '+staff.length,'Admin and LFT',3],['Events today',p.eventsToday,'Since midnight in Manila',4]].forEach(([title,value,sub,i])=>{
 const card=node('div','','metric');card.append(pair(node('span',title),icon(i)),node('b',value),node('small',sub));$('metrics').append(card)});
 $('week').textContent=fmt(trend.reduce((n,x)=>n+x.count,0))+' events across all modules';
 const peak=Math.max(1,...trend.map(x=>x.count));$('trend').replaceChildren();
 trend.forEach(x=>{const col=node('div'),bar=node('i');bar.style.height=Math.max(2,x.count/peak*120)+'px';col.title=x.day;col.append(node('b',x.count),bar,node('small',new Date(x.day+'T12:00:00').toLocaleDateString('en-PH',{weekday:'short'})));$('trend').append(col)});
 $('review').replaceChildren();
 [['Verified',sum('verified'),'#0b8466'],['Flagged',sum('flagged'),'#ce694b'],['Awaiting verification',p.farms-sum('verified')-sum('flagged'),'#dba631']].forEach(([k,v,color])=>{const bar=node('progress');bar.max=p.farms||1;bar.value=v;bar.setAttribute('aria-label',k);bar.style.setProperty('--tone',color);$('review').append(pair(node('span',k),node('b',v)),bar)});
 table('coverage',['Barangay','Farms','Area (ha)','Verified','Flagged'],coverage.map(b=>[b.place,b.farms,fmt(b.area),b.verified,b.flagged]));
 table('seasons',['Season','Harvest reports','Actual production (MT)'],p.seasons.map(s=>[s.season,s.reports,fmt(s.mt)]),'No actual harvest volumes recorded yet.');
 $('distribution').textContent=fmt(d.distributions)+' distribution entries recorded';
 table('stock',['Item','Category','Available','Unit'],stock.map(s=>[s.item,s.category,fmt(s.quantity),s.unit]));
 table('staff',['Name','Role','Status','Coverage','Last sign-in · Manila','Profile','Access'],staff.map(s=>{
 const enable=s.status!=='Active / Certified',b=node('button',s.protected?'Protected':enable?'Enable':'Disable',enable||s.protected?'':'danger');
 b.disabled=s.protected;b.onclick=()=>{if(!pending&&confirm(b.textContent+' registry access for '+s.name+'?'))request('status',{officer:s.id,role:s.role,enable})};
 return [s.name,s.role,tag(s.status),s.role==='Admin'?'Municipality':Array.isArray(s.zones)?s.zones.join(', '):s.zones,time(s.last_login),button("View / edit",()=>account(s)),b]}));
 reviewItems(d);
 if(view==='sessions')table('connections',['Time · Manila','Account','Event','Device name','Type','OS','Browser','Sign-in location (approx.)'],d.events.map(e=>[time(e.recorded_at),e.actor_name,tag(eventNames[e.action]||e.action),...deviceColumns(e)]));
 options('module_name',d.modules||[],labels,'All modules');options('event_type',d.actions||[],eventNames,'All actions');
 rows=d.events.map(e=>[time(e.recorded_at),e.actor_name,eventNames[e.action]||e.action,labels[e.target_table]||e.target_table,e.target_id,changedFields(e),...deviceColumns(e)]);
 const expanded=new Set(Array.from(document.querySelectorAll('details[data-change][open]'),el=>el.dataset.change));
 const records=rows.map((r,i)=>{
   const e=d.events[i],info=e.device_info;
   const stacked=(a,b)=>{const block=node('div',a);block.append(node('small',b,'auditSub'));return block};
   let changes=r[5];
   if(e.changed_fields?.length>2){
     changes=node('details');
     changes.dataset.change=String(e.id);
     changes.open=expanded.has(String(e.id));
     changes.append(node('summary',e.changed_fields.length+' fields'),node('div',r[5]));
   }
   const date=r[0].split(', ');
   return [stacked(date.slice(0,2).join(', '),date.slice(2).join(' ')),r[1],tag(r[2]),stacked(r[3],r[4]),changes,
    info?stacked(info.model||[info.os,info.type].join(' '),[info.model&&info.os,info.browser].filter(Boolean).join(' · ')):'Not recorded',r[10]];
 });
 const heads=['Time · Manila','Account','Action','Module / Record','Changed fields','Device / Browser','Location ≈'];
 if(view==='overview')table('latest',heads,records.slice(0,6));
 if(view==='audit')table('events',heads,records);
 $('export').disabled=!rows.length;
 $('prev').disabled=cursors.length===1;$('next').disabled=!d.more;
 $('page').textContent='Page '+cursors.length+(cursors.length>1?' · Live updates paused':'');
 $('next').onclick=()=>{if(!pending&&d.more){cursors.push(d.events.at(-1).id);request('read')}};
 $('sync').textContent='Updated '+new Date(d.updated).toLocaleTimeString('en-PH',{timeZone:'Asia/Manila'})+' PHT';
}
async function request(action,extra={}){
 if(pending&&action!=='logout')return;
 if(action==='logout')lock();
 clearTimeout(refresh);const id=++seq;pending=true;
 $('password').value='';$('login').querySelector('button').disabled=true;
 try{
 const r=await fetch('/api/private',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...extra,tab:monitorTab,model,section:names[view],filters:view==='sessions'?{module_name:'sessions'}:filters,before:cursors.at(-1)}),signal:AbortSignal.timeout(22000)});
 const data=await r.json();if(id!==seq)return;
 if(!r.ok){if(action==='status'&&r.status===409){$('feedback').textContent=data.error;return}return lock(action==='load'?'':data.error)}
 if(action==='logout')return;
 if(!timer)timer=setTimeout(()=>request('logout'),1800000);
 $('workspace').hidden=false;$('login').hidden=true;
 draw(data);if(action==='status')$('feedback').textContent='Access updated. The change is recorded in the audit log.';
 }catch{if(id===seq)lock('Unable to reach the portal. Please sign in again.')}
 finally{if(id===seq){pending=false;$('login').querySelector('button').disabled=false;if(!$('workspace').hidden&&cursors.length===1&&!document.hidden)refresh=setTimeout(()=>request('read'),view==='online'?5000:10000)}else if(!pending)$('login').querySelector('button').disabled=false}
}
$('login').onsubmit=e=>{e.preventDefault();request('login',{email:$('email').value.trim(),password:$('password').value})};
$('logout').onclick=()=>request('logout');$('reload').onclick=()=>{if(!pending&&discard()){dirty=false;loadPanel(view);request('read')}};
$('filters').onsubmit=e=>{e.preventDefault();if(pending)return;filters=Object.fromEntries(new FormData(e.target));cursors=[null];request('read')};
$('clear').onclick=()=>{if(!pending){$('filters').reset();filters={};cursors=[null];request('read')}};
$('prev').onclick=()=>{if(!pending&&cursors.length>1){cursors.pop();request('read')}};
$('export').onclick=()=>{
 const csv=[logHeaders,...rows].map(r=>r.map(v=>{let s=String(v??'');if(/^\s*[=+@-]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}).join(',')).join('\r\n');
 const a=node('a');a.href=URL.createObjectURL(new Blob(['\ufeff'+csv],{type:'text/csv'}));a.download='silago-audit-page-'+cursors.length+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
};
document.addEventListener('visibilitychange',()=>{if(document.hidden)clearTimeout(refresh);else if(!$('workspace').hidden&&cursors.length===1)request('read')});
window.addEventListener('pagehide',()=>lock());
const places=["Balagawan","Catmon","Hingatungan","Imelda","Katipunan","Laguma","Mercedes","Poblacion District 1","Poblacion District 2","Puntana","Salvacion","Sap-ang","Sudmon","Tuba-on","Tubod"];
const original=['/assets/da_logo.svg','/assets/silago_seal.png','/assets/bag_ong_silago.svg'];
let epoch=0,dirty=false,saving=false;
function button(label,fn,cls=''){const b=node('button',label,cls);b.type='button';b.onclick=fn;return b}
function field(form,key,label,value='',type='text',max=100){
 const l=node('label',label);const f=node(type==='textarea'?'textarea':'input');
 if(type==='textarea')f.rows=4;else f.type=type;
 f.name=key;f.maxLength=max;f.required=!['contact','image'].includes(key);f.value=value||'';l.append(f);form.append(l);return f;
}
function check(box,label,yes){const l=node('label'),i=node('input');i.type='checkbox';i.checked=yes;l.append(i,label);box.append(l);return i}
async function api(task,input={}){
 const rev=epoch;
 const res=await fetch('/api/private',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'console',task,input}),signal:AbortSignal.timeout(30000)});
 if(rev!==epoch)return;
 if(res.status===403){lock('Session expired. Please sign in again.');return}
 if(!res.ok)throw Error('Unable to complete the request. Check the fields and reload the latest version.');
 return res.json()
}
function problem(err){$('feedback').textContent=err.message; if($('drawer').open)$('detail').prepend(node('p',err.message,'danger'))}
function modal(label){$('subject').textContent=label;$('detail').replaceChildren();$('drawer').showModal();return $('detail')}
function details(row){const box=modal('Record details'),dl=node('dl');for(const [key,value] of Object.entries(row)){dl.append(node('dt',key.replaceAll('_',' ')),node('dd',key.endsWith('_at')?time(value):value??'—'))}box.append(dl)}
function editor(host,task,payload,title){
 const form=node('form','','edit');host.replaceChildren(form);
 form.oninput=()=>dirty=true;
 form.onsubmit=async e=>{
  e.preventDefault();if(saving||!confirm(title+'? This change will be recorded in the audit log.'))return;
  saving=true;
  try{
   const result=await api(task,{...Object.fromEntries(new FormData(form)),...payload()});
   if(result?.saved){dirty=false;$('drawer').close();$('feedback').textContent='Saved and recorded in the audit log.';if(['zones','landing','branding','settings','farms'].includes(view))loadPanel(view);request('read')}
  }catch(err){problem(err)}finally{saving=false}
 };
 return form
}
function finish(form,title){form.append(node('button',title,'primary'))}
async function account(s){
 try{
 const a=await api('account',{id:s.id,role:s.role});if(!a)return;
 const box=modal(s.name);box.append(node('p',s.role+' · '+s.status));
 const security=node('dl');
 for(const [key,value] of [['Last sign-in',time(s.last_login)],['Email',s.verified?'Verified':'Unverified'],['MFA',s.mfa?'Enrolled':'Not enrolled'],['Password','Private · cannot be viewed']]){
   security.append(node('dt',key),node('dd',value))
 }
 box.append(security);const host=node('div');box.append(host);
 const chosen=[];
 const f=editor(host,'profile',()=>({id:a.id,role:a.role,revision:a.revision,zones:chosen.filter(x=>x[1].checked).map(x=>x[0])}),'Save account changes');
 field(f,'name','Full name',a.name);
 if(a.role==='Admin')field(f,'title','Position',a.title,'text',120);
 else{
  f.append(node('small','Username · '+a.username));field(f,'contact','Contact number',a.contact,'tel',30);
  f.append(node('strong','Assigned barangays'));const list=node('div','','checks');f.append(list);
  for(const place of places)chosen.push([place,check(list,place,(a.zones?.length?a.zones:[a.primary]).includes(place))]);
  const validate=()=>chosen[0][1].setCustomValidity(chosen.some(x=>x[1].checked)?'':'Choose at least one barangay.');list.onchange=validate;validate()
 }
 finish(f,'Save account')
 }catch(e){problem(e)}
}
function zoneEditor(id,profile,revision){
 const f=editor(modal(id),'barangay',()=>({id,revision}),'Update this barangay across the registry');
 field(f,'name','Display name',profile.displayName||id,'text',80);
 const l=node('label','Classification'),s=node('select');s.name='zone';l.append(s);f.append(l);
 for(const z of ['Coastal','Upland','Lowland / Plain','Poblacion / Urban','Island / Riverside','Unclassified'])s.add(new Option(z,z));
 s.value=profile.classification;finish(f,'Save barangay')
}
function previewSource(src){return original.includes(src)?'https://final-system-rice.vercel.app'+src:src}
function siteEditor(d){
 const rev=d.revision;
 if(view==='zones'){
  table('placeList',['Official name','Display name','Zone','Action'],places.map(id=>{
   const profile={classification:['Catmon','Imelda','Katipunan','Tubod','Salvacion'].includes(id)?'Upland':id==='Sudmon'?'Unclassified':'Coastal',...d.zones?.[id]};
   return [id,profile.displayName||id,profile.classification,button('Edit',()=>zoneEditor(id,profile,rev))]
  }));return
 }
 if(view==='branding'){
  const b=d.branding||{},f=editor($('identity'),'branding',()=>({revision:rev}),'Publish municipal identity');
  field(f,'name','Municipality',b.municipalityName,'text',120);field(f,'office','Office',b.officeName,'text',120);field(f,'title','Registry title',b.registryTitle,'text',120);finish(f,'Publish identity');return
 }
 const a=d.landing||{},logos=[...(a.publicLogos||original)];
 const form=editor($('studio'),'landing',()=>({revision:rev,logos,directory:directory.checked,laws:laws.checked}),'Publish the public landing page');
 const mock=node('div','','mock'),photo=node('img','','bg'),heading=node('h2'),desc=node('p'),marks=node('div','','tools');photo.alt='';photo.referrerPolicy='no-referrer';mock.append(photo,marks,heading,desc);form.append(node('small','PUBLIC PREVIEW'),mock);
 const h=field(form,'headline','Headline',a.heroHeadline,'text',200),sub=field(form,'description','Introduction',a.heroDescription,'textarea',1600);
 const color=field(form,'color','Background color',a.heroBgColor||'#123b2b','color'),url=field(form,'image','Background image · HTTPS URL',a.heroBgImageUrl,'url',2048);
 const items=node('div','','tools'),file=node('input');file.type='file';file.accept='image/png,image/jpeg,image/webp';file.hidden=true;
 form.append(node('strong','Public logos · up to five'),items,file);
 const buttons=node('div','','tools'),add=button('+ Add logo',()=>file.click());buttons.append(add,button('Restore official logos',()=>{logos.splice(0,logos.length,...original);dirty=true;render()}));form.append(buttons);
 const toggles=node('div','','checks');form.append(toggles);
 const directory=check(toggles,'Barangay directory',d.preferences?.showBarangayDirectory!==false),laws=check(toggles,'Law repository',d.preferences?.showLegalRepository!==false);
 function preview(){heading.textContent=h.value;desc.textContent=sub.value;mock.style.backgroundColor=color.value;photo.hidden=!url.value.startsWith('https://');if(!photo.hidden&&photo.src!==url.value)photo.src=url.value}
 function render(){
  items.replaceChildren();marks.replaceChildren();add.disabled=logos.length>=5;
  logos.forEach((src,i)=>{const div=node('div','','logoitem'),img=node('img');img.src=previewSource(src);img.alt='Logo '+(i+1);div.append(img);marks.append(div.cloneNode(true));div.append(button('Remove',()=>{logos.splice(i,1);dirty=true;render()}));items.append(div)})
 }
 file.onchange=async()=>{
  const image=file.files[0];file.value='';if(!image)return;
  if(!['image/png','image/jpeg','image/webp'].includes(image.type)||image.size>5242880)return problem(Error('Use PNG, JPEG or WebP up to 5 MB.'));
  const submit=form.querySelector('.primary');submit.disabled=add.disabled=true;
  try{const map=await createImageBitmap(image),scale=Math.min(1,360/Math.max(map.width,map.height)),canvas=node('canvas');canvas.width=Math.max(1,map.width*scale);canvas.height=Math.max(1,map.height*scale);canvas.getContext('2d').drawImage(map,0,0,canvas.width,canvas.height);map.close();const imageData=canvas.toDataURL('image/webp',.85);if(!logos.includes(imageData)&&logos.length<5)logos.push(imageData);dirty=true}
  catch{problem(Error('Could not open image.'))}finally{submit.disabled=false;render()}
 };
 form.addEventListener('input',preview);render();preview();finish(form,'Publish landing page')
}
function browse(id){
 const farms=id==='farms',host=$(farms?'farmList':'dispatchList'),form=node('form','','tools'),search=node('input'),list=node('div'),prev=button('← Previous',()=>load(offset-30)),next=button('Next →',()=>load(offset+30)),counter=node('span');
 let offset=0,term='',generation=0;
 search.type='search';search.placeholder=farms?'Search farms':'Search distributions';search.setAttribute('aria-label',search.placeholder);
 form.append(search,node('button','Search','primary'));const foot=pair(prev,next);foot.insertBefore(counter,next);host.replaceChildren(form,list,foot);
 form.onsubmit=e=>{e.preventDefault();term=search.value;load(0)};
 async function load(start){
  const rev=++generation;
  try{const data=await api(id,{offset:start,search:term});if(!data||rev!==generation)return;
   offset=start;prev.disabled=!offset;next.disabled=data.length<=30;counter.textContent='Page '+(1+offset/30);
   table(list,farms?['Farmer','Barangay','Area (ha)','Verification','Details','Edit']:['Date','Item','Quantity','Barangay','Details'],data.slice(0,30).map(r=>[...(farms?[r.farmer_name,r.barangay,r.area_ha,tag(r.parcel_verification_status||'Pending')]:[time(r.recorded_at),r.item,r.quantity+' '+r.unit,r.barangay]),button('View',()=>details(r)),...(farms?[button('Edit',()=>editFarm(r))]:[])]))
  }catch(e){problem(e)}
 }
 load(0)
}
async function loadPanel(id){
 if(id==='publicView')return loadPublic();
 if(id==='settings'){
  try{const data=await api('defaults');if(data&&view===id&&!dirty)settingsEditor(data)}catch(e){problem(e)}
  return;
 }
 if(['farms','dispatch'].includes(id))return browse(id);
 if(!['landing','zones','branding'].includes(id))return;
 try{const data=await api('site');if(data&&view===id&&!dirty)siteEditor(data)}catch(e){problem(e)}
}
function discard(){return !saving&&(!dirty||confirm('Discard unsaved changes?'))}
$('drawer').oncancel=e=>{if(!discard())e.preventDefault();else dirty=false};
$('close').onclick=()=>{if(discard()){dirty=false;$('drawer').close()}};
$('sessionAll').onclick=()=>{if(pending)return;filters={module_name:'sessions'};cursors=[null];$('filters').elements.module_name.value='sessions';show('audit')};
function reviewItems(d){
 const q=[];
 for(const b of d.coverage)if(b.farms>b.verified)q.push([b.place,(b.farms-b.verified)+' unverified, including '+b.flagged+' flagged',button('Farm records',()=>show('farms'))]);
 for(const s of d.staff)if(/pending/i.test(s.status))q.push([s.name,s.status,button('Review',()=>account(s))]);
 for(const s of d.stock)if(s.quantity<=0)q.push([s.item,'No stock available',button('Inventory',()=>show('inventory'))]);
 table('queue',['Subject','Issue','Review'],q,'No flagged items in the latest snapshot.');
 $('nav-alerts').lastChild.textContent='Review queue ('+q.length+')';
}
const screenBox=$('screen'),frame=$('preview');
let device=1440;
function fit(){
 if(view!=='publicView'||!screenBox.clientWidth)return;
 const scale=Math.min(1,screenBox.clientWidth/device);
 const height=device===390?844:device===820?1050:950;
 frame.style.width=device+'px';frame.style.height=height+'px';
 frame.style.transform='scale('+scale+')';
 frame.style.left=Math.max(0,(screenBox.clientWidth-device*scale)/2)+'px';
 screenBox.style.height=(height*scale)+'px';
 document.querySelectorAll('[data-width]').forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset.width===device)));
}
new ResizeObserver(fit).observe(screenBox);
function loadPublic(){frame.src=$('publicUrl').value;fit()}
$('reloadPreview').onclick=loadPublic;
$('editLanding').onclick=()=>show('landing');
$('seeSite').onclick=()=>show('publicView');
document.querySelectorAll('[data-width]').forEach(b=>b.onclick=()=>{device=+b.dataset.width;fit()});
$('copyLink').onclick=async()=>{try{await navigator.clipboard.writeText($('publicUrl').value);$('feedback').textContent='Public link copied.'}catch{$('publicUrl').select();$('feedback').textContent='Copy the selected public link.'}};
$('shareLink').hidden=!navigator.share;
$('shareLink').onclick=()=>navigator.share({title:'Silago Rice Farm Registry',url:$('publicUrl').value}).catch(()=>{});
function editFarm(r){
 const f=editor(modal('Edit farm details'),'farm_update',()=>({id:r.id,updated_at:r.updated_at}),'Save changes to this parcel');
 f.append(node('strong',r.farmer_name+' · '+r.barangay),node('small',r.id));
 for(const [key,label] of Object.entries({variety:'Rice variety',tenure:'Land tenure',ecosystem:'Ecosystem',cropping_season:'Cropping season'})){
  field(f,key,label,r[key]).required=false;
 }
 finish(f,'Save farm details');
}
function settingsEditor(d){
 const v=d.values;
 const f=editor($('config'),'save_defaults',()=>({revision:d.revision,uppercaseNames:upper.checked}),'Apply shared registry settings');
 function select(key,label,values){const l=node('label',label),s=node('select');s.name=key;values.forEach(x=>s.add(new Option(x,x)));s.value=v[key]||values[0];l.append(s);f.append(l)}
 function number(key,label,min,max,step){const i=field(f,key,label,'','number');i.min=min;i.max=max;i.step=step;i.value=v[key]??''}
 f.append(node('h2','Farm registration and reports'));
 field(f,'activeSeason','Active season',v.activeSeason);
 const prefix=field(f,'parcelPrefix','New parcel ID prefix',v.parcelPrefix,'text',24);prefix.pattern='[A-Z0-9\\-]{1,24}';prefix.title='Uppercase letters, numbers and hyphens';
 select('dateFormat','Date format',['MDY','DMY','ISO']);
 number('areaPrecision','Area decimal places',0,4,1);
 field(f,'agriculturistName','Report signatory',v.agriculturistName).required=false;
 field(f,'agriculturistTitle','Signatory title',v.agriculturistTitle).required=false;
 const box=node('div','','checks');f.append(box);
 const upper=check(box,'Uppercase names',v.uppercaseNames);
 f.append(node('h2','GIS map defaults'));
 select('mapLayer','Base map',['satellite','osm','topo','dark']);
 number('mapZoom','Zoom level',3,19,1);number('mapLatitude','Center latitude',-90,90,'any');number('mapLongitude','Center longitude',-180,180,'any');
 finish(f,'Save registry settings');
}
show('overview');request('load');