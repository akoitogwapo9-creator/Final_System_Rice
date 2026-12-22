import test from 'node:test';
import assert from 'node:assert/strict';
import { newLocalReference, displayFarmerReference, formatRsbsaInput, isRsbsaReference } from '../src/data/officeRegistry.ts';
test('local IDs remain distinct from official RSBSA numbers and follow the farmer',()=>{
 const id=newLocalReference();
 assert.match(id,/^SLG-REF-[A-F0-9]{12}$/);
 assert.equal(isRsbsaReference(id),false);
 for(const tagNumber of ['lot1','lot2']) assert.equal(displayFarmerReference({farmerGroupId:id,tagNumber,swineNameOrId:'NO RSBSA'}),id);
 const official=formatRsbsaInput('086416002000061');
 assert.equal(official,'08-64-16-002-000061');
 assert.equal(displayFarmerReference({farmerGroupId:id,rsbsa_no:official}),official);
});
