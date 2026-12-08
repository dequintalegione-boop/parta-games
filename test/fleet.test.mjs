import assert from 'node:assert/strict';
import { test } from 'node:test';
import { legalFleet, newRound, randomShips, surrounding } from '../fleet.js';

test('ships need one clear cell along edges and diagonals', () => {
  assert.equal(legalFleet([[0, 1], [2, 3]]), false);
  assert.equal(legalFleet([[0, 1], [10, 11]]), false);
  assert.equal(legalFleet([[0, 1], [9, 17]]), false);
  assert.equal(legalFleet([[0, 1], [3, 4], [16, 24]]), true);
  assert.equal(legalFleet([[7, 8]]), false);
  assert.equal(legalFleet([[6, 7], [8, 16]]), true);
  assert.deepEqual([...surrounding([7])], [6, 7, 14, 15]);
});

test('all supported compositions generate an intact, separated fleet', () => {
  function verify(lengths, last, total) {
    if (lengths.length) {
      const fleet = randomShips(lengths);
      assert.ok(legalFleet(fleet), lengths.join(', '));
      assert.deepEqual(fleet.map((ship) => ship.length).sort(), lengths);
    }
    if (lengths.length === 6) return;
    for (let length = last; length <= 5 && total + length <= 25; length++) {
      verify([...lengths, length], length, total + length);
    }
  }
  verify([], 1, 0);
});

test('rematches preserve custom ship lengths', () => {
  const round = newRound(9, [3, 3, 1]);
  assert.equal(round.round, 9);
  assert.equal(round.ready, false);
  assert.ok(legalFleet(round.ships));
  assert.deepEqual(round.ships.map((ship) => ship.length), [3, 3, 1]);
  assert.deepEqual(round.fleet, round.ships.flat());
});
