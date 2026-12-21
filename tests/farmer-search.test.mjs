import {test} from 'node:test';
import assert from 'node:assert/strict';
import {buildSync} from 'esbuild';
const m={};
new Function('module',buildSync({entryPoints:['src/utils/farmerSearch.ts'],bundle:true,write:false,platform:'node',format:'cjs'}).outputFiles[0].text)(m);
const {farmerSearch,indexFarmers}=m.exports;
const groups=indexFarmers(['SANTOS, MARIA','SANTOS, MARIA','SANTOS, MARIO','SANTOS, MARIA','SANTOS, MARIA','DE LA CRUZ, JOSE'].map((raiserName,i)=>({raiserName,farmerGroupId:['A','A','B','C','D','E'][i],tagNumber:'EX-00'+i,isArchived:i===4,barangay:i===3?'Tubod':'Balagawan'})));
test('choices use farmer identities; exact first; accent and typo matching',()=>{
 assert.equal(groups.get('A').rows.length,2);
 for(const q of ['Maria Santos','hanapin si Maria Snatos','where is the farm of Maria Santos','Asa ang basakan ni Maria Santos?','Santos, Maria'])assert.deepEqual(farmerSearch(q,groups),['A','C','B'],q);
 assert.deepEqual(farmerSearch('Maria Santos sa Tubod',groups),['C']);
 assert.deepEqual(farmerSearch('Jose De La Crzu',groups),['E']);
 assert.deepEqual(farmerSearch('Jos?',groups),['E']);
 assert.deepEqual(farmerSearch('Pangitaa si Snatos',groups).sort(),['A','B','C']);
});
test('identifiers exact only and ordinary questions are not name lookups',()=>{
 assert.deepEqual(farmerSearch('EX-002',groups),['B']);
 assert.deepEqual(farmerSearch('tag EX-020',groups),[]);
 assert.deepEqual(farmerSearch('hanapin si Zzzzz',groups),[]);
 for(const q of ['Ilan ang farmers sa Tubod?', 'tulungan mo akong maghanap ng magsasaka sa Silago','search farmer','iln ang farmrs sa Tubdo?', 'Dashboard','Print logos','Sige','Tubod'])assert.equal(farmerSearch(q,groups),undefined,q);
});
