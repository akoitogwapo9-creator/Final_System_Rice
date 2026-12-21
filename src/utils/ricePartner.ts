import type {Focus} from './farmerGuide';
import { OFFICIAL_15_BARANGAYS as names } from '../data/officialBarangayNames';
import { farmerKey } from '../data/officeRegistry';
import type { FarmParcel } from '../types';

type Lang='english'|'tagalog'|'bisaya';
export type Thread={focus?:Focus,topic?:'stats'|'compare'|'help'|'print'|'logo'|'farm'|'map',area?:string,choices?:string[]};
export function partner(q:string,lang:Lang,m:Thread,parcels:FarmParcel[],allowed:(b:string)=>boolean,admin:boolean){
 const t=(en:string,tl:string,ce:string)=>lang==='english'?en:lang==='tagalog'?tl:ce;
 const norm=(s:string)=>' '+s.toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()+' ';
 const raw=norm(q);
 const places=names.filter(b=>raw.includes(norm(b))).sort((a,b)=>raw.indexOf(norm(a))-raw.indexOf(norm(b)));
 const [here,second]=places;
 const yes=/^(yes|please|go ahead|sige|oo|opo|ok|okay|ge|cge|sure|padayon|next|done|human na|tapos na)( po| please| na)?[!. ]*$/i.test(q);
 const say=(topic:Thread['topic'],text:string,...choices:string[])=>{
   m.topic=topic;m.choices=choices;return text;
 };
 m.choices=[];
 const count=t('Count farms','Bilang ng sakahan','Pila ka uma');
 const print=t('Print a report','Paano mag-print?','Unsaon pag-print?');
 const map=t('Map a farm','Paano magmapa?','Unsaon pagmapa?');
 const ask=t('What are you working on? We can check a barangay, map a field or prepare a report.','Ano ang ginagawa mo ngayon? Puwede nating tingnan ang isang barangay, magmapa ng sakahan o gumawa ng report.','Unsay atong unahon? Pwede ta motan-aw sa datos sa barangay, magmapa sa uma o maghimo og report.');
 if(/^(kumusta|kamusta|how are you|musta|how's it going)( ka| naman| po| riceassistant| today| doing| kaayo| man)*[?.! ]*$/i.test(q)){
   return say('help',t("I'm ready to help. How's your work going? If you're stuck, tell me what you see on screen.",'Handa akong tumulong. Kumusta ang trabaho mo? Kung may hindi gumagana, sabihin mo kung ano ang nasa screen.','Andam ko motabang. Kumusta imong trabaho? Kung naa kay problema, isulti unsay makita sa screen.'),count,map,print);
 }
 if(/(how|paano|unsaon|help|patulong|tabang|gusto|need|want|nais|gusto ko).*(rehistro|register|registration|enroll|add (a )?(new )?farm)/i.test(q)){
   if(!admin)return say(undefined,t('Ask the Central Admin to add the farm. You can check the record in Rice Farm Records.','Central Admin ang magdadagdag ng sakahan. Puwede mong tingnan ang tala sa Rice Farm Records.','Ang Central Admin ang makadugang sa uma. Masusi nimo ang rekord sa Rice Farm Records.'));
   return say('farm',t('Check Rice Farm Records first so we avoid duplicates. Is the farmer already listed?','Tingnan muna ang Rice Farm Records para maiwasan ang doble. Nasa listahan na ba ang magsasaka?','Tan-awa una ang Rice Farm Records aron dili madoble. Naa na ba ang mag-uuma sa listahan?'),t('Already listed','Nakalista na','Naa na'),t('New farmer','Bago pa','Bag-o pa'));
 }
 if(m.topic==='farm'&&admin&&(yes||/listed|nakalista|naa na|existing|new farmer|bago|bag-o|wala|hindi|^no$|dili/i.test(q))){
   const existing=!/new farmer|bago|bag-o|wala|hindi|^no$|dili/i.test(q);
   return say('farm','Register Farmer & Farm > '+(existing?'Existing farmer':'New farmer')+'. '+(existing?t('Check the identifier before attaching another farm.','Itugma muna ang ID bago idagdag ang isa pang sakahan.','Itandi ang ID una idugang ang laing uma.'):t('Fill in the required profile fields.','Punan ang required fields ng profile.','Kompletoha ang gikinahanglang impormasyon.'))+' '+t('Next, choose Farm & GPS.','Sunod, piliin ang Farm & GPS.','Sunod, pilia ang Farm & GPS.'),map);
 }
 if(/^(salamat|thank you|thanks|daghang salamat|maraming salamat)( po| kaayo| ka| riceassistant| so much)*[.! ]*$/i.test(q))return say(m.topic,t("You're welcome! We can pick this up whenever you're ready.",'Walang anuman! Balikan natin ito kapag handa ka na.','Walay sapayan! Pwede nato ni ipadayon unya.'));
 if(/^(hi|hello|hey|kumusta|kamusta|help|tabang|tulong|patulong|good morning|maayong buntag|magandang umaga|can you help me)( po| ka| riceassistant| naman| there| today| ba| please)*[?!. ,]*$/i.test(q)||/nalilito|nalibog|hindi ko alam|di ko kabalo|i.m lost|stuck|frustrated|nahihirapan|naglisod|what can you do/i.test(q))
   return say('help',(/nalilito|nalibog|stuck|nahihirapan|naglisod|frustrated/i.test(q)?t("Let's take it one step at a time. ",'Dahan-dahan lang, sabay tayo. ','Hinay-hinay lang, tabangan tika. '):'')+ask,count,map,print);
 if(/^(no|no thanks|huwag muna|dili|ayaw sa|wag muna|hindi muna)[. !]*$/i.test(q))return say(undefined,t("Okay, we'll pause here.",'Sige, dito muna tayo.','Sige, kutob lang sa ta diri.'));
 if(/logo/i.test(q)){
   return say('logo',t('Open Print Official Reports and expand Print logos. Which part should we adjust?','Sa Print Official Reports, buksan ang Print logos. Ano ang gusto mong ayusin?','Sa Print Official Reports, ablihi ang Print logos. Unsa ang usbon nato?'),'Size','Position','Gap after');
 }
 if(m.topic==='logo'&&/size|laki|gidak|position|pwesto|puwesto|gap|spacing|pagitan|distans/i.test(q)){
   const slider=/gap|spacing|pagitan|distans/i.test(q)?'Gap after':/position|pwesto|puwesto/i.test(q)?'Left / right, Up / down':'Size';
   return say('logo',t('On the logo you want to change, adjust ','Sa napili mong logo, galawin ang ','Sa napili nga logo, usba ang ')+slider+t('. Check the header in Preview.','. Tingnan ang header sa Preview.','. Tan-awa ang header sa Preview.')+(admin?' Save for all reports.':''),'Size','Position','Gap after');
 }
 if((/print|report/i.test(q)&&!/open|export|download|excel|upload|import|show|buksan|ablihi|masterlist|ipakita|pakita|how many|ilan|pila/i.test(q))||m.topic==='print'&&yes){
   return say('print',t('In Print Official Reports, choose the template, barangay and season. Should we adjust the logos or export?','Sa Print Official Reports, piliin ang template, barangay at season. Logo ba ang aayusin natin o mag-e-export ka na?','Sa Print Official Reports, pilia ang template, barangay ug season. Usbon nato ang logo o mag-export na?'),'Print logos','Export Word','Export Excel');
 }
 if(/map a farm|magmapa|pagmapa|how.*boundary|paano.*boundary|unsaon.*boundary/i.test(q)){
   return say('map',admin?t('In Farm & GPS, place the pin at the center of the farm. Ready to draw the boundary?','Sa Farm & GPS, ilagay ang pin sa gitna ng bukid. Handa ka nang iguhit ang hangganan?','Sa Farm & GPS, ibutang ang pin sa tunga sa uma. Andam na ka modrowing sa utlanan?'):t('Use GIS Rice Map to check the location. Ask the Central Admin to update the parcel.','Tingnan sa GIS Rice Map ang lokasyon. Central Admin ang mag-a-update ng parcel.','Tan-awa sa GIS Rice Map ang lokasyon. Ang Central Admin ang mo-update sa parcel.'),...(admin?[t('Yes','Oo','Sige')]:[]));
 }
 if(m.topic==='map'&&yes&&admin)return say(undefined,t('Choose Draw boundary. Click at least three corners in order, then Finish boundary. Check the shape before Review.','Piliin ang Draw boundary. I-click nang sunod-sunod ang tatlo o higit pang sulok, saka Finish boundary. Suriin ang hugis bago ang Review.','Pilia ang Draw boundary. I-click ang labing menos tulo ka eskina sa hustong han-ay, dayon Finish boundary. Tan-awa ang porma una sa Review.'));

 const compare=/compare|kumpara|itapat|ihambing|itandi|difference|pagkakaiba|kalainan|mas malaki|mas dako|versus|\bvs\b/i.test(q);
 const stats=/how many|ilan|pila|total|count|kabuuan|bilang|lawak|area|hectare|ektarya|summary|pila ka/i.test(q);
 const follow=m.topic==='stats'||m.topic==='compare';
 const all=/\b(all|lahat|tanan|silago|overall)\b/i.test(q);
 const known=names.filter(allowed);
 if(places.some(b=>!allowed(b)))return say(undefined,t('That barangay is outside your assigned area.','Wala sa sakop ng account mo ang barangay na iyon.','Dili sakop sa imong account kana nga barangay.'));
 if(/yield|harvest|fertilizer|seed|binhi|abono|per hectare|per ha|\b(ni|kay|kg|ani)\b|missing|verified|pending|average|rank|most |pinaka|open|find|search|upload|import|export|excel|register a|navigate|coordinates|date|season|202\d/i.test(q))return;
 const short=here&&raw.replace(norm(here).trim(),'').trim().split(/\s+/).every(w=>/^(sa|naman|ang|saang|what|how|about|and|ug|diay|in|po|lang|brgy|barangay|ra|pala|sorry|ay|dili|hindi|nalang|na|instead|)$/i.test(w));
 if(!(short||compare&&(follow||here)||stats&&(here||follow||/farm|magsasaka|mag-?uuma|parcel|bukid|sakahan|hectare|ektarya|area|record|lot|palayan|lawak|registry|uma\b/i.test(q))||follow&&(all||yes||/^(sa |what about |how about |brgy|barangay)/i.test(q))))return;
 const options=known.filter(b=>b!==m.area).slice(0,3);
 if(!here&&!all&&!compare&&/\b(sa|in|brgy|barangay|about)\s+\w+/i.test(q))return say('stats',t('Which Silago barangay do you mean?','Aling barangay ng Silago ang ibig mo?','Asa nga barangay sa Silago?'),...options);
 const pair=!all&&(!!second||m.topic==='compare'||compare||(follow&&yes&&!!m.area));
 const a=all?undefined:second?here:pair?m.area:here||(follow?m.area:undefined);
 const b=second||(pair&&here!==a?here:undefined);
 if(pair&&(!a||!b||a===b)){
   m.area=a||here;
   return say('compare',m.area?t('Which barangay should I compare with ','Aling barangay ang ikukumpara natin sa ','Asang barangay ang itandi nato sa ')+m.area+'?':t('Which two barangays should we compare?','Aling dalawang barangay ang ikukumpara?','Asa nga duha ka barangay ang itandi nato?'),...known.filter(x=>x!==m.area).slice(0,3));
 }
 const summary=(place?:string)=>{
   const rows=parcels.filter(p=>allowed(p.barangay)&&(!place||norm(p.barangay)===norm(place)));
   const n=new Set(rows.map(farmerKey)).size;
   const ha=rows.reduce((s,p)=>s+(Number(p.weightKg)||0),0);
   const text=(place||t('Accessible records','Sakop ng account','Sakop sa account'))+' - '+(rows.length?
   n+t(n===1?' farmer, ':' farmers, ',' magsasaka, ',' mag-uuma, ')+rows.length+t(rows.length===1?' parcel, ':' parcels, ',' sakahan, ',' uma, ')+ha.toFixed(2)+' ha':t('no records loaded','walang naka-load na record','walay na-load nga rekord'));
   return {text,ha,has:!!rows.length};
 };
 const first=summary(a);
 m.area=b||a;
 if(b&&a){
   const next=summary(b),diff=Number((first.ha-next.ha).toFixed(2));
   const result=!first.has||!next.has?t('I need records for both places to compare.','Kailangan ng tala sa parehong lugar para makumpara.','Kinahanglan og rekord sa duha aron matandi.'):diff===0?t('Equal recorded area.','Pareho ang lawak.','Pareho ang gilapdon.'):(diff>0?a:b)+t(' has more registered land by ',' ang mas malawak nang ',' ang mas lapad og ')+Math.abs(diff).toFixed(2)+' ha.';
   return say('stats',[first.text,next.text,result].join('\n\n'),t('All','Lahat','Tanan'),print);
 }
 return say('stats',first.text+(a&&known.length>1?t('\n\nWant to compare it with another barangay?','\n\nIkumpara natin sa ibang barangay?','\n\nItandi nato sa laing barangay?'):''),...(a&&known.length>1?[t('Compare','Ikumpara','Itandi'),t('All','Lahat','Tanan')]:options),print);
}
