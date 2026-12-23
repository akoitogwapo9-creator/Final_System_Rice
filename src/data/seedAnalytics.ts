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

// Ridge regression on variety indicators, with one observation per grower and variety.
// Hold out every grower in turn and compare against the training-set mean.
export function forecastVarieties(rows:Entry[]) {
  const buckets=new Map<string,Map<string,{volume:number;area:number}>>();
  for(const {record:r,farmer} of rows){
    const name=(r.seedVariety||r.varietyPlanted||'').trim().replace(/\s+/g,' ').toUpperCase();
    if(!farmer||!name||/^(UNKNOWN|N\/A|NOT |[-—])/.test(name)||!isEligibleHarvest(r)) continue;
    const users=buckets.get(name)??new Map();
    const x=users.get(farmer)??{volume:0,area:0};
    x.volume+=r.actualProductionVolumeMt;
    x.area+=Number(r.harvestedAreaHa);
    users.set(farmer,x);
    buckets.set(name,users);
  }
  const samples=Array.from(buckets).filter(([,users])=>users.size>=3).flatMap(([name,users])=>
    Array.from(users,([farmer,x])=>({name,farmer,y:x.volume/x.area})));
  if(new Set(samples.map(s=>s.name)).size<2)return [];
  const mean=(train:typeof samples)=>train.reduce((a,b)=>a+b.y,0)/train.length;
  const predict=(train:typeof samples,name:string)=>{
    const group=train.filter(x=>x.name===name);
    return (group.length*mean(group)+2*mean(train))/(group.length+2);
  };
  return Array.from(new Set(samples.map(s=>s.name))).flatMap(name=>{
    const group=samples.filter(s=>s.name===name);
    let error=0,baseline=0;
    for(const s of group){
      const train=samples.filter(x=>x.farmer!==s.farmer);
      error+=Math.abs(s.y-predict(train,name));
      baseline+=Math.abs(s.y-mean(train));
    }
    return error<baseline?[{name,yield:predict(samples,name),mae:error/group.length,n:group.length}]:[];
  }).sort((a,b)=>b.yield-a.yield);
}
