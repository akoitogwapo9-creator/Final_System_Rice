import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';
const m={};
new Function('module',buildSync({entryPoints:['src/utils/farmerGuide.ts'],bundle:true,write:false,platform:'node',format:'cjs'}).outputFiles[0].text)(m);
const {intent,guide}=m.exports;
const rows=[1,3,3].map((weightKg,i)=>({weightKg,tagNumber:'TEST-'+i,barangay:'Tubod',lat:10,lng:125}));
test('selection, yes, ties and references across turns',()=>{
 const state={key:'a'};
 const say=q=>guide(intent(q,state),state,rows,'Sample','tagalog');
 assert.match(say('Ilan ang sakahan niya?').text,/3 sakahan sa tala ni Sample, na may kabuuang lawak na 7[.]00 ha/);
 assert.match(say('sige').text,/2.00 ha/);
 assert.equal(say('saan ang pinakamalaki?').results.length,2);
 assert.equal(say('Oo').results.length,2);
 assert.equal(say('yung isa').results[0].tagNumber,'TEST-0');
 assert.equal(intent('Ilan ang farmers sa Tubod?',state),undefined);
 assert.equal(intent('ibang farmer',state),'reset');
});
test('incomplete records, no guess at largest',()=>{
 const state={key:'b'};
 const sample=[rows[0],{...rows[1],lat:0,lng:0,weightKg:0}];
 const reply=guide('summary',state,sample,'Sample','bisaya');
 assert.match(reply.text,/1\/2/);assert.equal(intent('sige',state),'review');
 assert.match(guide('review',state,sample,'Sample','bisaya').text,/sukod \+ GPS/);
 assert.equal(guide('largest',state,sample,'Sample','english').results.length,0);
});