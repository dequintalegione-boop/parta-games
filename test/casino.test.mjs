import assert from 'node:assert/strict';
import test from 'node:test';
import { blackjackValue, dealerDraws, pokerRank } from '../casino-cards.js';
import { plinkoMultipliers } from '../plinko.js';

test('Plinko risk trades payout coverage for a higher center multiplier', () => {
  for (const rows of [6, 10, 16]) {
    const low = plinkoMultipliers(rows, 'low');
    const medium = plinkoMultipliers(rows, 'medium');
    const high = plinkoMultipliers(rows, 'high');
    const count = (values) => values.filter((value) => value > 0).length;
    assert.ok(count(low) > count(medium));
    assert.ok(count(medium) > count(high));
    assert.equal(count(high), 1);
    assert.ok(low[rows / 2] < medium[rows / 2]);
    assert.ok(medium[rows / 2] < high[rows / 2]);
    for (const values of [low, medium, high]) {
      assert.deepEqual(values, [...values].reverse());
      assert.equal(values[0], 0);
      assert.equal(Math.max(...values), values[rows / 2]);
      let combinations = 1;
      const expected = values.reduce((total, value, slot) => {
        const weighted = value * combinations / 2 ** rows;
        combinations *= (rows - slot) / (slot + 1);
        return total + weighted;
      }, 0);
      assert.ok(Math.abs(expected - .95) < .005);
    }
  }
});

test('blackjack scores aces and applies dealer rules at all difficulties', () => {
  const hand = (...ranks) => ranks.map((rank) => ({ rank }));
  assert.equal(blackjackValue(hand(14, 14, 9)), 21);
  assert.equal(blackjackValue(hand(14, 7, 9)), 17);
  assert.equal(blackjackValue(hand(14, 12, 12, 2)), 23);
  assert.equal(dealerDraws(hand(10, 6), 0), false);
  assert.equal(dealerDraws(hand(10, 6), 1), true);
  assert.equal(dealerDraws(hand(14, 6), 1), false);
  assert.equal(dealerDraws(hand(14, 14, 5), 2), true);
  assert.equal(dealerDraws(hand(10, 7), 2), false);
});

test('video poker pays all ten result tiers and recognizes a low ace', () => {
  const cases = [
    [[10, 11, 12, 13, 14], 'aaaaa', 250], [[14, 2, 3, 4, 5], 'aaaaa', 50],
    [[7, 7, 7, 7, 5], 'abcda', 25], [[12, 12, 12, 6, 6], 'abcab', 9],
    [[2, 5, 7, 9, 14], 'aaaaa', 6], [[14, 2, 3, 4, 5], 'abcda', 4],
    [[4, 4, 4, 5, 8], 'abcda', 3], [[4, 4, 5, 5, 8], 'abcda', 2],
    [[11, 11, 4, 5, 8], 'abcda', 1], [[10, 10, 4, 5, 8], 'abcda', 0],
  ];
  for (const [ranks, suits, payout] of cases) {
    const hand = ranks.map((rank, index) => ({ rank, suit: suits[index] }));
    assert.equal(pokerRank(hand)[1], payout);
  }
});
