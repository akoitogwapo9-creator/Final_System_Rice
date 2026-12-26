import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CEBUANO,landingText} from '../src/locales/landing.ts';

const source=name=>readFileSync(new URL('../src/components/'+name,import.meta.url),'utf8');

test('landing text follows the selected language',()=>{
 assert.equal(landingText('EN','Our rice fields'),'Our rice fields');
 assert.equal(landingText('CEB','Our rice fields'),'Ang atong mga basakan');
});

test('text customized by the office is shown as written',()=>{
 assert.equal(landingText('CEB','A custom headline'),'A custom headline');
 assert.equal(landingText('CEB','constructor'),'constructor');
 assert.equal(landingText('CEB',''),'');
});

test('every fixed landing label has a Cebuano translation',()=>{
 for (const name of ['LandingPage.tsx','FarmerBoard.tsx','Bulletin.tsx','FarmerAdvice.tsx','FairShare.tsx','PopularRice.tsx','OpenPrograms.tsx','LandingMedia.tsx','BoardPhotos.tsx','VideoPlayer.tsx','CropGuide.tsx','../views/CropAdvisorView.tsx']) {
  const labels=[...source(name).matchAll(/\bt\((?:'([^']+)'|"([^"]+)")\)/g)].map(m=>m[1]||m[2]);
  assert.ok(labels.length>1,name+' does not use the selected language');
  assert.deepEqual(labels.filter(label=>!Object.hasOwn(CEBUANO,label)),[],name);
 }
});

test('no Cebuano is hardcoded in the farmer board',()=>{
 assert.doesNotMatch(source('FarmerBoard.tsx'),/Ang atong|Panahon sa|Kanus-a|Kinsa ang|Pangutana/);
});
