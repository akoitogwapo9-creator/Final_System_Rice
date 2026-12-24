import test from 'node:test';
import assert from 'node:assert/strict';
import {otherRegistrations,personKeys,samePerson} from '../src/data/samePerson.ts';
import {openRequests} from '../src/data/aidRequests.ts';
import {rankBeneficiaries} from '../src/data/aidPriority.ts';

const now=new Date('2026-12-23T04:00:00Z');
const farm=(n,raiserName,more={})=>({tagNumber:'T'+n,farmerGroupId:'F'+n,raiserName,barangay:'Catmon',swineNameOrId:'NO RSBSA',areaHa:1,lat:10+n/10,lng:125,...more});
const same=(a,b,first={},second={})=>samePerson(farm(1,a,first),farm(2,b,second));

test('spelling order, accents, initials and middle names do not hide a second record',()=>{
 assert.ok(same('CRUZ, JUAN','Juan Cruz'));
 assert.ok(same('PEÑA, LITO S.','PENA, LITO'));
 const birthday='1970-01-02';
 assert.ok(same('CRUZ, JUAN SANTOS','Cruz, Juan S.',{birthday},{birthday}));
});
test('different people stay apart',()=>{
 assert.ok(!same('CRUZ, JUAN','CRUZ, JUAN',{birthday:'1970-01-02'},{birthday:'1999-01-02'}));
 assert.ok(!same('REYES, ANA','REYES, ANA',{swineNameOrId:'08-64-15-001-000001'},{swineNameOrId:'08-64-15-001-000002'}));
 assert.ok(!same('CRUZ, JUAN SANTOS','CRUZ, JUAN REYES'));
 assert.ok(!same('Farmer 1','Farmer 2'));
 assert.ok(!same('',''));
});
test('several farms of one farmer are not a second registration',()=>{
 const parcels=[farm(1,'CRUZ, JUAN'),farm(1,'CRUZ, JUAN',{tagNumber:'T1b'}),farm(2,'JUAN CRUZ',{barangay:'Tubod'}),farm(3,'REYES, ANA')];
 const others=otherRegistrations(parcels);
 assert.deepEqual([...others.keys()].sort(),['F1','F2']);
 assert.deepEqual(others.get('F1').map(p=>p.tagNumber),['T2']);
 const keys=personKeys(parcels);
 assert.equal(keys.get('F1'),keys.get('F2'));
 assert.notEqual(keys.get('F1'),keys.get('F3'));
});
test('the priority list serves one record of a person and holds the other',()=>{
 const program={id:'P',category:'Fertilizer',targetBarangay:'All Barangays'};
 const parcels=[farm(1,'CRUZ, JUAN'),farm(2,'JUAN CRUZ',{barangay:'Tubod'}),farm(3,'REYES, ANA')];
 const fresh=rankBeneficiaries({parcels,program,aid:[],slots:9,now});
 assert.equal(fresh.filter(r=>r.status==='Suggested').length,2);
 assert.match(fresh.find(r=>r.status==='Check first').hold,/registered twice/);
 const served=rankBeneficiaries({parcels,program,aid:[{farmer:'F1',category:'Fertilizer',date:'2026-12-01',programId:'OTHER'}],slots:9,now});
 assert.match(served.find(r=>r.key==='F2').hold,/same person as CRUZ, JUAN, Catmon, who already received/);
 assert.deepEqual(served.filter(r=>r.status==='Suggested').map(r=>r.key),['F3']);
});
test('a request waits until the same input is released',()=>{
 const parcels=[farm(1,'A'),farm(1,'A',{tagNumber:'T1b'}),farm(2,'BB')];
 const entry=(id,entry_type,parcel_id,recorded_at,category='Seed',season='WS 2026')=>({id,entry_type,parcel_id,recorded_at,category,season,item:'X',quantity:1,unit:'bag'});
 const log=[entry('a','Request','T1','2026-12-10'),entry('b','Request','T1b','2026-12-12'),entry('c','Request','T2','2026-12-01'),entry('d','Request','T2','2026-05-01','Fertilizer'),entry('e','Release','T2','2026-11-01')];
 const open=openRequests(log,parcels,now);
 assert.deepEqual(open.map(r=>r.entry.id),['c','b']);
 assert.equal(open[0].received.id,'e');
 assert.deepEqual(openRequests([...log,entry('f','Release','T1','2026-12-13')],parcels,now).map(r=>r.entry.id),['c']);
 assert.equal(openRequests(log,[],now).length,0);
});
