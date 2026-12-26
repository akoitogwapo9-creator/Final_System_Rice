import test from 'node:test';
import assert from 'node:assert/strict';
import {farmerAid,findDuplicateAid,matchesWords,rankBeneficiaries,seasonKey,suggestedAmount} from '../src/data/aidPriority.ts';
import {allocate} from '../src/data/allocation.ts';
import {publicAnnouncements} from '../src/data/announcements.ts';

const now=new Date('2026-12-23T04:00:00Z');
const seed={id:'P',category:'Seedlings / Seeds',targetBarangay:'All Barangays'};
const farm=(n,areaHa=1,more={})=>({tagNumber:'T'+n,farmerGroupId:'F'+n,raiserName:'Farmer '+n,barangay:'Catmon',areaHa,lat:10+n/100,lng:125,farmerVerificationStatus:'Verified by MAO',...more});
const aid=(n,date,category='Seedlings / Seeds',programId='OLD')=>({farmer:'F'+n,category,date,programId});
const run=(parcels,records=[],{slots=1,...options}={})=>{const program=options.program||seed;return allocate(rankBeneficiaries({parcels,program,aid:records,now,...options}),{program:{defaultQuantity:'',...program},stock:[],released:new Map(),limit:slots}).rows;};
const names=(rows,status)=>rows.filter(r=>r.status===status).map(r=>r.key);

test('a farmer never served comes before one served last year',()=>{
 const rows=run([farm(1),farm(2)],[aid(1,'2025-11-01')]);
 assert.deepEqual(names(rows,'Suggested'),['F2']);
 assert.deepEqual(names(rows,'Waiting'),['F1']);
 assert.match(rows[0].reasons.join(' '),/Never received/);
});
test('claimed and recently served farmers are never suggested, even with free slots',()=>{
 const rows=run([farm(1),farm(2),farm(3)],[aid(1,'2026-12-01',undefined,'P'),aid(2,'2026-10-01')],{slots:10});
 assert.deepEqual(names(rows,'Received'),['F1']);
 assert.deepEqual(names(rows,'Check first'),['F2']);
 assert.deepEqual(names(rows,'Suggested'),['F3']);
});
test('an input pack counts as earlier seed and fertilizer, cash does not',()=>{
 const rows=run([farm(1),farm(2)],[aid(1,'2026-11-01','Farm Input Pack'),aid(2,'2026-11-01','Cash / Voucher')],{slots:5});
 assert.deepEqual(names(rows,'Check first'),['F1']);
 assert.deepEqual(names(rows,'Suggested'),['F2']);
});
test('each farmer appears once and area adds all lots',()=>{
 const rows=run([farm(1,2),farm(1,2,{tagNumber:'T1b'}),farm(2,1)]);
 assert.equal(rows.length,2);
 assert.equal(rows.find(r=>r.key==='F1').areaHa,4);
 assert.deepEqual(names(rows,'Suggested'),['F2']);
});
test('owner and tenant on the same land are not both suggested',()=>{
 const rows=run([farm(1),farm(2,1,{lat:10.01})],[],{slots:5});
 assert.equal(names(rows,'Suggested').length,1);
 assert.equal(names(rows,'Check first').length,1);
});
test('ties use a repeatable draw, not the alphabet or input order',()=>{
 const parcels=Array.from({length:40},(_,i)=>farm(i+1));
 const first=run(parcels,[],{slots:10}), again=run([...parcels].reverse(),[],{slots:10});
 assert.deepEqual(names(first,'Suggested'),names(again,'Suggested'));
 assert.notDeepEqual(names(first,'Suggested'),parcels.slice(0,10).map(p=>p.farmerGroupId));
 assert.notDeepEqual(names(first,'Suggested'),names(run(parcels,[],{slots:10,program:{...seed,id:'NEXT'}}),'Suggested'));
});
test('100 slots for 230 farmers, shared fairly across barangays when chosen',()=>{
 const parcels=Array.from({length:230},(_,i)=>farm(i+1,i<200?1:0.4,{barangay:i<150?'Catmon':i<200?'Tubod':'Imelda',lat:10+i/1000}));
 const rows=run(parcels,[],{slots:100});
 const count=b=>rows.filter(r=>r.status==='Suggested'&&r.parcel.barangay===b).length;
 assert.deepEqual([count('Catmon'),count('Tubod'),count('Imelda')],[65,22,13]);
 assert.equal(names(rows,'Waiting').length,130);
});
test('target barangay, archived farms, bad slots and missing data are handled',()=>{
 const target={...seed,targetBarangay:'Tubod'};
 const rows=run([farm(1),farm(2,0,{barangay:'Tubod',farmerVerificationStatus:undefined}),farm(3,1,{barangay:'Tubod',isArchived:true})],[],{program:target,slots:5});
 assert.deepEqual(rows.map(r=>r.key),['F2']);
 assert.equal(rows[0].needsVerification,true);
 assert.match(rows[0].reasons.join(' '),/area is not recorded/);
 assert.equal(names(run([farm(1)],[],{slots:NaN}),'Suggested').length,0);
});

