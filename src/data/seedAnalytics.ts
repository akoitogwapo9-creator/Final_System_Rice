import type { SeasonalProductionRecord } from '../types';

type Entry = { farmer:string; record: SeasonalProductionRecord };

export function isEligibleHarvest(r: SeasonalProductionRecord) {
  const area = Number(r.harvestedAreaHa);
  const volume = r.actualProductionVolumeMt;
  return r.productionStatus === 'Harvest Completed' && Number.isFinite(area) && area > 0 &&
    Number.isFinite(volume) && volume >= 0;
}

export function rankSeeds(rows: Entry[], byType = false) {
  const groups = new Map<string, {
    name:string; type:string; users:Set<string>; lots:number; area:number;
    volume:number; harvests:number; damaged:number;
  }>();
  let missing = 0;
  for (const {farmer,record:r} of rows) {
    const type = r.seedType === 'HYBRID' ? 'Hybrid' : r.seedType === 'INBRED' ? 'Inbred' : 'Unspecified';
    const name = byType ? type : (r.seedVariety || r.varietyPlanted || '').trim().replace(/\s+/g,' ');
    if ((byType && type==='Unspecified') || /^(?:unknown|n\/a|not recorded|not yet assigned|[-—])?$/i.test(name)) {
      missing++;
      continue;
    }
    const key = name.toLowerCase();
    const g = groups.get(key) ?? {name,type,users:new Set<string>(),lots:0,area:0,volume:0,harvests:0,damaged:0};
    if (g.type !== type && type !== 'Unspecified') g.type = g.type==='Unspecified' ? type : 'Mixed labels';
    g.users.add(farmer);
    g.lots++;
    if (r.productionStatus==='Crop Failure / Damaged') g.damaged++;
    const area = Number(r.harvestedAreaHa);
    const volume = r.actualProductionVolumeMt;
    if (isEligibleHarvest(r)) {
      g.area+=area;
      g.volume+=volume;
      g.harvests++;
    }
    groups.set(key,g);
  }
  return {missing, groups:Array.from(groups.values(),({users,...g})=>({
    ...g,farmers:users.size, yieldRate:g.area ? g.volume/g.area : null
  }))};
}
