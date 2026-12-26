export interface Day {date:string; rain:number; heat:number; wind:number; from?:string; thunder?:boolean}
const WINDS=['North','Northeast','East','Southeast','South','Southwest','West','Northwest'];
/** Where the wind comes from, in plain words. Empty when the service did not say. */
export const windFrom=(degrees:unknown)=>Number.isFinite(degrees)?WINDS[Math.round(((Number(degrees)%360)+360)%360/45)%8]:undefined;

export function readOutlook(d:any,today:string):Day[] {
  if (d?.time?.[0]!==today || d.time.length!==7) throw Error('Forecast unavailable');
  return d.time.map((date:string,i:number)=>{
    const rain=d.precipitation_sum[i], heat=d.temperature_2m_max[i], wind=d.wind_speed_10m_max[i];
    if (![rain,heat,wind].every(Number.isFinite) || rain<0 || wind<0) throw Error('Incomplete forecast');
    const code=d.weather_code?.[i]; // WMO 95, 96 and 99 mean a thunderstorm
    return {date,rain,heat,wind,from:windFrom(d.wind_direction_10m_dominant?.[i]),thunder:Number.isFinite(code)?code>=95:undefined};
  });
}

export async function outlook(lat:number,lng:number) {
  const url='https://api.open-meteo.com/v1/forecast?latitude='+lat+'&longitude='+lng+
    '&daily=precipitation_sum,temperature_2m_max,wind_speed_10m_max,wind_direction_10m_dominant,weather_code&timezone=Asia%2FManila&forecast_days=7';
  const res=await fetch(url,{signal:AbortSignal.timeout(10000)});
  if(!res.ok) throw Error('Weather service unavailable');
  return readOutlook((await res.json()).daily,new Date(Date.now()+28800000).toISOString().slice(0,10));
}

export function weatherFlags(d:Day) {
  return [d.rain>=20 && 'Rain · check drainage', d.heat>=35 && 'Heat · check water supply',
    d.wind>=35 && 'Wind · inspect standing crop', d.thunder && 'Thunderstorm · stay off open fields'].filter(Boolean).join(' / ');
}
