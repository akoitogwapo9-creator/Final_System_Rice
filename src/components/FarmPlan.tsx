import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../context/AppContext';
import { BARANGAYS, matchBarangay } from '../data/barangays';
import { farmAdvice, seasonComparison, seedRecommendations } from '../data/farmPlan';
import type { HarvestRow, SeedPick } from '../data/farmPlan';
import { farmerKey } from '../data/officeRegistry';
import { outlook, type Day } from '../data/outlook';
import type { FarmParcel } from '../types';

export function harvestRows(parcels: FarmParcel[]): HarvestRow[] {
  return parcels.filter((parcel) => !parcel.isArchived).flatMap((parcel) => (parcel.seasonalRecords || []).map((record) => ({
    farmer: farmerKey(parcel), barangay: parcel.barangay, record,
    ecosystem: record.ecosystem || parcel.ecosystem || parcel.purpose || ''
  })));
}

export function SeedPicks({ scope, items, limit = 3 }: { scope: string; items: SeedPick[]; limit?: number }) {
  if (!items.length) return <p className="text-sm text-gov-muted">Not enough harvest records yet. At least two varieties need completed harvests from two growers each.</p>;
  return <div className="space-y-2 text-sm">
    <p className="text-xs text-gov-muted">Based on {scope} across all recorded seasons.</p>
    <ol className="space-y-2">{items.slice(0, limit).map((item, index) => <li key={item.name} className="rounded-lg border border-gov-line bg-white p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <strong>{index + 1}. {item.name}</strong>
        <span className="tabular-nums">about {item.expected.toFixed(2)} MT/ha · {item.evidence}</span>
      </div>
      <p className="mt-1 text-xs text-slate-700">{item.reasons.join('. ')}.</p>
    </li>)}</ol>
    <p className="text-xs text-gov-muted">Estimates from past harvests, not a guarantee. Confirm soil, water and seed supply with the LFT.</p>
  </div>;
}

export function FarmPlan({ parcel }: { parcel: FarmParcel }) {
  const { parcels } = useApp();
  const [weather, setWeather] = useState<Day[]>([]);
  useEffect(() => {
    // Uses the barangay center so the farm's own coordinates are not sent to the weather service.
    const place = BARANGAYS.find((barangay) => matchBarangay(parcel.barangay, barangay.name));
    let active = true;
    setWeather([]);
    if (place) outlook(place.lat, place.lng).then((days) => { if (active) setWeather(days); }).catch(() => {});
    return () => { active = false; };
  }, [parcel.barangay]);

  const advice = farmAdvice(parcel, new Date(), weather);
  const comparison = seasonComparison(parcel.seasonalRecords);
  const seed = useMemo(() => seedRecommendations(harvestRows(parcels), {
    barangay: parcel.barangay, ecosystem: parcel.ecosystem || parcel.purpose
  }), [parcels, parcel.barangay, parcel.ecosystem, parcel.purpose]);

  return <section className="space-y-4 border-t border-emerald-200 px-4 py-4 sm:px-5" aria-label="Farm plan">
    <div><h4 className="text-sm font-semibold text-emerald-950">Farm plan</h4>
      <p className="text-xs text-gov-muted">Computed from this farm&apos;s records, Silago harvests and the 7-day forecast.</p></div>
    <ul className="space-y-1.5 text-sm">{advice.map((item) => <li key={item.text}
      className={`rounded-md px-3 py-2 ${item.level === 'warning' ? 'bg-amber-50 text-amber-950' : 'bg-emerald-50 text-emerald-950'}`}>
      {item.level === 'warning' && <strong>Warning: </strong>}{item.text}</li>)}</ul>
    {comparison && <div className="text-sm">
      <h5 className="font-semibold">Before and after</h5>
      <p className="tabular-nums">{comparison.before.toFixed(2)} MT/ha, then {comparison.after.toFixed(2)} MT/ha
        {comparison.change !== null && ` (${comparison.change > 0 ? '+' : ''}${comparison.change}%)`}</p>
      {comparison.factors.length ? <ul className="mt-1 list-disc pl-5 text-xs">{comparison.factors.map((factor) => <li key={factor}>{factor}</li>)}</ul>
        : <p className="text-xs text-gov-muted">No recorded difference explains the change. Add field notes when logging the harvest.</p>}
      {comparison.factors.length > 0 && <p className="mt-1 text-xs text-gov-muted">Recorded differences between the two crops. They may not be the cause.</p>}
    </div>}
    <div><h5 className="mb-1 text-sm font-semibold">Suggested seed for the next planting</h5><SeedPicks {...seed} /></div>
  </section>;
}
