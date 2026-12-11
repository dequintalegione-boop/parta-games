import test from 'node:test';
import assert from 'node:assert/strict';
import { collapseCandyGrid, resolveCandySpin, SCATTER } from '../candy-engine.js';
import { balance, candyBonus, playCandy } from '../wallet.js';

const mixed = () => Array.from({ length: 30 }, (_, i) => i % 9);
function spin(board, { free = false, stake = 100, fill = [] } = {}) {
  const values = [...board, ...fill];
  let i = 0;
  return resolveCandySpin({ free, stake, draw: () => i < values.length ? values[i++] : i++ % 9 });
}

test('removes all matching cells anywhere on the field and drops survivors vertically', () => {
  const board = Array.from({ length: 30 }, (_, i) => i);
  const next = collapseCandyGrid(board, new Set([12, 24]), () => 99);
  assert.deepEqual(next.board.filter((_, i) => i % 6 === 0), [99, 99, 0, 6, 18]);
  assert.deepEqual(next.board.filter((_, i) => i % 6 === 1), [1, 7, 13, 19, 25]);
  const scattered = mixed();
  [0, 5, 9, 14, 17, 18, 22, 27].forEach((i) => { scattered[i] = 0; });
  const result = spin(scattered);
  assert.equal(result.frames[0].wins[0].cells.length, 8);
  assert.ok(result.frames.length >= 2);
});

test('pays every winning symbol and continues into the next cascade', () => {
  const result = spin([...Array(8).fill(0), ...Array(8).fill(1), ...mixed().slice(0, 14)], { fill: Array(16).fill(2) });
  assert.equal(result.frames[0].wins.length, 2);
  assert.ok(result.frames[1].wins.some((win) => win.symbol === 2));
});

test('triggers ten bonus moves on four stars, adds five on three in a bonus', () => {
  const four = mixed(); four.fill(SCATTER, 0, 4);
  const three = mixed(); three.fill(SCATTER, 0, 3);
  assert.equal(spin(four).bonusTurns, 10);
  assert.equal(spin(four).payout, 300);
  assert.equal(spin(three).bonusTurns, 0);
  assert.equal(spin(three, { free: true }).bonusTurns, 5);
});

test('adds multiplier values and applies them to cascade winnings only', () => {
  const board = [...Array(8).fill(0), -2, -5, ...Array.from({ length: 20 }, (_, i) => 1 + i % 8)];
  const result = spin(board, { free: true, fill: [1, 2, 3, 4, 5, 6, 7, 8] });
  assert.equal(result.frames.length, 2);
  assert.equal(result.multiplier, 7);
  assert.equal(result.payout, 140);
  const noWin = mixed(); noWin[0] = -100;
  assert.equal(spin(noWin, { free: true }).payout, 0);
});

test('bounds pathological cascades and awards', () => {
  const result = resolveCandySpin({ stake: 1_000_000, free: true, draw: () => 8 });
  assert.equal(result.frames.length, 37);
  assert.ok(result.payout <= 5_000_000_000);
  assert.throws(() => resolveCandySpin({ stake: 0 }), /Ставка/);
});

test('wallet saves bonus, charges only the base move, and rejects stale duplicate moves', async () => {
  const store = new Map();
  const storage = { get length() { return store.size; }, key: (i) => [...store.keys()][i], getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: new EventTarget() });
  let calls = 0;
  const samples = [0, 150, 295, 427, 547, 653, 749, 835, 908];
  Object.defineProperty(globalThis, 'crypto', { configurable: true, value: {
    randomUUID: () => 'bonus-fixture',
    getRandomValues(array) {
      array[0] = calls < 4 ? 975 : samples[calls % samples.length];
      calls++;
      return array;
    },
  } });
  const initial = balance();
  const paid = await playCandy(100, null);
  const bonus = candyBonus();
  assert.equal(bonus.left, 10);
  assert.equal(balance(), initial - 100 + paid.payout);
  const before = balance();
  const free = await playCandy(999, bonus);
  assert.equal(free.stake, 100);
  assert.equal(candyBonus().left, 9);
  assert.equal(balance(), before + free.payout);
  await assert.rejects(playCandy(999, bonus), /другой вкладке/);
  assert.equal(candyBonus().left, 9);
});
