import test from 'node:test';
import assert from 'node:assert/strict';
import {activityFeed,cropHealth,csvText,harvestRegistry} from '../src/data/officeViews.ts';

const now=new Date('2026-12-23T04:00:00Z');
const parcel=(n,more={})=>({tagNumber:'T'+n,farmerGroupId:'F'+n,raiserName:'Farmer '+n,barangay:'Catmon',breed:'NSIC Rc 222',areaHa:1,...more});
const crop=(status,more={})=>({id:'r',productionStatus:status,plantingDate:'2026-06-01',actualHarvestDate:'2026-09-20',recordedAt:'2026-09-21T00:00:00Z',lftOfficerName:'LFT',...more});

test('harvest registry reads the saved schedule of the current crop only',()=>{
 const planted='2026-09-05';
 const rows=harvestRegistry([
  parcel(1,{plantingDate:planted,seasonalRecords:[crop('Standing Crop',{plantingDate:planted,actualHarvestDate:undefined,fieldNotes:{'Harvest schedule':'2026-12-28','Harvest buyer':'Coop'}})]}),
  parcel(2,{plantingDate:planted,seasonalRecords:[crop('Harvest Completed',{fieldNotes:{'Harvest schedule':'2026-09-19'}})]}),
  parcel(3,{plantingDate:'2026-12-20'})],now);
 assert.deepEqual(rows.map(r=>[r.parcel.tagNumber,r.schedule,r.buyer]),[['T1','2026-12-28','Coop'],['T2','','']]);
 assert.deepEqual(rows.map(r=>r.upcoming),[true,false]);
 const past=harvestRegistry([rows[0].parcel],new Date('2026-12-30T04:00:00Z'))[0];
 assert.deepEqual([past.upcoming,past.status],[false,'Overdue']);
});

test('crop health levels follow recorded damage, snails and late harvests',()=>{
 const health=Object.fromEntries(cropHealth([
  parcel(1,{barangay:'Red',seasonalRecords:[crop('Crop Failure / Damaged',{fieldNotes:{'Damage or yield explanation':'Flood'}})]}),
  parcel(2,{barangay:'Yellow',seasonalRecords:[crop('Harvest Completed',{fieldNotes:{'Golden kuhol damage (%)':'12'}})]}),
  parcel(3,{barangay:'Green',seasonalRecords:[crop('Harvest Completed')]}),
  parcel(4,{barangay:'Old',seasonalRecords:[crop('Crop Failure / Damaged',{plantingDate:'2025-01-01',actualHarvestDate:'2025-04-01',recordedAt:'2025-04-02T00:00:00Z'})]}),
  parcel(5,{barangay:'Late',plantingDate:'2026-07-01'}),
  parcel(6,{barangay:'Red',isArchived:true})
 ],['Red','Yellow','Green','Old','Late','Empty'],now).map(b=>[b.barangay,b]));
 assert.deepEqual(Object.values(health).map(b=>b.level),['Red','Yellow','Green','No recent record','Yellow','No recent record']);
 assert.equal(health.Red.farms,1);
 assert.deepEqual(health.Red.notes,['Flood']);
});

test('activity combines registrations, crops, verification and releases, newest first',()=>{
 const feed=activityFeed([parcel(1,{registrationDate:'2026-01-05',parcelVerifiedAt:'2026-02-01T00:00:00Z',parcelVerifiedBy:'MAO',seasonalRecords:[crop('Harvest Completed'),crop('Harvest Completed',{recordedAt:'bad'})]})],
  [{id:'d',entry_type:'Release',recorded_at:'2026-12-01T00:00:00Z',recorded_by:'Ana',farmer_name:'Farmer 1',barangay:'Catmon',item:'UREA',quantity:2,unit:'bag',parcel_id:'T1'}]);
 assert.deepEqual(feed.map(e=>e.module),['Distribution','Crop records','Verification','Registration']);
 assert.equal(feed[0].staff,'Ana');
});

test('exports quote text and neutralize spreadsheet formulas',()=>{
 assert.equal(csvText([['A','B'],['=1+1','x"y'],[-5,null]]),'"A","B"\r\n"\'=1+1","x""y"\r\n"-5",""');
});
