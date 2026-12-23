import {afterEach,test} from 'node:test';
import assert from 'node:assert/strict';
import {cropStage,fertilizerNote,fertilizerPlan,fieldType,FIELDS,inStock,matchPests,PESTS,seedAdvice,STAGES,SYMPTOMS,weatherNow} from '../src/data/cropGuide.ts';
import handler,{PEST_IDS} from '../api/crop-photo.ts';

const names=rows=>rows.map(r=>r.pest.id);

test('rainy months in Silago are November to February, by Philippine date',()=>{
 assert.equal(weatherNow(new Date('2026-12-23T00:00:00Z')),'wet');
 assert.equal(weatherNow(new Date('2026-10-31T17:00:00Z')),'wet');
 assert.equal(weatherNow(new Date('2027-02-28T17:00:00Z')),'dry');
});
test('every weather and field has seed advice in both languages',()=>{
 for(const weather of ['dry','wet']) for(const [field] of FIELDS){
  const list=seedAdvice(weather,field);
  assert.ok(list.length>=2);
  for(const seed of list) assert.ok(seed.why[0]&&seed.why[1]&&seed.why[0]!==seed.why[1],seed.name);
 }
 assert.notDeepEqual(seedAdvice('dry','irrigated'),seedAdvice('wet','irrigated'));
});
test('fertilizer follows the PhilRice table and farm size, with less in rainy months',()=>{
 assert.deepEqual(fertilizerPlan('dry',1).map(s=>[s.id,s.bags,s.kg]),[['basal',6,300],['tillering',1,50],['panicle',1.5,75],['heading',1,50]]);
 assert.deepEqual(fertilizerPlan('wet',1).map(s=>s.bags),[4,1,1]);
 assert.deepEqual(fertilizerPlan('wet',0.4).map(s=>s.kg),[80,20,20]);
 assert.ok(fertilizerPlan('dry',NaN).every(s=>s.kg===0));
 assert.match(fertilizerNote('dry','ripening',true)[0],/Stop/);
 assert.match(fertilizerNote('dry','plan',true)[0],/Heavy rain/);
});
test('stock names match the recommended variety',()=>{
 assert.ok(inStock('NSIC Rc 222',['222']));
 assert.ok(inStock('NSIC Rc 222',['NSIC RC222 CERTIFIED']));
 assert.ok(!inStock('NSIC Rc 222',['NSIC RC 22','NSIC RC 160','UREA','CERTIFIED SEED']));
 assert.ok(inStock('Hybrid',['SL-19H'])&&!inStock('Hybrid',['NSIC RC 222']));
});
test('pests are named from typical signs and crop stage',()=>{
 assert.deepEqual(matchPests([]),[]);
 assert.deepEqual([names(matchPests(['eggs','missing'],'young'))[0],matchPests(['eggs'],'young')[0].level],['snail','Likely']);
 assert.equal(names(matchPests(['burn','hoppers'],'tillering'))[0],'planthopper');
 assert.ok(matchPests(['burn'],'tillering').every(m=>m.level==='Possible'));
 assert.equal(matchPests(['eggs'],'ripening')[0].level,'Possible');
 assert.ok(matchPests(Object.keys(SYMPTOMS)).length<=3);
});
test('each sign leads to a pest and the photo check knows the same pests',()=>{
 for(const id of Object.keys(SYMPTOMS)) assert.ok(PESTS.some(p=>p.signs[id]),id);
 for(const pest of PESTS) for(const text of [pest.name,pest.now,pest.prevent]) assert.ok(text[0]&&text[1],pest.id);
 assert.deepEqual(PESTS.map(p=>p.id),PEST_IDS);
});
test('crop stage comes from the planting date',()=>{
 const at=dap=>cropStage({stage:'x',dap,vegetativeNet:49,reproductiveDas:84,maturityDays:114});
 assert.deepEqual([5,30,50,75,100,200].map(at),['young','tillering','panicle','heading','ripening','plan']);
 assert.equal(cropStage({stage:'N/A',dap:0,vegetativeNet:1,reproductiveDas:1,maturityDays:1}),'plan');
 assert.equal(STAGES.length,6);
 assert.deepEqual([fieldType('Rainfed Lowland'),fieldType('Irrigated Lowland (NIA)'),fieldType()],['rainfed','irrigated','irrigated']);
});

const realFetch=globalThis.fetch, realError=console.error;
afterEach(()=>{globalThis.fetch=realFetch;console.error=realError;for(const k of ['GEMINI_API_KEY','GEMINI_MODEL','VITE_SUPABASE_URL','VITE_SUPABASE_PUBLISHABLE_KEY'])delete process.env[k]});
const image='/9j/'+'A'.repeat(40);
async function call({headers={authorization:'Bearer t'},body={image},staff={role:'x'},answer,env=true}={}){
 if(env)Object.assign(process.env,{GEMINI_API_KEY:'test-key',VITE_SUPABASE_URL:'https://db.test',VITE_SUPABASE_PUBLISHABLE_KEY:'p'});
 const sent=[];
 globalThis.fetch=async(url,init)=>{sent.push(String(url));
  if(String(url).startsWith('https://db.test'))return Response.json(staff);
  if(answer instanceof Error)throw answer;
  sent.body=JSON.parse(init.body);
  return Response.json({candidates:[{content:{role:'model',parts:[{text:JSON.stringify(answer)}]}}]});};
 const out={};
 await handler({method:'POST',headers,body},{setHeader(){},status(code){out.code=code;return this},json(data){out.data=data;return out}});
 return {...out,sent};
}
test('photo check needs a key, a staff session and a JPEG',async()=>{
 assert.equal((await call({env:false})).code,503);
 const none=await call({headers:{}});assert.deepEqual([none.code,none.sent.length],[401,0]);
 const stranger=await call({staff:null});assert.equal(stranger.code,401);assert.equal(stranger.sent.length,1);
 assert.equal((await call({body:{image:'iVBORw0KGgo='}})).code,400);
});
test('photo check returns only known pests and never the key',async()=>{
 const reply=await call({answer:{usable:true,matches:[{id:'blast',confidence:'high',seen:'Gray spots'},{id:'spray-poison',confidence:'high',seen:'x'},{id:'rat',confidence:'certain',seen:'x'}]}});
 assert.equal(reply.code,200);
 assert.deepEqual(reply.data,{matches:[{id:'blast',confidence:'high',seen:'Gray spots'}]});
 assert.match(reply.sent[1],/gemini-3\.6-flash:generateContent/);
 assert.equal(reply.sent.body.contents[0].parts[0].inlineData.data,image);
 assert.deepEqual((await call({answer:{usable:false,matches:[{id:'blast',confidence:'high',seen:'x'}]}})).data,{matches:[]});
 console.error=()=>{};
 const failed=await call({answer:new Error('test-key leaked')});
 assert.equal(failed.code,502);assert.doesNotMatch(JSON.stringify(failed.data),/test-key/);
});
