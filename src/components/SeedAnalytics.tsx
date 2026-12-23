import React, {useState} from 'react';
import type { FarmParcel, SeasonalProductionRecord } from '../types';
import { seedRecommendations } from '../data/farmPlan';
import { forecastVarieties, rankSeeds } from '../data/seedAnalytics';
import { SeedPicks } from './FarmPlan';

type Row = {parcel:FarmParcel; farmer:string; record:SeasonalProductionRecord};
const metrics = {farmers:'Farmers',lots:'Farm lots',yieldRate:'Yield (MT/ha)',volume:'Harvest (MT)'};
type Metric = keyof typeof metrics;

export function SeedAnalytics({rows,season,history=rows}:{rows:Row[];season:string;history?:Row[]}) {
  const [byType,setType]=useState(false);
  const [place,setPlace]=useState('');
  const [ecosystem,setEcosystem]=useState('');
  const ecosystemOf=(r:Row)=>r.record.ecosystem || r.parcel.ecosystem || r.parcel.purpose || 'Unknown';
  const ecosystems=Array.from(new Set(rows.map(ecosystemOf)));
  const [metric,setMetric]=useState<Metric>('farmers');
  const places=Array.from(new Set(rows.map(r=>r.parcel.barangay).filter(Boolean))).sort();
  const selected=places.includes(place)?place:'';
  const scope=rows.filter(r=>(!selected || r.parcel.barangay===selected) && (!ecosystems.includes(ecosystem)||ecosystemOf(r)===ecosystem));
  const {groups,missing}=rankSeeds(scope,byType);
  groups.sort((a,b)=>(b[metric]??-1)-(a[metric]??-1)||a.name.localeCompare(b.name));
  const estimates=React.useMemo(()=>selected && ecosystems.includes(ecosystem) && ecosystem!=='Unknown' ?
    forecastVarieties(scope):[],[rows,selected,ecosystem]);
  const picks=React.useMemo(()=>seedRecommendations(history.map(r=>({farmer:r.farmer,barangay:r.parcel.barangay,ecosystem:ecosystemOf(r),record:r.record})),
    {barangay:selected,ecosystem:ecosystems.includes(ecosystem)&&ecosystem!=='Unknown'?ecosystem:''}),[history,selected,ecosystem]);
  const max=Math.max(0,...groups.map(g=>g[metric]??0));
  const control="rounded-md border border-gov-line bg-white px-2 py-2 text-xs";
  return <section className="mt-5 border-t border-gov-line pt-5 text-gov-ink">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div><h3 className="font-bold">Seed analytics</h3>
        <p className="text-xs text-gov-muted">{season} · {scope.length} seasonal records · {missing} without {byType?'seed type':'variety'}</p></div>
      <div className="flex flex-wrap gap-2">
        <select className={control} aria-label="Seed analytics barangay" value={selected} onChange={e=>setPlace(e.target.value)}>
          <option value="">All available barangays</option>{places.map(p=><option key={p}>{p}</option>)}
        </select>
        <select className={control} aria-label="Ecosystem" value={ecosystems.includes(ecosystem)?ecosystem:''} onChange={e=>setEcosystem(e.target.value)}>
          <option value="">All ecosystems</option>{ecosystems.map(e=><option key={e}>{e}</option>)}
        </select>
        <select className={control} aria-label="Group seeds by" value={byType?'type':'variety'} onChange={e=>setType(e.target.value==='type')}>
          <option value="variety">By variety</option><option value="type">By seed type</option>
        </select>
        <select className={control} aria-label="Rank seeds by" value={metric} onChange={e=>setMetric(e.target.value as Metric)}>
          {Object.entries(metrics).map(([key,label])=><option key={key} value={key}>Rank by {label}</option>)}
        </select>
      </div>
    </div>
    <div className="mt-4 rounded-lg border border-emerald-100 bg-emerald-50 p-4">
      <h4 className="mb-1 font-bold">Suggested seed and why</h4>
      <SeedPicks {...picks}/>
    </div>
    {!groups.length ? <p className="mt-4 rounded-lg bg-gov-canvas p-4 text-sm">No recorded {byType?'seed types':'varieties'} for this selection. Try another season or grouping.</p> : <>
      <div className="my-4 grid gap-3 md:grid-cols-2">
        {(['farmers','yieldRate'] as const).map(k=>{
          const top=Math.max(...groups.map(g=>g[k]??-1));
          const leaders=groups.filter(g=>g[k]===top);
          return <div key={k} className="rounded-lg border border-emerald-100 bg-emerald-50 p-4">
            <p className="text-xs font-semibold text-emerald-800">{k==='farmers'?'Most used by farmers':'Highest recorded yield'}</p>
            <div className="mt-1 flex flex-wrap justify-between gap-2 font-bold">
              <span>{leaders.map(g=>g.name).join(' · ') || 'No eligible harvests'}</span>
              {top>=0 && <span>{k==='farmers'?top+(top===1?' farmer':' farmers'):top.toFixed(3)+' MT/ha'}</span>}
            </div>
          </div>
        })}
      </div>
      <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-right text-sm tabular-nums">
        <thead className="bg-gov-canvas text-xs"><tr>
          <th className="p-3 text-left">{byType?'Seed type':'Variety'} · {metrics[metric]}</th>
          {['Farmers','Lots','Harvests','Area (ha)','Volume (MT)','MT/ha','Damaged lots'].map(t=><th key={t} className="p-2">{t}</th>)}
        </tr></thead>
        <tbody>{groups.map(g=><tr key={g.name} className="border-b border-gov-line">
          <td className="p-3 text-left font-semibold">{g.name} {!byType && <small className="font-normal text-gov-muted">{g.type}</small>}
            <div className="mt-2 h-1.5 rounded bg-slate-100"><div className="h-full rounded bg-emerald-600" style={{width:(max?100*(g[metric]??0)/max:0)+'%'}} /></div>
          </td>
          {[g.farmers,g.lots,g.harvests,g.harvests?g.area.toFixed(2):'—',g.harvests?g.volume.toFixed(2):'—',g.yieldRate?.toFixed(3)??'—',g.damaged].map((v,i)=><td key={i} className="p-2">{v}</td>)}
        </tr>)}</tbody>
      </table></div>
      <details className="mt-4 text-sm rounded-lg border p-3">
        <summary className="cursor-pointer font-semibold">Experimental seed outlook · estimated yield</summary>
        <p className="my-2">Choose a barangay and ecosystem. At least two varieties need three growers each for the selected season. Estimates use completed harvests only and exclude losses. Each variety must beat the overall mean in held-out grower tests.</p>
        {estimates.length<2 ? <p>Insufficient comparable evidence for a recommendation.</p> :
          estimates.map((e,i)=><p key={e.name}>{i===0?'Consider for field review · ':''}{e.name} · {e.yield.toFixed(2)} MT/ha · {e.n} growers · mean absolute error {e.mae.toFixed(2)} MT/ha</p>)}
        <p>These are historical model estimates. Check damaged lots and ask the LFT about field conditions before choosing.</p>
      </details>
      <p className="mt-3 text-xs leading-relaxed text-gov-muted">Each farmer counts once per group. Yield = total metric tons ÷ total harvested hectares for completed harvests with recorded area. Damaged lots are shown separately. Compare harvest counts and growing conditions before choosing seed.</p>
    </>}
  </section>;
}
