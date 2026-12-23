import test from 'node:test';
import assert from 'node:assert/strict';
import {claimForFarmer,mergeFarmerClaim} from '../src/data/claims.ts';
import {landConflicts} from '../src/data/landOverlap.ts';
import {farmAdvice,harvestBoard,inputTotals,latestUpdates,seasonComparison,seedRecommendations} from '../src/data/farmPlan.ts';

const now=new Date('2026-12-23T04:00:00Z');
const claim=(parcelTag,claimed=true,programId='P')=>({id:programId+'::'+parcelTag,programId,parcelTag,claimed});
const harvest=(seedVariety,mt,extra={})=>({seedVariety,seedType:'INBRED',productionStatus:'Harvest Completed',harvestedAreaHa:1,actualProductionVolumeMt:mt,...extra});
const row=(farmer,seedVariety,mt,barangay='Catmon',extra={})=>({farmer,barangay,ecosystem:'Irrigated Lowland (NIA)',record:harvest(seedVariety,mt,extra)});

test('one claim per farmer and program, even when linked parcels change',()=>{
 const tags=new Set(['A1','A2']);
 const other=claim('B1'), otherProgram=claim('A1',true,'Q');
 const claims=[claim('A1'),other,otherProgram];
 assert.equal(claimForFarmer(claims,'P',tags).parcelTag,'A1');
 const edited=mergeFarmerClaim(claims,claim('A2'),tags);
 assert.deepEqual(edited.claims.map(c=>c.id),['P::A2','P::B1','Q::A1']);
 assert.deepEqual(edited.removed,['P::A1']);
});
test('undo clears every duplicate claim of the farmer',()=>{
 const tags=new Set(['A1','A2']);
 const {claims}=mergeFarmerClaim([claim('A1'),claim('A2')],claim('A2',false),tags);
 assert.equal(claims.filter(c=>c.claimed).length,0);
 assert.equal(claims.length,1);
});

test('finds another farmer on the same land but not neighbours or own lots',()=>{
 const square=(lat,lng)=>[[lat,lng],[lat,lng+0.002],[lat+0.002,lng+0.002],[lat+0.002,lng]];
 const at=(tagNumber,farmerGroupId,lat,lng,box)=>({tagNumber,farmerGroupId,lat:lat+0.001,lng:lng+0.001,boundaryCoords:box&&square(lat,lng)});
 const owner=at('O','owner',10,125,true);
 const tenant=at('T','tenant',10.0003,125.0003,true);
 const neighbour=at('N','next',10,125.002,true);
 const own=at('O2','owner',10,125,true);
 const archived={...tenant,tagNumber:'X',isArchived:true};
 const noGps={tagNumber:'Z',farmerGroupId:'z',lat:0,lng:0};
 assert.deepEqual(landConflicts(owner,[owner,tenant,neighbour,own,archived,noGps]).map(p=>p.tagNumber),['T']);
 assert.deepEqual(landConflicts(noGps,[noGps,{...noGps,tagNumber:'Y',farmerGroupId:'y'}]),[]);
});

test('recommends seed from local results and widens the area only when needed',()=>{
 const local=[row('a','Rc 222',6),row('b','Rc 222',6.4),row('c','Rc 160',4),row('d','Rc 160',4.2)];
 const near=seedRecommendations(local,{barangay:'Catmon',ecosystem:'Irrigated'});
 assert.equal(near.items[0].name,'Rc 222');
 assert.match(near.scope,/Catmon/);
 assert.ok(near.items[0].reasons.length>=2);
 const far=seedRecommendations(local,{barangay:'Tubod',ecosystem:'Irrigated'});
 assert.match(far.scope,/Silago/);
});
test('never recommends seed from one grower, no harvest or impossible yield',()=>{
 const rows=[row('a','Rc 222',6),row('a','Rc 222',7),row('c','Rc 160',4),row('d','Rc 160',4.2),
  row('e','X',50),row('f','X',60),row('g','Y',5,'Catmon',{productionStatus:'Standing Crop'})];
 assert.deepEqual(seedRecommendations(rows,{barangay:'Catmon'}).items,[]);
 assert.deepEqual(seedRecommendations([],{}).items,[]);
});
test('crop losses lower a variety and are explained',()=>{
 const rows=[row('a','Good',5),row('b','Good',5),row('c','Risky',5.5),row('d','Risky',5.5),
  row('e','Risky',0,'Catmon',{productionStatus:'Crop Failure / Damaged'}),row('f','Risky',0,'Catmon',{productionStatus:'Crop Failure / Damaged'})];
 const {items}=seedRecommendations(rows,{});
 assert.equal(items[0].name,'Good');
 assert.match(items[1].reasons.join(' '),/2 of 4/);
});

