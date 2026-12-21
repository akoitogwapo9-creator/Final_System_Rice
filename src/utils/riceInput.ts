import {OFFICIAL_15_BARANGAYS as places} from '../data/officialBarangayNames';
import {blocked} from './ricePolicy.js';

const commands = ('dashboard settings account accounts password login logout profile registry registration register records record reports report print preview export excel word columns logo logos position size spacing margins paper landscape portrait template official masterlist upload import gps gis map mapa mapping boundary polygon coordinates latitude longitude location landmarks facilities farmers farmer farms farm parcel parcels barangay barangays ektarya hektarya hectares hectare area total count summary compare search find open show help system buksan ablihi ilista maghanap hanapin magsasaka magsasakang sakahan basakan palayan magrehistro rehistro irehistro ikumpara kumpara itandi paano pano unsaon ilan ilang pila how many tagalog bisaya english').split(' ');
const names=places.map(b=>b.toLowerCase().replace(/-/g,'')).filter(b=>!b.includes(' '));
const vocabulary=[...commands,...names,'poblacion','district','silago'];
const keep=new Set([...vocabulary,...'ang mga para saan ano sino alin when where much what about price rice file form list pero wala nga lang iyang kami palay humay field type page date time item seed edit delete save add data area all sige sure okay cge dito dili naa bag tama taga bago daan role status balik ready yes hello tabang tanong only tags po thank year walk grow this that mayroon naman user can could more news game poem write play school email right crop planting barangay naay imo ko dayon salamat already new'.split(' ')]);
const alias:Record<string,string>={farmrs:'farmers',farmr:'farmer',frmer:'farmer',ilng:'ilang',mgprint:'print',magprint:'print',prnt:'print',prnit:'print',pritn:'print',opn:'open',mpa:'mapa',gsi:'gis',gsp:'gps',rpt:'report',reprot:'report',brgy:'barangay',brgyy:'barangay',brangay:'barangay',pano:'paano',iln:'ilan',ty:'salamat',frmr:'farmer',farmeres:'farmers',dshboard:'dashboard',tubaon:'Tuba-on',sapang:'Sap-ang'};
const out=/\b(population|weather|panahon bukas|politics|sports|movies?|news|jokes?|poem|poetry|song|lyrics|recipe|basketball|nba|games?|love|dating advice|math|capital of|movie|bitcoin|stocks?|price|presyo|pesticide|fertilizer|pataba|abono|peste|pests?|nanilaw|dilaw|nidalag|yellow|tungro|disease|sakit|gamot|treatment|treat|diagnose|planting advice|how to grow|magtanim|magtanom|cook|luto|write code)\b/i;

// Optimal string alignment counts a swapped pair as one typo.
export function distance(a:string,b:string){
 const d=Array.from({length:a.length+1},(_,i)=>Array.from({length:b.length+1},(_,j)=>i||j));
 for(let i=1;i<=a.length;i++)for(let j=1;j<=b.length;j++){
   d[i][j]=Math.min(d[i-1][j]+1,d[i][j-1]+1,d[i-1][j-1]+Number(a[i-1]!==b[j-1]));
   if(i>1&&j>1&&a[i-1]===b[j-2]&&a[i-2]===b[j-1])d[i][j]=Math.min(d[i][j],d[i-2][j-2]+1);
 }
 return d[a.length][b.length];
}
function nearest(word:string){
 if(Object.hasOwn(alias,word))return [alias[word]];
 if(keep.has(word)||word.length<4||word.length>17)return [];
 let best=word.length>=8?2:1;
 let matches:string[]=[];
 for(const key of vocabulary){
   if(Math.abs(key.length-word.length)>best)continue;
   const n=distance(word,key);
   if(n>best)continue;
   if(n<best){matches=[];best=n}
   matches.push(key);
 }
 return matches;
}

export function interpret(input:string,follow:boolean,knownName:boolean){
 let choices:string[]=[];
 if(input.length>600||blocked(input)||out.test(input))return {query:input,choices,ok:false};
 const personal=knownName||/\b(?:ni|kay|si|named|pangalan|name|id|tag|rsbsa)\b/i.test(input);
 let query=personal?input:input.replace(/[a-z0-9_@.-]+/gi,(part,offset)=>{
   const word=part.toLowerCase();
   if(!/^[a-z]+$/.test(word))return part;
   const hits=nearest(word);
   if(hits.length===1)return hits[0];
   if(hits.length>1&&!choices.length){
     const grouped=hits.filter(x=>!hits.includes(x.slice(0,-1))||!x.endsWith('s'));
     if(grouped.length===1)return grouped[0];
     choices=grouped.slice(0,3).map(x=>input.slice(0,offset)+x+input.slice(offset+part.length));
   }
   return part;
 });
 if(!personal)query=query.replace(/\bpob(?:lacion)?\.?\s*(?:district|dist\.?)?\s*([12])\b/gi,'Poblacion District $1').replace(/\btubaon\b/gi,'Tuba-on').replace(/\bsapang\b/gi,'Sap-ang');
 if(!personal&&/\bpoblacion\b(?!\s+district\s+\d)/i.test(query))
   choices=[1,2].map(n=>query.replace(/\bpoblacion(?:\s+district)?\b/i,'Poblacion District '+n));
 const place=places.some(b=>(' '+query.replace(/[?!,\.]/g,' ').toLowerCase()+' ').includes(' '+b.toLowerCase()+' '));
 const topic=/\b(farms?|farmers?|parcel[s]?|sakahan|bukid|palayan|basakan|uma|magsasaka\w*|mag-?uuma|barangays?|hectares?|h?ektarya\w*|registry|records?|dashboard|settings|profile|accounts?|users?|login|logout|sign (in|out)|gis|gps|map|mapa|mapping|magmapa|pagmapa|boundary|polygon|coordinates?|landmarks?|facilities|location|register|registration|magrehistro|irehistro|rehistro|reports?|masterlist|print|preview|export|logos?|excel|xlsx|csv|spreadsheet|import|rsbsa|database|system|app|portal|riceassistant|ricessistant|evaluation|sync|backup|filters?|planting form|crop form|season|variety|uninsured|pcic|insurance|photos?|tag number|rc\s*\d+)\b/i.test(query);
 const social=/^(hi|hello|hey|kumusta|kamusta|musta|how are you|good morning|maayong buntag|magandang umaga|tulong|tabang|help|patulong|salamat|maraming salamat|thanks|thank you|daghang salamat|what can you do|who are you|sino ka|kinsa ka|what is your job|nalilito|nalibog|naglisod|stuck|can you help me)( po| ka| man| naman| kaayo| today| riceassistant| please| there| so much)*[.!?, ]*$/i.test(query);
 const next=follow&&/^(yes|no|sige|sure|oo|opo|ok|okay|ge|cge|padayon|next|done|human na|tapos na|lahat|all|tanan|compare|itandi|ikumpara|size|position|gap after|spacing|pagitan|laki|pwesto|gidak.on|nakalista na|naa na|bago pa|bag-o pa|existing|wala|hindi|dili|no thanks|huwag muna|ayaw sa|how many|ilan|pila|lawak|area|total|summary)( po| please| na| lang| naman| diay)*[.!? ]*$/i.test(query);
 return {query,choices,ok:!blocked(query)&&!out.test(query)&&(knownName||topic||social||next||place||!!choices.length)};
}
