import test from 'node:test';
import assert from 'node:assert/strict';
import { grossForBags } from '../src/data/harvestPrice.ts';

test('seasonal income preserves the old estimate and allows price changes', () => {
  assert.equal(grossForBags(2), 2300);
  assert.equal(grossForBags(2, 900), 1800);
  assert.equal(grossForBags(2, 1350), 2700);
  assert.equal(grossForBags(3, 1000.15), 3000.45);
  assert.equal(grossForBags(0, 980), 0);
});
