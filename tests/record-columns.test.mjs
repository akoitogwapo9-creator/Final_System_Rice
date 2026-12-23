import test from 'node:test';
import assert from 'node:assert/strict';
import {cropDays,mapStatus,matchesColumns,recordColumns,sortByColumn} from '../src/data/recordColumns.ts';
import {harvestBoard} from '../src/data/farmPlan.ts';
import {recordPdf,wrap} from '../src/utils/recordPdf.ts';

const now=new Date('2026-12-23T04:00:00Z');
const farm=(n,more={})=>({tagNumber:'T'+n,raiserName:'Farmer '+n,barangay:'Catmon',areaHa:n,lat:10+n/10,lng:125,...more});
const facts=(more={})=>({variety:'NSIC Rc 222',seedType:'INBRED',tenure:'',ecosystem:'',season:'',status:'',...more});
const build=(parcels,crop=()=>facts())=>recordColumns({parcels,crop,date:v=>v||'',now});
const value=(columns,id,parcel)=>columns.find(c=>c.id===id).value(parcel);

test('missing details stay blank instead of being invented',()=>{
 const parcel=farm(0,{purok:'',registrationDate:'',lat:10.5312,lng:125.1643}), columns=build([parcel]);
 for(const id of ['planted','age','area','production','purok','registered','birthday','gps','scale']) assert.equal(value(columns,id,parcel),'',id);
 assert.equal(mapStatus(parcel),'Not mapped');
 assert.equal(value(columns,'status',parcel),'No crop recorded');
 assert.equal(value(columns,'verification',parcel),'Pending Verification');
});
test('crop age counts from planting and stops after harvest',()=>{
 const parcel=farm(1,{plantingDate:'2026-11-23'});
 assert.equal(cropDays(parcel,facts(),now),30);
 assert.equal(value(build([parcel]),'age',parcel),'30 days');
 assert.equal(cropDays(parcel,facts({status:'Harvest Completed'}),now),null);
 assert.equal(cropDays(farm(1,{plantingDate:'2027-01-05'}),facts(),now),null);
});
test('office custom fields become columns that can be filtered',()=>{
 const parcels=[farm(1,{customFields:{Coop:'ABC'}}),farm(2)], columns=build(parcels);
 assert.equal(columns.at(-1).label,'Coop');
 assert.deepEqual(parcels.filter(p=>matchesColumns(p,columns,{'custom:Coop':' abc ',area:'1.00'})).map(p=>p.tagNumber),['T1']);
 assert.equal(parcels.filter(p=>matchesColumns(p,columns,{area:'  '})).length,2);
});
test('sorting uses numbers for area and keeps blanks last',()=>{
 const parcels=[farm(10),farm(2),farm(1,{purok:'Purok 10'}),farm(3,{purok:'Purok 2'})], columns=build(parcels), by=(id,down)=>sortByColumn(parcels,columns.find(c=>c.id===id),down).map(p=>p.tagNumber);
 assert.deepEqual(by('area',false),['T1','T2','T3','T10']);
 assert.deepEqual(by('purok',false).slice(0,2),['T3','T1']);
 assert.deepEqual(by('purok',true).slice(0,2),['T1','T3']);
});
test('a field marked ready is due before the estimate',()=>{
 const crop=notes=>farm(1,{plantingDate:'2026-10-20',breed:'NSIC Rc 222',seasonalRecords:[{plantingDate:'2026-10-20',productionStatus:'Standing Crop',seedVariety:'NSIC Rc 222',fieldNotes:notes}]});
 assert.equal(harvestBoard([crop({})],now).length,0);
 assert.equal(harvestBoard([crop({'Ready for harvest':'2026-12-23'})],now)[0].status,'Due');
 assert.equal(harvestBoard([crop({'Ready for harvest':''})],now).length,0);
});
test('the PDF is well formed and keeps every row',()=>{
 const rows=Array.from({length:70},(_,i)=>['Field '+i,i?'Value (x) \\ '+i:'PEÑA – “Purok”']);
 const file=Buffer.from(recordPdf({heading:['Silago'],title:'Record',rows,signatories:['Farmer','LFT'],footer:'T1.'})).toString('latin1');
 const start=Number(file.match(/startxref\n(\d+)/)[1]);
 assert.equal(file.slice(start,start+4),'xref');
 [...file.slice(start).matchAll(/^(\d{10}) 00000 n/gm)].forEach((m,i)=>assert.ok(file.slice(Number(m[1])).startsWith(`${i+1} 0 obj`)));
 for(const m of file.matchAll(/\/Length (\d+) >>\nstream\n/g)) assert.equal(file.slice(m.index+m[0].length+Number(m[1])).slice(0,10),'\nendstream');
 assert.ok(file.includes('PEÑA - "Purok"')&&file.includes('Value \\(x\\) \\\\ 69'));
 assert.ok(Number(file.match(/\/Count (\d+)/)[1])>1);
 assert.deepEqual(wrap('aaaa bbbb '+'c'.repeat(12),9),['aaaa bbbb','ccccccccc','ccc']);
});
