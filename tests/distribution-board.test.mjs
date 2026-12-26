import test from 'node:test';
import assert from 'node:assert/strict';
import {distributionBoard} from '../src/data/distributionBoard.ts';

const now=new Date('2026-12-23T04:00:00Z');
const program={id:'P',category:'Fertilizer',targetBarangay:'All Barangays',defaultQuantity:'2 bags'};
const farm=(n,barangay='Catmon',more={})=>({tagNumber:'T'+n,farmerGroupId:'F'+n,raiserName:'Farmer '+n,barangay,areaHa:1,lat:10+n/10,lng:125,...more});
const release=(id,parcel_id,program_id='P',category='Fertilizer',more={})=>({id,entry_type:'Release',parcel_id,program_id,category,item:'UREA',quantity:2,unit:'bag',recorded_at:'2026-12-20T00:00:00Z',acknowledgment:'R'+id,farmer_name:'Old name',barangay:'Catmon',...more});
const run=(parcels,options={})=>distributionBoard({program,parcels,releases:[],history:[],claims:[],stock:[],now,...options});

test('a farmer is either received or next, never both, and counts once',()=>{
 const board=run([farm(1),farm(1,'Tubod',{tagNumber:'T1b'}),farm(2),farm(3,'Tubod')],{releases:[release('a','T1b')]});
 assert.deepEqual(board.received.map(r=>r.key),['F1']);
 assert.deepEqual(board.next.map(r=>r.key).sort(),['F2','F3']);
 assert.deepEqual([board.served,board.farmers],[1,3]);
 assert.deepEqual(board.barangays.map(({name,farmers,received})=>({name,farmers,received})),[{name:'Catmon',farmers:2,received:1},{name:'Tubod',farmers:1,received:0}]);
});
test('requests, other programs and unclaimed marks do not count as received',()=>{
 const board=run([farm(1),farm(2),farm(3)],{releases:[release('a','T1','P','Fertilizer',{entry_type:'Request'}),release('b','T2','OTHER')],claims:[{id:'P::T3',programId:'P',parcelTag:'T3',claimed:false}]});
 assert.equal(board.received.length,0);
 assert.equal(board.next.find(r=>r.key==='F2').status,'Check first');
});
test('manual claims count once even when also in the history',()=>{
 const claim={id:'P::T1',programId:'P',parcelTag:'T1',claimed:true,claimedAt:'2026-12-01',quantityReceived:'2 bags',ownerName:'X',barangay:'Catmon',inputType:'Fertilizer'};
 const board=run([farm(1)],{claims:[claim],history:[{id:'hist::P::T1',programId:'P',parcelTag:'T1',inputType:'Fertilizer',itemGiven:'UREA',quantityGiven:'2 bags',dateGiven:'2026-12-01',ownerName:'X',barangay:'Catmon'}]});
 assert.equal(board.received[0].items.length,1);
});
test('stock covers farmers in order and stops when it runs out',()=>{
 const parcels=[1,2,3,4].map(n=>farm(n)), stock=q=>[{category:'Fertilizer',unit:'bag',quantity:q},{category:'Seed',unit:'bag',quantity:99}];
 assert.equal(run(parcels,{stock:stock(5)}).reach,2);
 assert.equal(run(parcels,{stock:stock(1)}).reach,0);
 assert.equal(run(parcels,{stock:stock(50)}).reach,4);
 assert.equal(run(parcels,{stock:stock(5),program:{...program,defaultQuantity:'2 bags / ha'}}).reach,2);
 assert.equal(run(parcels,{stock:[{category:'Fertilizer',unit:'kg',quantity:5}]}).reach,null);
 assert.equal(run(parcels).reach,null);
});
test('an input pack stays open until both items are given',()=>{
 const pack={...program,category:'Farm Input Pack'};
 assert.equal(run([farm(1)],{program:pack,releases:[release('a','T1')]}).received[0].partial,true);
 assert.equal(run([farm(1)],{program:pack,releases:[release('a','T1'),release('b','T1','P','Seed')]}).received[0].partial,false);
});
test('recipients who left the registry stay listed, target barangay is respected',()=>{
 const board=run([farm(1,'Tubod'),farm(2,'Catmon',{isArchived:true}),farm(3)],{releases:[release('a','T2')],program:{...program,targetBarangay:'Tubod'}});
 assert.deepEqual(board.received.map(r=>[r.name,r.parcel]),[['Old name',undefined]]);
 assert.deepEqual([board.served,board.farmers,board.next.length],[0,1,1]);
});
