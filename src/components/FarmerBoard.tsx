import {useEffect,useState} from 'react';
import {supabase} from '../supabase';
import {BARANGAYS} from '../data/barangays';
import {calculateCropGrowthStage,RICE_VARIETIES} from '../data/riceVarieties';
import {outlook,weatherFlags,type Day} from '../data/outlook';

export function FarmerBoard(){
 const [stats,setStats]=useState<{farmers:number;parcels:number;hectares:number;updated:string}|null>(null);
 const [name,setName]=useState(BARANGAYS[0].name);
 const [date,setDate]=useState('');
 const [seed,setSeed]=useState('');
 const [weather,setWeather]=useState<{days:Day[];at:Date}|null>();
 const [refresh,setRefresh]=useState(0);
 const stage=calculateCropGrowthStage(date,seed);
 useEffect(()=>{
   let active=true;
   supabase.rpc('rice_public_totals').then(({data})=>{if(active)setStats(data)});
   return ()=>{active=false};
 },[refresh]);
 useEffect(()=>{
   let active=true;
   const b=BARANGAYS.find(b=>b.name===name)!;
   setWeather(undefined);
   outlook(b.lat,b.lng).then(days=>{if(active)setWeather({days,at:new Date()})}).catch(()=>{if(active)setWeather(null)});
   const timer=setTimeout(()=>setRefresh(n=>n+1),3600000);
   return ()=>{active=false;clearTimeout(timer)};
 },[name,refresh]);
 const input='mt-1 block rounded-md border border-emerald-900/20 bg-white p-2 w-full text-sm font-normal';
 return <section id="farmers" className="max-w-7xl mx-auto w-full px-4 sm:px-6 pt-8 text-emerald-950">
   <div className="grid md:grid-cols-2 overflow-hidden rounded-2xl bg-[#123e30] text-white">
     <div className="p-6 md:p-8">
       <p className="text-xs tracking-widest text-amber-200 uppercase font-bold">Silago · Southern Leyte</p>
       <h2 className="font-serif text-3xl mt-2 font-bold">Ang atong mga basakan</h2>
       <dl className="grid grid-cols-3 gap-2 mt-6">
         {[[stats?.farmers,'Farmers'],[stats?.parcels,'Farm lots'],[stats?.hectares,'Hectares']].map(([v,label])=>
           <div key={label}><dt className="text-sm text-emerald-100">{label}</dt><dd className="text-xl sm:text-3xl font-semibold">{v??'—'}</dd></div>)}
       </dl>
       <p className="mt-4 text-xs text-emerald-100">{stats?'Active registry · Last farm update '+new Date(stats.updated).toLocaleDateString('en-PH'):'Registry totals unavailable'}</p>
     </div>
     <img alt="Illustration of rice paddies and hills at sunrise" src="/assets/rice-valley.svg" className="w-full h-40 md:h-full object-cover"/>
   </div>
   <div className="mt-6 grid gap-6 lg:grid-cols-[2fr_1fr]">
     <div>
       <div className="flex flex-wrap justify-between gap-3 items-end"><h3 className="font-serif text-2xl font-bold">Panahon sa uma</h3>
       <label className="text-xs font-bold">Barangay<select className={input} value={name} onChange={e=>setName(e.target.value)}>{BARANGAYS.map(b=><option key={b.name}>{b.name}</option>)}</select></label></div>
       <p className="text-sm my-3">7-day outlook · Rainfall, high temperature and maximum wind</p>
       {weather ? <><div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-7 gap-1">
       {weather.days.map(d=><div key={d.date} className={'p-2 rounded-md text-sm '+(weatherFlags(d)?'bg-amber-100':'bg-emerald-50')}>
       <b>{new Date(d.date+'T12:00').toLocaleDateString('en-PH',{month:'short',day:'numeric'})}</b>
       <p className="text-lg font-bold">{d.rain} mm</p><p>{d.heat}°C</p><p>{d.wind} km/h</p><p className="text-xs font-semibold mt-1">{weatherFlags(d)}</p></div>)}</div>
       <p className="mt-3 text-xs"><a className="underline" href="https://open-meteo.com/">Open-Meteo</a> · Retrieved {weather.at.toLocaleString('en-PH')} · Barangay estimate. Planning flags at 20 mm rain, 35°C or 35 km/h. Check PAGASA for official warnings.</p></> :
       weather===null?<p role="status">Forecast unavailable. <button className="underline" onClick={()=>setRefresh(n=>n+1)}>Retry</button></p>:<p>Loading forecast…</p>}
       <details className="mt-5 border-y border-emerald-900/20 py-3 text-sm"><summary className="font-bold cursor-pointer">Kinsa ang makadawat sa binhi ug abono?</summary>
       <p className="mt-2">Pangutana sa LFT o MAO bahin sa aktibong programa sa inyong barangay. Kung kulang ang suplay, ipasusi ang panginahanglan, petsa sa pagtanom ug naunang nadawat base sa lagda sa programa. Dili garantiya ang pagparehistro. Pangayo ug resibo ug ipasusi sa MAO kung sayop ang rekord.</p></details>
     </div>
     <div className="min-w-0 bg-[#f6f3e7] rounded-xl p-5 space-y-3"><h3 className="text-xl font-serif font-bold">Kanus-a ang ani?</h3>
       <label className="block text-sm font-semibold">Rice variety<select className={input} value={seed} onChange={e=>setSeed(e.target.value)}><option value="">Choose your variety</option>{RICE_VARIETIES.map(v=><option key={v.name}>{v.name}</option>)}</select></label>
       <label className="block text-sm font-semibold">Planting date<input className={input} type="date" value={date} onChange={e=>setDate(e.target.value)}/></label>
       {weather && seed && date && stage.estimatedHarvestDate && weather.days.some(d=>weatherFlags(d) && d.date>=date && d.date<=stage.estimatedHarvestDate) &&
         <p className="text-sm font-semibold text-amber-900">Weather flags overlap your growing window. Check field conditions with your LFT before scheduling fieldwork.</p>}
       <output className="block text-sm">{date&&seed&&stage.estimatedHarvestDate?<><strong>{stage.stage}</strong><br/>Estimated harvest · {stage.estimatedHarvestDate}<br/>{stage.maturityDays} days from planting. Confirm in the field.</>:'Select a variety and planting date for an estimate. Your entries stay on this device.'}</output>
     </div>
   </div>
 </section>
}
