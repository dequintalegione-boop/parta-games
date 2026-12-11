import test from 'node:test';
import assert from 'node:assert/strict';
import { buildCaseReel, CASES, caseSkin, RARITIES, rollSkin } from '../cases-engine.js';
import { balance, buyCaseAsset, casesInventory, openCase, sellCaseSkin } from '../wallet.js';

test('rarity probabilities sum to 100%; an item always belongs to its case', () => {
  assert.equal(RARITIES.reduce((n, item) => n + item.weight, 0), 10_000);
  for (const id of Object.keys(CASES)) {
    const ordinary = rollSkin(id, () => 0);
    const top = rollSkin(id, (n) => n - 1);
    assert.equal(ordinary.rarity, 0);
    assert.equal(top.rarity, 4);
    assert.equal(caseSkin(top).caseName, CASES[id].name);
    assert.ok(caseSkin(top).value > caseSkin(ordinary).value);
  }
  assert.throws(() => rollSkin('invalid'), /Неизвестный/);
});
test('wallet charges each purchase once; a wrong key cannot open a case', async () => {
  const store = new Map();
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    get length() { return store.size; }, key: (i) => [...store.keys()][i], getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v),
  } });
  Object.defineProperty(globalThis, 'window', { configurable: true, value: new EventTarget() });
  const initial = balance();
  await buyCaseAsset('prism','case');
  await buyCaseAsset('ember','key');
  await assert.rejects(openCase('prism'), /подходящий ключ/);
  assert.equal(casesInventory().boxes.prism, 1);
  assert.equal(casesInventory().keys.ember, 1);
  await buyCaseAsset('prism','key');
  assert.equal(balance(), initial - 90 - 220 - 150);
  const item = await openCase('prism');
  assert.equal(casesInventory().boxes.prism, 0);
  assert.equal(casesInventory().keys.prism, 0);
  assert.equal(casesInventory().skins[0].id, item.id);
  const before = balance();
  const results = await Promise.allSettled([sellCaseSkin(item.id), sellCaseSkin(item.id)]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  assert.equal(balance(), before + caseSkin(item).value);
  assert.equal(casesInventory().skins.length, 0);
});

test('the marked reel card is exactly the skin already awarded by the wallet', () => {
  const winner = { ...rollSkin('prism', (limit) => limit - 1), id: 'existing-drop' };
  const filler = (box) => ({ box, rarity: 0, wear: 0, variant: 0 });
  const { items, target } = buildCaseReel(winner, filler);
  assert.equal(items.length, 28);
  assert.equal(items[target], winner);
  assert.equal(items.filter((item) => item.id === winner.id).length, 1);
  assert.ok(items.slice(target + 1).length >= 2);
});
