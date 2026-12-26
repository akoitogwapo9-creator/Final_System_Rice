import {useEffect,useState} from 'react';
import {supabase} from '../supabase';
import {BARANGAYS} from '../data/barangays';
import {calculateCropGrowthStage,RICE_VARIETIES} from '../data/riceVarieties';
import {outlook,weatherFlags,type Day} from '../data/outlook';
import {landingText} from '../locales/landing';
import {DEFAULT_BOARD_TITLE,landingBoard,showsSection,type LandingSection,type LandingSections} from '../data/landingContent';
import {BoardPhotos} from './BoardPhotos';
import type {Language} from '../types';

const LAYOUT={small:'md:grid-cols-[2fr_1fr]',medium:'md:grid-cols-2',large:'md:grid-cols-[2fr_3fr]',full:''};

export function FarmerBoard({language,sections,board:saved}:{language:Language;sections?:LandingSections;board?:unknown}){
 const board=landingBoard(saved);
 const show=(id:LandingSection)=>showsSection(sections,id);
 const t=(text:string)=>landingText(language,text);
 const flags=(d:Day)=>weatherFlags(d).split(' / ').map(t).join(' / ');
 const [stats,setStats]=useState<{farmers:number;parcels:number;hectares:number|null;updated:string|null}|null>(null);
 const [live,setLive]=useState(false);
 const [name,setName]=useState(BARANGAYS[0].name);
 const [date,setDate]=useState('');
 const [seed,setSeed]=useState('');
 const [weather,setWeather]=useState<{days:Day[];at:Date}|null>();
 const [refresh,setRefresh]=useState(0);
 const stage=calculateCropGrowthStage(date,seed);
 useEffect(()=>{
   let active=true;
   // The totals follow the records while the page is open. A lost connection keeps the last numbers.
   const load=()=>{if(!document.hidden)void supabase.rpc('rice_public_totals').then(({data,error})=>{if(active){setLive(!error);if(!error)setStats(data)}})};
   load();
   const timer=setInterval(load,15000);
   document.addEventListener('visibilitychange',load);
   return ()=>{active=false;clearInterval(timer);document.removeEventListener('visibilitychange',load)};
 },[]);
 useEffect(()=>{
   let active=true;
   const b=BARANGAYS.find(b=>b.name===name)!;
   setWeather(undefined);
   outlook(b.lat,b.lng).then(days=>{if(active)setWeather({days,at:new Date()})}).catch(()=>{if(active)setWeather(null)});
   const timer=setTimeout(()=>setRefresh(n=>n+1),3600000);
   return ()=>{active=false;clearTimeout(timer)};
 },[name,refresh]);
 const input='mt-1 block rounded-md border border-emerald-900/20 bg-white p-2 w-full text-sm font-normal';
 if(!show('totals')&&!show('weather')&&!show('harvest'))return null;
 return <section id="farmers" className="max-w-7xl mx-auto w-full px-4 sm:px-6 pt-8 text-emerald-950">
   {show('totals')&&<div className={'grid overflow-hidden rounded-2xl bg-[#123e30] text-white '+LAYOUT[board.size]}>
     <div className="p-6 md:p-8">
       <h2 className="font-serif text-3xl mt-2 font-bold">{t(board.title||DEFAULT_BOARD_TITLE)}</h2>
       <dl className="grid grid-cols-3 gap-2 mt-6">
         {[[stats?.farmers,t('Farmers')],[stats?.parcels,t('Farm lots')],[stats?.hectares,t('Hectares')]].map(([v,label])=>
           <div key={label}><dt className="text-sm text-emerald-100">{label}</dt><dd className="text-xl sm:text-3xl font-semibold">{v??'—'}</dd></div>)}
       </dl>
       <p className="mt-4 text-sm text-emerald-100">{stats&&live&&<span className="mr-2 inline-flex items-center gap-1.5 font-semibold text-white"><span aria-hidden="true" className="h-2 w-2 rounded-full bg-lime-300 motion-safe:animate-pulse"/>{t('Live')}</span>}{!stats?t('Registry totals unavailable'):stats.updated?t('Active registry · Last farm update')+' '+new Date(stats.updated).toLocaleDateString('en-PH'):t('No farms recorded yet')}</p>
     </div>
     <BoardPhotos board={board} language={language}/>
   </div>}
   {(show('weather')||show('harvest'))&&<div className={'mt-6 grid gap-6 '+(show('weather')&&show('harvest')?'lg:grid-cols-[2fr_1fr]':'')}>
     {show('weather')&&<div id="weather" className="scroll-mt-24">
       <div className="flex flex-wrap justify-between gap-3 items-end"><h3 className="font-serif text-2xl font-bold">{t('Farm weather')}</h3>
       <label className="text-xs font-bold">Barangay<select className={input} value={name} onChange={e=>setName(e.target.value)}>{BARANGAYS.map(b=><option key={b.name}>{b.name}</option>)}</select></label></div>
       <p className="text-sm my-3">{t('7-day outlook · Rainfall, high temperature and maximum wind')}</p>
       {weather ? <><div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-1">
       {weather.days.map(d=><div key={d.date} className={'p-2 rounded-md text-sm '+(weatherFlags(d)?'bg-amber-100':'bg-emerald-50')}>
       <b>{new Date(d.date+'T12:00').toLocaleDateString('en-PH',{month:'short',day:'numeric'})}</b>
       <p className="text-lg font-bold">{d.rain} mm</p><p>{d.heat}°C</p><p>{d.wind} km/h</p><p className="text-xs font-semibold mt-1">{flags(d)}</p></div>)}</div>
       <p className="mt-3 text-xs"><a className="underline" href="https://open-meteo.com/">Open-Meteo</a> · {t('Retrieved')} {weather.at.toLocaleString('en-PH')} · {t('Barangay estimate. Planning flags at 20 mm rain, 35°C or 35 km/h. Check PAGASA for official warnings.')}</p></> :
       weather===null?<p role="status">{t('Forecast unavailable.')} <button className="underline" onClick={()=>setRefresh(n=>n+1)}>{t('Retry')}</button></p>:<p>{t('Loading forecast…')}</p>}
       <details className="mt-5 border-y border-emerald-900/20 py-3 text-sm"><summary className="font-bold cursor-pointer">{t('Who can receive seed and fertilizer?')}</summary>
       <p className="mt-2">{t('Ask your LFT or the MAO about active programs in your barangay. If supplies are short, have your need, planting date and earlier assistance checked against the program rules. Registration is not a guarantee. Ask for a receipt, and have the MAO check any record that is wrong.')}</p></details>
     </div>}
     {show('harvest')&&<div id="harvest" className="min-w-0 scroll-mt-24 bg-gov-gold-soft rounded-xl p-5 space-y-3"><h3 className="text-xl font-serif font-bold">{t('When is the harvest?')}</h3>
       <label className="block text-sm font-semibold">{t('Rice variety')}<select className={input} value={seed} onChange={e=>setSeed(e.target.value)}><option value="">{t('Choose your variety')}</option>{RICE_VARIETIES.map(v=><option key={v.name}>{v.name}</option>)}</select></label>
       <label className="block text-sm font-semibold">{t('Planting date')}<input className={input} type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
       {weather && seed && date && stage.estimatedHarvestDate && weather.days.some(d=>weatherFlags(d) && d.date>=date && d.date<=stage.estimatedHarvestDate) &&
         <p className="text-sm font-semibold text-amber-900">{t('Weather flags overlap your growing window. Check field conditions with your LFT before scheduling fieldwork.')}</p>}
       <output className="block text-sm">{date&&seed&&stage.estimatedHarvestDate?<><strong>{t(stage.stage)}</strong><br/>{t('Estimated harvest')} · {stage.estimatedHarvestDate}<br/>{stage.maturityDays} {t('days from planting. Confirm in the field.')}</>:t('Select a variety and planting date for an estimate. Your entries stay on this device.')}</output>
     </div>}
   </div>}
 </section>
}
