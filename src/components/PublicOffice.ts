import { useEffect, useState } from 'react';
import { supabase } from '../supabase';
import type { OfficeContactInfo } from '../types';

export function facebookUrl(raw:string){
  try {
    const link=new URL(raw.trim());
    return link.protocol==='https:' && /^(www\.|m\.)?facebook\.com$/.test(link.hostname) && !link.username && !link.password && link.pathname!=='/' ? link.href : '';
  } catch {return ''}
}
export function officeFields(info:Partial<OfficeContactInfo>={}){
  const email=info.email?.trim()||'';
  const legacy=facebookUrl(email);
  return {schedule:info.schedule?.trim()||'',hotline:info.hotline?.trim()||'',mobile:info.mobile?.trim()||'',
    email:legacy?'':email,facebook:info.facebook?.trim()||legacy};
}

export function useHeroImage(raw=''){
  const url=raw.trim();
  const [loaded,setLoaded]=useState({key:'',src:''});
  const path=url.match(/\/storage\/v1\/object\/public\/farm-photos\/(landing_hero_bg-\d+\.[a-z0-9]+)$/i)?.[1];
  useEffect(()=>{
    if(!path)return;
    let active=true,src='';
    void supabase.storage.from('farm-photos').download(path).then(({data})=>{
      if(active && data && /^image\/(jpeg|png|webp|avif|gif)$/.test(data.type)){
        src=URL.createObjectURL(data);
        setLoaded({key:path,src});
      }
    }).catch(()=>{});
    return ()=>{active=false;if(src)URL.revokeObjectURL(src)};
  },[path]);
  if(path)return loaded.key===path?loaded.src:'';
  return /^(https:\/\/|data:image\/(png|jpeg|webp);base64,)/i.test(url)?url:'';
}
