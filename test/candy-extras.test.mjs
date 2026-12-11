import test from 'node:test';
import assert from 'node:assert/strict';
import { boostedCost, resolveCandySpin, SCATTER } from '../candy-engine.js';
import { balance, buyCandyBonus, candyBonus, playCandy } from '../wallet.js';

test('boost raises the chance of a star and rounds the total charge up', () => {
  const edge = (max) => max > 900 ? 1004 % max : 0;
  assert.equal(resolveCandySpin({ stake: 40, rng: edge }).frames[0].board[0], 0);
  assert.equal(resolveCandySpin({ stake: 40, boosted: true, rng: edge }).frames[0].board[0], SCATTER);
  assert.equal(boostedCost(10), 13);
});
test('stronger bonus upgrades only multipliers that actually appear', () => {
  const rng = (max) => max > 900 ? 1001 : 0;
  assert.equal(resolveCandySpin({ stake: 40, free: true, rng }).frames[0].board[0], -2);
  assert.equal(resolveCandySpin({ stake: 40, free: true, floor: 5, rng }).frames[0].board[0], -5);
});

test('purchased bonus charges once and its free moves keep the selected bet and tier', async () => {
  const store = new Map();
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    get length() { return store.size; }, key: (i) => [...store.keys()][i], getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v),
  } });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: new EventTarget() });
  const base = balance();
  await assert.rejects(buyCandyBonus(1000, 'deluxe'), /недостаточно/);
  assert.equal(candyBonus(), null);
  const started = await buyCandyBonus(10, 'deluxe');
  assert.equal(started.cost, 1200);
  assert.equal(started.left, 15);
  assert.equal(balance(), base - 1200);
  await assert.rejects(buyCandyBonus(10, 'classic'), /завершите/);
  const r = await playCandy(1, candyBonus(), true);
  assert.equal(r.stake, 10);
  assert.equal(r.cost, 0);
  assert.equal(balance(), base - 1200 + r.payout);
  assert.equal(candyBonus().tier, 'deluxe');
});
