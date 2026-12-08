import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dicePayout } from '../chance.js';

test('dice payout floors after exact integer division for large supported stakes', () => {
  assert.equal(dicePayout(1, [1, 2, 3, 4, 5], 7_000_000_000_000_001), 8_400_000_000_000_001);
  assert.equal(dicePayout(3, [1, 2, 3, 4, 5], 3), 3);
  assert.equal(dicePayout(6, [1, 2, 3, 4, 5], 3), 0);
});