test('farmer history joins linked parcels and removes repeats',()=>{
 const parcels=[farm(1),farm(1,1,{tagNumber:'T1b'}),farm(2)];
 const releases=[{id:'r1',entry_type:'Release',parcel_id:'T1b',category:'Fertilizer',item:'UREA',quantity:2,unit:'bag',recorded_at:'2026-06-01T00:00:00Z',program_id:'A'},
  {id:'r2',entry_type:'Request',parcel_id:'T1',category:'Seed',item:'X',quantity:1,unit:'bag',recorded_at:'2026-06-02T00:00:00Z'}];
 const history=[{id:'hist::P::T1',programId:'P',parcelTag:'T1',inputType:'Seedlings / Seeds',itemGiven:'Rc 222',quantityGiven:'1 bag',dateGiven:'2025-06-01'}];
 const claims=[{id:'P::T1',programId:'P',parcelTag:'T1',claimed:true,claimedAt:'2025-06-01',quantityReceived:'1 bag'},{id:'P::T2',programId:'P',parcelTag:'T2',claimed:true,claimedAt:'2025-06-01'}];
 const mine=farmerAid(parcels[0],parcels,{releases,history,claims});
 assert.deepEqual(mine.map(x=>[x.item,x.date]),[['UREA','2026-06-01'],['Rc 222','2025-06-01']]);
});

test('finds repeated releases but not different inputs, seasons or farmers',()=>{
 const r=(id,farmer,date,category='Fertilizer',programId='P'+id)=>({id,farmer,date,category,programId});
 const groups=findDuplicateAid([
  r(1,'A','2026-06-01','Fertilizer','X'),r(2,'A','2026-12-01','Fertilizer','X'),
  r(3,'B','2026-06-01'),r(4,'B','2026-07-01'),r(5,'B','2026-06-01','Seedlings / Seeds'),
  r(6,'C','2025-06-01'),r(7,'C','2026-06-01'),
  r(8,'D','2026-06-01','Farm Input Pack'),r(9,'D','2026-06-20','Seedlings / Seeds'),
  r(10,'E','2026-06-01','Seedlings / Seeds','PACK'),r(11,'E','2026-06-01','Fertilizer','PACK')]);
 assert.deepEqual(groups.map(g=>[g.farmer,g.reason,g.entries.map(e=>e.id)]),[['A','Same program',[1,2]],['B','Same season',[3,4]],['D','Same season',[8,9]]]);
});

test('public notices hide expired, future and incomplete posts',()=>{
 const base={id:'1',title:'Seed release',body:'Bring your ID.',date:'2026-12-20',kind:'Assistance'};
 const list=publicAnnouncements([base,{...base,id:'2',until:'2026-12-22'},{...base,id:'3',date:'2027-01-05'},{...base,id:'4',title:' '},null,{...base,id:'5',date:'2026-12-22',kind:'<b>'}],now);
 assert.deepEqual(list.map(a=>[a.id,a.kind]),[['5','General'],['1','Assistance']]);
 assert.deepEqual(publicAnnouncements('bad',now),[]);
});

test('season names match with or without the month range',()=>{
 assert.equal(seasonKey('Dry Season (DS) 2027'),seasonKey('Dry Season (DS) 2027 (Dec 2026 – May 2027)'));
 assert.notEqual(seasonKey('Dry Season (DS) 2027'),seasonKey('Wet Season (WS) 2027'));
 assert.notEqual(seasonKey('Dry Season (DS) 2027'),seasonKey('Dry Season (DS) 2026'));
 assert.equal(seasonKey(undefined),'');
});
test('suggested quantity follows the program rate only when the unit matches',()=>{
 assert.equal(suggestedAmount('2 bags / ha',1.25,'bag'),2.5);
 assert.equal(suggestedAmount('1 sack',3,'bag'),1);
 assert.equal(suggestedAmount('20 kg seeds',1,'kg'),20);
 assert.equal(suggestedAmount('20 kg',1,'bag'),null);
 assert.equal(suggestedAmount('2 bags / ha',0,'bag'),null);
 assert.equal(suggestedAmount('as needed',1,'bag'),null);
});
test('farmer search accepts any word order',()=>{
 assert.ok(matchesWords('CRUZ, JUAN Catmon','juan cruz'));
 assert.ok(matchesWords('CRUZ, JUAN',''));
 assert.ok(!matchesWords('CRUZ, JUAN','juana'));
});