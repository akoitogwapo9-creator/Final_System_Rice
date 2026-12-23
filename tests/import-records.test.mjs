import test from 'node:test';
import assert from 'node:assert/strict';
import {checkAid,checkFarms,findHeader,guessMapping,readDay} from '../src/data/importRecords.ts';
import {landConflicts,hasFarmPoint} from '../src/data/landOverlap.ts';

const now=new Date('2026-12-23T04:00:00Z');
let id=0;
const run=(headers,rows,parcels=[])=>checkFarms(rows,guessMapping(headers,'farms'),{parcels,now,newId:()=>'ID'+(++id),extra:[],headers});
const base=['RSBSA No.','Family Name','Given Name','Birthday','Barangay','Area (ha)'];
const person=(n,ref,name='CRUZ, ANA',more={})=>({tagNumber:'T'+n,farmerGroupId:ref||'T'+n,swineNameOrId:ref||'NO RSBSA',raiserName:name,farmerFamilyName:'CRUZ',farmerGivenName:'ANA',birthday:'1970-01-02',barangay:'Catmon',areaHa:1,farmLabel:'Farm 1',...more});
const ref='08-64-16-001-000123';

test('finds headers below a title and matches English, Tagalog and Bisaya names',()=>{
 const rows=[['Masterlist 2026'],[],['Apelyido','Pangalan','Baranggay','Gidak-on (ha)','Binhi'],['CRUZ','ANA','Catmon','1','Rc 222']];
 assert.equal(findHeader(rows,'farms'),2);
 const map=guessMapping(rows[2],'farms');
 assert.deepEqual([map.familyName,map.givenName,map.barangay,map.areaHa,map.variety],[0,1,2,3,4]);
});
test('reads Excel serials and common dates, rejects impossible ones',()=>{
 assert.equal(readDay(46204),'2026-07-01');
 assert.equal(readDay('7/1/2026'),'2026-07-01');
 assert.equal(readDay('25/12/2026'),'2026-12-25');
 assert.equal(readDay('2026-07-01'),'2026-07-01');
 assert.equal(readDay('2026-02-30'),null);
 assert.equal(readDay('soon'),null);
});
test('missing data is reported and never invented',()=>{
 const rows=run(base,[['','CRUZ','ANA','','Catmon','1.5'],['','','','','Catmon','1'],['','REYES','BEN','','Nowhere','1'],['','LIM','CARL','','Tubod',''],['','TAN','DAN','','Tubod','15000'],['12','UY','EVA','','Tubod','1']]);
 assert.deepEqual(rows.map(r=>r.status),['New farmer','Error','Error','Error','Error','Error']);
 const p=rows[0].parcel;
 assert.equal(p.swineNameOrId,'NO RSBSA');
 assert.deepEqual([p.contactNumber,p.breed,p.sex,p.purpose,p.plantingDate],['','','','','']);
 assert.equal(p.farmerGroupId,p.tagNumber);
 assert.ok(rows[0].notes.some(n=>/GPS/.test(n)));
 assert.match(rows[4].notes.join(),/square meters/);
});
test('links farms to a registered farmer and copies the registered identity',()=>{
 const [row]=run(base,[['08 64 16 001 000123','Cruz','Ana','','Tubod','2']],[person(1,ref)]);
 assert.equal(row.status,'New farm');
 assert.deepEqual([row.parcel.farmerGroupId,row.parcel.farmLabel,row.parcel.birthday],[ref,'Farm 2','1970-01-02']);
});
test('stops duplicates against the registry and inside the file',()=>{
 const rows=run(base,[[ref,'CRUZ','ANA','','Catmon','1'],[ref,'OTHER','NAME','','Tubod','1'],['','DY','FE','1980-05-05','Tubod','1'],['','DY','FE','1980-05-05','Tubod','1'],['','DY','FE','1980-05-05','Imelda','1'],['','CRUZ','ANA','','Catmon','3']],[person(1,ref)]);
 assert.deepEqual(rows.map(r=>r.status),['Duplicate','Error','New farmer','Duplicate','New farm','Error']);
 assert.equal(rows[4].parcel.farmerGroupId,rows[2].parcel.farmerGroupId);
 assert.equal(rows[4].parcel.farmLabel,'Farm 2');
});
test('crop columns become one season record without assumed harvest area',()=>{
 const [row]=run([...base,'Variety','Planting Date','Harvest Date','Production (bags)','Mobile'],[['','SY','GIA','','Tubod','1','NSIC Rc 222','2026-07-01','2026-10-20','100','9171234567']]);
 const [crop]=row.parcel.seasonalRecords;
 assert.match(crop.season,/Wet.*2026/);
 assert.deepEqual([crop.actualProductionVolumeMt,crop.productionStatus,crop.harvestedAreaHa],[5,'Harvest Completed',undefined]);
 assert.equal(row.parcel.contactNumber,'09171234567');
});
test('extra columns are kept only when chosen',()=>{
 const headers=[...base,'Cooperative'];
 const rows=[['','SY','GIA','','Tubod','1','ABC Coop']];
 const options={parcels:[],now,newId:()=>'X',headers};
 assert.equal(checkFarms(rows,guessMapping(headers,'farms'),{...options,extra:[]})[0].parcel.customFields.Cooperative,undefined);
 assert.equal(checkFarms(rows,guessMapping(headers,'farms'),{...options,extra:[6]})[0].parcel.customFields.Cooperative,'ABC Coop');
});

test('past assistance must match one farmer and is not repeated',()=>{
 const headers=['RSBSA','Name','Barangay','Type of aid','Item','Quantity','Date given','Receipt No'];
 const map=guessMapping(headers,'aid');
 const parcels=[person(1,ref),person(2,'','REYES, BEN'),person(3,'','REYES, BEN',{barangay:'Tubod'})];
 const rows=checkAid([[ref,'','','Binhi','Rc 222','1 bag','2025-06-01','R1'],['','Reyes, Ben','Tubod','Abono','Urea','2 bags','6/2/2025',''],['','Reyes, Ben','','Abono','Urea','2','2025-06-02',''],[ref,'','','Seed','Rc 222','1 bag','2025-06-01','R9'],[ref,'','','Seed','Rc 222','1 bag','2027-01-01',''],['','Nobody, X','','Seed','A','1','2025-01-01','']],map,{parcels,history:[],now,newId:()=>'H'});
 assert.deepEqual(rows.map(r=>r.status),['Ready','Ready','Error','Duplicate','Error','Error']);
 assert.deepEqual([rows[0].entry.inputType,rows[1].entry.inputType,rows[1].entry.parcelTag],['Seedlings / Seeds','Fertilizer','T3']);
});

test('records without GPS are not treated as sharing land',()=>{
 const a={tagNumber:'A',farmerGroupId:'A',lat:10.5335,lng:125.162}, b={...a,tagNumber:'B',farmerGroupId:'B'};
 assert.equal(hasFarmPoint(a),false);
 assert.deepEqual(landConflicts(a,[a,b]),[]);
});
