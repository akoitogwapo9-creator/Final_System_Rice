import test from 'node:test';
import assert from 'node:assert/strict';
import {rankSeeds} from '../src/data/seedAnalytics.ts';
const row=(farmer,name,area,mt,productionStatus='Harvest Completed')=>({farmer,record:{
 seedVariety:name,seedType:'INBRED',harvestedAreaHa:area,actualProductionVolumeMt:mt,productionStatus
}});
test('counts farmers once per variety and weights yield by harvested area',()=>{
 const rows=[row('a','Rc 222',1,6),row('a','rc  222 ',3,9),row('b','Rc 222',2,8,'Standing Crop'),row('a','Rc 160',1,4)];
 const {groups}=rankSeeds(rows);
 assert.equal(groups[0].farmers,2);
 assert.equal(groups[0].lots,3);
 assert.equal(groups[0].yieldRate,3.75);
 assert.equal(rankSeeds(rows,true).groups[0].farmers,2);
});
test('missing labels and incomplete or damaged harvests cannot win yield ranking',()=>{
 const {groups,missing}=rankSeeds([row('a','',2,10),row('b','X',0,3),row('c','X',1,1,'Crop Failure / Damaged')]);
 assert.equal(missing,1);
 assert.equal(groups[0].yieldRate,null);
 assert.equal(groups[0].damaged,1);
});
