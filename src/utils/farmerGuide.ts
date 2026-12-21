import type {FarmParcel} from '../types';
import {OFFICIAL_15_BARANGAYS} from '../data/officialBarangayNames';

type Mode='summary'|'largest'|'smallest'|'review'|'map'|'other'|'compare'|'choose'|'reset'|'status';
export type Focus={key:string, tags?:string[], offer?:Mode};
export const areaOf=(p:FarmParcel)=>{
 const n=Number(p.weightKg??p.areaHa);
 return Number.isFinite(n)&&n>0?n:undefined;
};
export const hasPoint=(p:FarmParcel)=>Number.isFinite(p.lat)&&Number.isFinite(p.lng)&&Math.abs(p.lat)<=90&&Math.abs(p.lng)<=180&&p.lat!==0&&p.lng!==0;

export function intent(text:string,focus:Focus):Mode|undefined{
 const q=text.toLowerCase().trim().replace(/[?!.,]+$/,'');
 if(/^(new search|another farmer|ibang magsasaka|ibang farmer|lain nga mag-uuma|reset|start over|hanap ulit|iba naman)$/.test(q))return 'reset';
 if(/^(oo|sige|ge|cge|yes|ok|okay|sure|go ahead|padayon|please|next|opo)( po| please| na| lang)*$/.test(q))return focus.offer||'choose';
 if(OFFICIAL_15_BARANGAYS.some(b=>q.includes(b.toLowerCase()))||/\b(lahat ng farmers|all farmers|barangay|municipal|silago|brgy|season|harvest|yield|export|report|upload|print|registration|register|add|delete|edit|remove|find|farmers|magsasaka|hanapin|pangita|search|ni|kay|si|named|how to|paano|unsaon)\b/.test(q))return;
 if(/^(yung iba|yung isa|ang isa|ang uban|ang usa|ang lain|the other one|others|the others|iba pa)( naman| pud| pa)?$/.test(q))return 'other';
 if(/pinaka\s*malaki|pinaka\s*dako|largest|biggest|widest|pinakamalawak|mas malaki|mas dako|kinadak/.test(q))return 'largest';
 if(/pinaka\s*maliit|pinaka\s*gamay|smallest|mas maliit|mas gamay/.test(q))return 'smallest';
 if(/kulang|missing|incomplete|check details|check records|suriin|susihon|review data|unsa pay kuwang|kuwang|ano pa ang kailangan|walang gps|walay gps/.test(q))return 'review';
 if(/status|verified|verification|na-verify|na verify/.test(q))return 'status';
 if(/compare|difference|pagkakaiba|kumpara|itandi|kalainan|lamang/.test(q))return 'compare';
 if(/\b(map|mapa|locate|location|lokasyon|saan|nasaan|asa|diin|where|gps|coordinates)\b/.test(q))return 'map';
 if(/\b(how many|how much|total|ilan|ilang|lawak|laki|pila|area|ektarya|hectares?|ha|summary|buod|kabuohan|lahat ng sakahan|all parcels|all farms|tanan nga uma)\b/.test(q))return 'summary';
 if(/^(what next|what should i do|ano na|ano pa|ano ang susunod|anong susunod|unsay sunod|unsay buhaton|help|next step|tapos|bakit|why|ngano)$/.test(q))return 'choose';
}

