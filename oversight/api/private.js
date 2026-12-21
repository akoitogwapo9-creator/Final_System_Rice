export default async function handler(req,res) {
  const location_hint=['city','country'].map(part=>{
    try{return decodeURIComponent(String(req.headers['x-vercel-ip-'+part]||'').replace(/\+/g,' ')).replace(/[^A-Za-z0-9 .()'-]/g,'').trim().slice(0,48)}
    catch{return ''}
  }).filter(Boolean).join(', ');
  const url='https://fzimfyncnshbnyuzncfz.supabase.co';
  const key=process.env.REGISTRY_PUBLIC_KEY;
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Robots-Tag','noindex, nofollow');
  const fail=(status=403)=>res.status(status).json({error:status===429?'Too many attempts. Wait 15 minutes.':status===503?'The registry is temporarily unavailable. Please try again.':req.body?.action==='login'?'Sign-in failed. Check your email and password, then confirm your email using the latest verification link.':'Session expired or access denied. Sign in again.'});
  if(req.method!=='POST' || req.headers.origin!=='https://'+req.headers.host || req.headers['content-type']!=='application/json')return fail();
  const cookie='__Host-oversight';
  const setCookie=(token,age)=>res.setHeader('Set-Cookie',cookie+'='+token+'; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age='+age);
  let token=(req.headers.cookie||'').split('; ').find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1);
  const {action,email,password,officer,enable}=req.body||{};
  async function call(path,body){
    const response=await fetch(url+path,{method:body?'POST':'GET',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(11000)});
    if(!response.ok)throw Error();
    return response.status===204?null:response.json();
  }
  try {
    if(action==='logout'){
      setCookie('',0);
      if(token)await call('/auth/v1/logout?scope=local',{});
      return res.json({closed:true});
    }
    if(action==='login'){
      if(typeof email!=='string'||!email.includes('@')||typeof password!=='string')return fail();
      const auth=await fetch(url+'/functions/v1/staff-accounts',{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({action:'signIn',username:email,password})});
      if(!auth.ok)return fail(auth.status===429?429:auth.status>=500?503:403);
      token=(await auth.json()).access_token;
    }
    const rpc=(name,data={})=>call('/rest/v1/rpc/registry_'+name,data);
    if(!token || await rpc('is_super_admin')!==true){
      if(action==='login'&&token)await call('/auth/v1/logout?scope=local',{});
      return fail();
    }
    if(action==='login'){
      await rpc('note_device',{location_hint,agent:String(req.headers['user-agent']||'').slice(0,440)+(typeof req.body.model==='string' && /^[a-zA-Z0-9 ._+-]{2,60}$/.test(req.body.model)?'; Model='+req.body.model:'')}).catch(()=>null);
      setCookie(token,1800);
    }
    if(action==='console'){
      const {task,input}=req.body;
      const system=['defaults','save_defaults','farm_update'].includes(task);
      if(!['defaults','save_defaults','farm_update','account','profile','farms','dispatch','site','landing','branding','barangay'].includes(task)||!input||typeof input!=='object'||Array.isArray(input))return fail();
      try{return res.json(await rpc(system?'super_edit':'console',{task,input}))}
      catch{return res.status(409).json({error:'Invalid or outdated details. Reload before trying again.'})}
    }
    if(action==='status'){
      if(typeof enable!=='boolean'||typeof officer!=='string')return fail();
      try {
        if(req.body.role==='Admin')await rpc('super_admin_access',{account:officer,enabled:enable});
        else if(req.body.role==='LFT')await rpc('super_control',{officer,enable_access:enable});
        else return fail();
      } catch {return res.status(409).json({error:'Unable to change access. Check account status and retain at least one active administrator.'})}
    }
    const {filters={},before}=req.body;
    const keyText=k=>typeof filters[k]==='string'?filters[k].trim().slice(0,100):'';
    const data=await rpc('super_dashboard',{
      before_id:Number.isSafeInteger(before)&&before>0?before:null,
      search_text:keyText('search_text'),module_name:keyText('module_name'),event_type:keyText('event_type'),
      since_day:keyText('since_day')||null,until_day:keyText('until_day')||null
    });
    const {tab,section}=req.body;
    if(typeof tab==='string' && typeof section==='string')
      await rpc('heartbeat',{tab,section,agent:String(req.headers['user-agent']||'').slice(0,440)+(typeof req.body.model==='string' && /^[a-zA-Z0-9 ._+-]{2,60}$/.test(req.body.model)?'; Model='+req.body.model:'')}).catch(()=>null);
    const online=await rpc('online_now').catch(()=>null);
    return res.json({...data,online,events:data.events.slice(0,30),more:data.events.length>30,updated:new Date().toISOString()});
  } catch{return fail(503);}
}