test('compares the last two harvests and lists recorded differences',()=>{
 const records=[
  harvest('Rc 160',4,{actualHarvestDate:'2026-04-01',fieldNotes:{'Fertilizer (kg)':'100'}}),
  harvest('Rc 222',5,{actualHarvestDate:'2026-10-01',fieldNotes:{'Fertilizer (kg)':'150'}}),
  {productionStatus:'Standing Crop',plantingDate:'2026-12-01',harvestedAreaHa:1,actualProductionVolumeMt:0}];
 const result=seasonComparison(records);
 assert.equal(result.change,25);
 assert.match(result.factors.join('|'),/Rc 160 to Rc 222/);
 assert.match(result.factors.join('|'),/100.*150/);
 assert.equal(seasonComparison(records.slice(1)),null);
});

test('warns about late harvest, rain at harvest and young-plant snail risk',()=>{
 const late=farmAdvice({plantingDate:'2026-07-01',breed:'NSIC Rc 222'},now);
 assert.ok(late.some(a=>a.level==='warning' && /past the estimated harvest/.test(a.text)));
 const due=farmAdvice({plantingDate:'2026-09-03',breed:'NSIC Rc 222'},now,[{date:'2026-12-25',rain:30,heat:28,wind:10}]);
 assert.ok(due.some(a=>a.level==='warning' && /rain/i.test(a.text)));
 assert.ok(farmAdvice({plantingDate:'2026-12-15',breed:'NSIC Rc 222'},now).some(a=>/kuhol/.test(a.text)));
 assert.match(farmAdvice({},now)[0].text,/planting date/i);
 const done={plantingDate:'2026-07-01',breed:'NSIC Rc 222',seasonalRecords:[harvest('Rc 222',5,{plantingDate:'2026-07-01'})]};
 assert.ok(!farmAdvice(done,now).some(a=>/past the estimated/.test(a.text)));
});

test('harvest board splits overdue, due and ripening fields',()=>{
 const p=(tagNumber,plantingDate,more={})=>({tagNumber,plantingDate,breed:'NSIC Rc 222',...more});
 const board=harvestBoard([p('late','2026-07-01'),p('due','2026-09-05'),p('ripe','2026-09-28'),p('new','2026-12-10'),p('old','2026-07-01',{isArchived:true})],now);
 assert.deepEqual(board.map(r=>[r.parcel.tagNumber,r.status]),[['late','Overdue'],['due','Due'],['ripe','Ripening']]);
});
test('latest updates are newest first and input totals ignore blanks',()=>{
 const parcels=[
  {tagNumber:'A',seasonalRecords:[{recordedAt:'2026-12-01T00:00:00Z',fieldNotes:{'Seedlings (count)':'1000','Seed used (kg)':'20'}},{recordedAt:'bad'}]},
  {tagNumber:'B',seasonalRecords:[{recordedAt:'2026-12-20T00:00:00Z',fieldNotes:{'Seedlings (count)':'','Fertilizer (kg)':'50','Seed used (kg)':'-4'}}]},{tagNumber:'C'}];
 assert.deepEqual(latestUpdates(parcels).map(u=>u.parcel.tagNumber),['B','A']);
 assert.deepEqual(inputTotals(parcels.flatMap(p=>p.seasonalRecords||[])),{seedlings:1000,seedKg:20,fertilizerKg:50,logged:2});
});