export function guide(mode:Mode,focus:Focus,rows:FarmParcel[],name:string,lang:'english'|'tagalog'|'bisaya'){
 const t=(en:string,tl:string,ce:string)=>lang==='english'?en:lang==='tagalog'?tl:ce;
 const total=t('All farms','Lahat ng sakahan','Tanan nga uma'), largest=t('Largest','Pinakamalaki','Pinakadako');
 const review=t('Check details','Suriin ang kulang','Susihon ang kuwang'), map=t('Show location','Tingnan sa mapa','Asa dapit?');
 const other=t('The others','Yung iba','Ang uban'),compare=t('Compare','Ikumpara','Itandi');
 const data=rows.map(p=>({p,ha:areaOf(p)}));
 const missing=data.filter(({p,ha})=>!ha||!hasPoint(p));
 const fmt=(n:number)=>n.toFixed(2)+' ha';
 const line=(p:FarmParcel)=>[p.tagNumber,p.barangay,areaOf(p)?fmt(areaOf(p)!):t('area missing','walang sukat','walay sukod')].filter(Boolean).join(' - ');
 const details=(list:FarmParcel[])=>list.map(line).join('\n');
 const askReview=t('Want to check which fields are missing?','Tingnan natin kung ano ang kulang?','Susihon nato unsay kuwang?');
 const reply=(text:string,list:FarmParcel[],offer:Mode,choices:string[])=>{
   focus.offer=offer;
   focus.tags=list.map(p=>p.tagNumber);
   return {text,results:list,choices:[...new Set(choices)]};
 };
 const selected=rows.filter(p=>focus.tags?.includes(p.tagNumber));
 const more=rows.length>1;
 if(mode==='review'){
   const lines=missing.map(({p,ha})=>p.tagNumber+' - '+[!ha?t('area','sukat','sukod'):'',!hasPoint(p)?'GPS':''].filter(Boolean).join(' + '));
   return reply(missing.length?t('Check these fields before reporting','Suriin bago mag-report','Susihon una mag-report')+'\n'+lines.join('\n')+'\n\n'+t('Use View Full Record to check the source.','Gamitin ang View Full Record para masuri ang tala.','Gamita ang View Full Record aron masusi ang rekord.'):t('Every parcel has an area and GPS point. Field accuracy still needs verification.','May sukat at GPS point ang bawat sakahan. Kailangan pa ring i-verify ang lokasyon sa field.','Naa nay sukod ug GPS point ang matag uma. Susihon pa ang lokasyon sa field.'),missing.map(x=>x.p),'summary',[total,map]);
 }
 if(mode==='status'){
   return reply(rows.map(p=>p.tagNumber+' - '+(p.parcelVerificationStatus||t('No status recorded','Walang nakatalang status','Walay status'))).join('\n'),rows,'review',[review,total]);
 }
 if(mode==='map'||mode==='other'){
   const list=mode==='other'?rows.filter(p=>!selected.includes(p)):selected.length?selected:rows;
   if(!list.length)return reply(t('Which parcel do you want to check?','Aling sakahan ang titingnan natin?','Asang uma ang atong tan-awon?'),rows,'summary',[total,largest]);
   const missingGPS=list.some(p=>!hasPoint(p));
   return reply(details(list)+'\n\n'+(missingGPS?t('Some coordinates are missing. Check the record before locating the farm.','May kulang na GPS. Suriin muna ang record bago hanapin sa mapa.','Naay kulang nga GPS. Susiha una ang rekord.'):t('Use Locate on GIS Map below the parcel.','Piliin ang Locate on GIS Map sa ilalim ng sakahan.','Pilia ang Locate on GIS Map sa ubos sa uma.')),list,missingGPS?'review':'summary',[...(list.length<rows.length?[other]:[]),...(missingGPS?[review]:[]),total]);
 }
 if(mode==='largest'||mode==='smallest'||mode==='compare'){
   if(data.some(d=>!d.ha))return reply(t('A parcel has no area, so I cannot compare all of them yet. ','May sakahang walang sukat kaya hindi ko pa maikumpara ang lahat. ','Naay uma nga walay sukod, dili pa matandi ang tanan. ')+askReview,[],'review',[review,total]);
   const sorted=data.slice().sort((a,b)=>b.ha!-a.ha!);
   const max=sorted[0].ha!,min=sorted[sorted.length-1].ha!;
   const list=sorted.filter(d=>mode==='compare'||d.ha===(mode==='smallest'?min:max)).map(d=>d.p);
   const intro=!more?t('Only one parcel is listed.','Isa lang ang nakatalang sakahan.','Usa ra ang uma.'):max===min?t('All parcels have the same recorded area.','Pare-pareho ang lawak ng mga sakahan.','Pareho ang sukod sa mga uma.'):mode==='compare'?t('Largest to smallest. Difference between extremes','Mula pinakamalaki hanggang pinakamaliit. Agwat','Gikan sa pinakadako hangtod sa pinakagamay. Kalainan')+' - '+fmt(max-min):mode==='largest'?largest:t('Smallest','Pinakamaliit','Pinakagamay');
   const canMap=list.every(hasPoint);
   return reply(intro+'\n'+details(list)+'\n\n'+(canMap?t('Want to see the location?','Gusto mong makita sa mapa?','Tan-awon nato sa mapa?'):askReview),list,canMap?'map':'review',[canMap?map:review,...(list.length<rows.length?[other]:[]),total]);
 }
 const sum=data.reduce((a,d)=>a+(d.ha||0),0);
 const count=data.filter(d=>d.ha).length;
 const summary=t(name+' has ','May ','Adunay ')+rows.length+t(more?' farms on file':' farm on file',' sakahan sa tala ni '+name,' ka uma sa rekord ni '+name)+(count===rows.length?t(', totaling ',', na may kabuuang lawak na ',', nga may kinatibuk-ang sukod nga ')+fmt(sum)+'.':t(' - known area only',' - sukat ng may datos lang',' - sukod sa naay datos lang')+' ('+count+'/'+rows.length+')'+(count?' '+fmt(sum):''));
 const offer=missing.length?askReview:more?t('Should I compare the farm sizes?','Ikumpara natin ang lawak ng mga sakahan?','Itandi nato ang gidak-on sa mga uma?'):t('Want to see the location?','Tingnan natin sa mapa?','Tan-awon nato sa mapa?');
 return reply(summary+'\n\n'+offer,mode==='choose'?[]:rows,missing.length?'review':more?'compare':'map',[...(missing.length?[review]:[]),...(more?[compare,largest]:[]),map]);
}
