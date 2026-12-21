import type { FarmParcel } from '../types';
import { farmerKey } from '../data/officeRegistry';
import { OFFICIAL_15_BARANGAYS } from '../data/officialBarangayNames';
import { distance } from './riceInput';

const normalize=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase()
  .replace(/['?]/g,'').replace(/[^\p{L}\d]+/gu,' ').trim();
const stop=new Set(('please kindly can you help me i want to find locate search show look up lookup for of the a an named name registered farmer farmers details info information records record farm farms is where who whose in at from '+ 
 'paki pakihanap pakisearch pakitingin tulungan akong maghanap hanap hanapin paghahanap tingnan ipakita pakita sino nasaan saan lokasyon magsasaka magsasakang bukid sakahan palayan mga ang ng sa kay si ni ko mo po ba nga naman itong ito kong yung '+ 
 'pangitaa pangita pangitaon pangitaag ngita ngitaa maghanap tabangi og ug ang kinsa kinsay asa dapit naa ba mag uuma maguuma basakan uma ni kang palihug nako iya iyang unsa unsay makita tan awa silago barangay brgy').split(' '));
const command=/\b(find|search|lookup|locate|hanapin|hanap|pakihanap|pakisearch|pangitaa?|ngitaa?|pangitaon|named|farmer name|magsasakang|(?:ni|kay|si|kang)\s+\p{L}+)/iu;
const reserved=/\b(ilan|ilang|pila|how many|total|report|reports|print|dashboard|settings|login|logout|compare|largest|missing|export|import|upload|register|registration|rehistro|gis|map|mapa|coordinates|gps|logo|logos|hello|salamat|sige|thanks|help|open|all|lahat|tanan)\b/i;
const places=OFFICIAL_15_BARANGAYS.map(normalize);

export function indexFarmers(parcels:FarmParcel[]){
 const groups=new Map<string,{rows:FarmParcel[],tokens:string[],label:string}>();
 for(const p of parcels){
   if(p.isArchived)continue;
   const key=farmerKey(p);
   if(!key)continue;
   const item=groups.get(key);
   if(item){item.rows.push(p);continue}
   const label=normalize(p.farmerGivenName&&p.farmerFamilyName?[p.farmerGivenName,p.farmerMiddleName,p.farmerFamilyName].filter(Boolean).join(' '):p.raiserName||p.farmerFamilyName||p.farmerGivenName||'');
   groups.set(key,{rows:[p],tokens:label.split(' ').filter(Boolean),label});
 }
 return groups;
}

function rank(words:string[],tokens:string[]){
 // Prefer exact tokens before assigning typo matches. Each name part is used once.
 const left=tokens.slice();
 let cost=0;
 for(const w of [...words].sort((a,b)=>Number(tokens.includes(b))-Number(tokens.includes(a))||b.length-a.length)){
   let best=Infinity,index=-1;
   for(const [i,t] of left.entries()){
     let n=Infinity;
     if(w===t)n=0;
     else if(w.length===1&&t.startsWith(w))n=0.4;
     else if(w.length>=3&&t.startsWith(w))n=0.6;
     else if(w.length>=4&&t.length>=3&&Math.abs(t.length-w.length)<=2){
       const d=distance(w,t);
       if(d<=(w.length>=7?2:1))n=d;
     }
     if(n<best){best=n;index=i}
   }
   if(index<0)return Infinity;
   left.splice(index,1);
   cost+=best;
 }
 return cost+left.length*0.01;
}

export function farmerSearch(raw:string,groups:ReturnType<typeof indexFarmers>,awaiting=false){
 if(raw.length>150)return;
 const clean=normalize(raw);
 const explicit=command.test(clean);
 const id=raw.replace(/^(?:(?:search|find|lookup)\s+)?(?:rsbsa|tag|id)(?:\s+(?:number|no))?[:#.\s-]+/i,'').trim().toLowerCase();
 if(/\d/.test(id)&&!/\bpoblacion (?:district )?[12]\b/.test(clean)){
   const keys=[...groups].filter(([,g])=>g.rows.some(p=>[p.tagNumber,p.swineNameOrId,p.rsbsa_no].some(v=>v?.trim().toLowerCase()===id))).map(([key])=>key);
   return keys.length||/^(rsbsa|tag|id)\b/i.test(raw)?keys:undefined;
 }
 if(reserved.test(clean)&&!explicit)return;
 const place=places.find(b=>(' '+clean+' ').includes(' '+b+' '));
 const scoped=place&&['sa ','in ','from ','brgy ','barangay '].some(pre=>clean.includes(pre+place));
 if(place&&!scoped&&!explicit)return;
 const words=(scoped?clean.replace(place!,''):clean).split(' ').filter(w=>w&&!stop.has(w));
 if(!words.length||words.length>7||!words.some(w=>w.length>=3)||words.some(w=>w.length>32))return;
 const hits:{key:string,score:number,label:string}[]=[];
 for(const [key,g] of groups){
   if(scoped&&!g.rows.some(p=>normalize(p.barangay||'')===place))continue;
   const score=rank(words,g.tokens);
   if(Number.isFinite(score))hits.push({key,score,label:g.label});
 }
 if(!hits.length&&!explicit&&!awaiting)return;
 return hits.sort((a,b)=>a.score-b.score||a.label.localeCompare(b.label)).map(h=>h.key);
}
