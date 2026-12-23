import test from 'node:test';
import assert from 'node:assert/strict';
import * as rice from '../src/data/riceVarieties.ts';
import * as seeds from '../src/data/seedAnalytics.ts';

const now = new Date('2026-12-22T16:10:00Z'); // Dec 23 in Silago
test('missing, impossible and future planting dates never show planted growth', () => {
  for (const date of ['', '2026-02-30', 'invalid']) {
    const result = rice.calculateCropGrowthStage(date, '', now);
    assert.equal(result.stage, 'N/A');
    assert.equal(result.estimatedHarvestDate, '');
  }
  assert.equal(rice.calculateCropGrowthStage('2026-12-24', '', now).stage, 'Scheduled');
  assert.equal(rice.calculateCropGrowthStage('2026-12-22', '', now).dap, 1);
});
test('incoming requires actual elapsed 70 percent and an active crop', () => {
  const p = {plantingDate:'2026-12-23', harvestDate:'2026-12-23', standingCropStage:'Harvest ready'};
  assert.equal(rice.harvestInfo(p, now), null);
  p.plantingDate = '2026-10-04'; // 80/115 rounds up to 70
  assert.equal(rice.harvestInfo(p, now), null);
  p.plantingDate = '2026-10-03';
  assert.equal(rice.harvestInfo(p, now).estimatedDate, '2027-01-26');
  for (const productionStatus of ['Harvest Completed','Crop Failure / Damaged']) {
    assert.equal(rice.harvestInfo({...p, seasonalRecords:[{plantingDate:p.plantingDate, productionStatus}]}, now), null);
  }
});
test('production cards and seed rankings share completed harvest eligibility', () => {
  const r = {seedVariety:'Test', harvestedAreaHa:0.25, actualProductionVolumeMt:11};
  for (const productionStatus of ['Standing Crop','Crop Failure / Damaged','Harvest Completed']) {
    const record = {...r, productionStatus};
    const expected = productionStatus === 'Harvest Completed';
    assert.equal(seeds.isEligibleHarvest(record), expected);
    assert.equal(seeds.rankSeeds([{farmer:'A', record}]).groups[0].volume, expected ? 11 : 0);
  }
});
