import {useEffect, useState, useRef} from 'react';
import {supabase} from '../supabase';
import type {PortalTab} from '../types';

export const pageNames: Record<PortalTab,string> = {
 dashboard:'Dashboard',lft_dashboard:'LFT dashboard',brgy_dashboard:'Barangay dashboard',
 map:'Rice map',gis_measure:'GIS measure',eartags:'Farm records',subsidies:'Distribution',
 reports:'Reports',accounts:'Accounts',photos:'Media',evaluation:'Evaluation',settings:'Settings',
 legal_decrees:'Legal decrees',barangays:'Barangays',account:'My account',registry_form:'Form settings',
 // The presence service accepts a fixed list of names, so newer pages report the closest one.
 harvest:'Farm records',crop_health:'Farm records',crop_advisor:'Farm records',activity:'Reports',messages:'My account',
 aid_programs:'Distribution',aid_priority:'Distribution',aid_stock:'Distribution',aid_history:'Distribution',landing_cms:'Settings',field_reports:'Farm records',notices:'My account'
};

export function useLivePage(section:string){
 const current=useRef(section);
 const update=useRef<()=>void>(()=>{});
 useEffect(()=>{current.current=section;if(section)update.current()},[section]);
 const enabled=!!section;
 useEffect(()=>{
  if(!enabled||!crypto.randomUUID)return;
  const tab=crypto.randomUUID();
  let stopped=false;
  let agent=navigator.userAgent.slice(0,440);
  const hints=(navigator as Navigator & {userAgentData?:{getHighEntropyValues:(h:string[])=>Promise<{model?:string}>}}).userAgentData;
  hints?.getHighEntropyValues(['model']).then(({model})=>{
    if(!stopped && model && /^[a-zA-Z0-9 ._+-]{2,60}$/.test(model)){
      agent+='; Model='+model;
      tick();
    }
  }).catch(()=>{});

  const send=async(leaving=false)=>{
   try{
    await supabase.rpc('registry_heartbeat',{tab,section:current.current,agent,leaving});
    if(!leaving && (stopped || document.hidden))await supabase.rpc('registry_heartbeat',{tab,section:current.current,leaving:true});
   }catch{ /* Connectivity issues must not block the workspace. */ }
  };
  const tick=()=>{if(!document.hidden&&!stopped)void send()};
  const leave=()=>{void send(true)};
  const visibility=()=>document.hidden?leave():tick();
  update.current=tick; tick();
  const handle=setInterval(tick,15000);
  document.addEventListener('visibilitychange',visibility);
  window.addEventListener('pagehide',leave);
  window.addEventListener('pageshow',tick);
  return ()=>{stopped=true;update.current=()=>{};clearInterval(handle);document.removeEventListener('visibilitychange',visibility);window.removeEventListener('pagehide',leave);window.removeEventListener('pageshow',tick);leave()};
 },[enabled]);
}

export function VisitorPresence({login=false}:{login?:boolean}){
 const [enabled,enable]=useState(()=>{
   try{return window.self===window.top && localStorage.getItem('registry-visitor-opt-out')!=='yes'}catch{return false}
 });
 const [section,setSection]=useState('Landing page');
 useEffect(()=>{
   if(!enabled||login)return;
   const sections:Record<string,string>={'barangays-section':'Public directory','legal-decrees-section':'Public laws','about-section':'Office information','contact-section':'Contact information'};
   const check=()=>{
    let active='Landing page';
    for(const [id,label] of Object.entries(sections)){
     const rect=document.getElementById(id)?.getBoundingClientRect();
     if(rect&&rect.top<innerHeight*.55&&rect.bottom>innerHeight*.35)active=label;
    }
    setSection(active);
   };
   check();window.addEventListener('scroll',check,{passive:true});
   return ()=>window.removeEventListener('scroll',check);
 },[enabled,login]);
 useLivePage(enabled?(login?'Staff sign in':section):'');
 if(window.self!==window.top)return null;
 return <div className="bg-emerald-950 text-emerald-50 flex flex-wrap items-center justify-center gap-x-3 px-4 py-1.5 text-[11px]">
   <span>{enabled?'Anonymous live count shares your device type and available model, browser, OS and current section with the site administrator.':'Anonymous live count is off on this device.'}</span>
   <button type="button" className="font-bold underline" onClick={()=>{try{localStorage.setItem('registry-visitor-opt-out',enabled?'yes':'no')}catch{}enable(!enabled)}}>{enabled?'Opt out':'Join count'}</button>
 </div>
}