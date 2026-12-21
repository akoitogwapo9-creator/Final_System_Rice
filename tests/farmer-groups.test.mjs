import test from 'node:test';
import assert from 'node:assert/strict';
import { groupRegistryRows, groupFarmerParcels } from '../src/data/officeRegistry.ts';
const records = [
 {tagNumber:'P1',farmerGroupId:'A',raiserName:'Test Farmer',areaHa:1.5},
 {tagNumber:'P2',farmerGroupId:'B',raiserName:'Test Farmer',areaHa:2},
 {tagNumber:'P3',farmerGroupId:'A',raiserName:'Test Farmer',areaHa:0.5}
];
test('separate farmers sharing names, group non-adjacent parcels and keep area',()=>{
 const groups=groupRegistryRows(records);
 assert.equal(groups.length,2);
 assert.deepEqual(groups[0].map(p=>p.tagNumber),['P1','P3']);
 assert.equal(groups[0].reduce((n,p)=>n+p.areaHa,0),2);
 assert.equal(groupFarmerParcels(records).length,2);
});
test('use RSBSA for legacy farms and never merge unrelated missing references',()=>{
 const groups=groupRegistryRows(['RSBSA 08-64-16-001-000123','08-64-16-001-000123','NO RSBSA','NO RSBSA'].map((swineNameOrId,i)=>({swineNameOrId,tagNumber:'P'+i})));
 assert.deepEqual(groups.map(g=>g.length),[2,1,1]);
});
