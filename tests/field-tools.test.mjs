import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readOutlook,weatherFlags} from '../src/data/outlook.ts';
import {forecastVarieties} from '../src/data/seedAnalytics.ts';
test('reject stale or incomplete weather, flag heat and rain',()=>{
 const d={time:Array.from({length:7},(_,i)=>'2026-12-'+(20+i)),precipitation_sum:Array(7).fill(21),temperature_2m_max:Array(7).fill(36),wind_speed_10m_max:Array(7).fill(7)};
 assert.throws(()=>readOutlook(d,'2026-12-21'));
 assert.match(weatherFlags(readOutlook(d,'2026-12-20')[0]),/Rain.*Heat/);
 d.precipitation_sum[0]=null;
 assert.throws(()=>readOutlook(d,'2026-12-20'));
});
test('yield model needs independent farmers and holds out each farmer for validation',()=>{
 const rows=Array.from({length:6},(_,i)=>({farmer:String(i),record:{seedVariety:i<3?'A':'B',productionStatus:'Harvest Completed',harvestedAreaHa:1,actualProductionVolumeMt:i<3?6:3}}));
 assert.deepEqual(forecastVarieties(rows.slice(0,2)),[]);
 assert.deepEqual(forecastVarieties(rows.map(r=>({...r,farmer:'same'}))),[]);
 assert.equal(forecastVarieties(rows)[0].name,'A');
 assert.deepEqual(forecastVarieties(rows.map(r=>({...r,record:{...r.record,productionStatus:'Standing Crop'}}))),[]);
});