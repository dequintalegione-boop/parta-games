import assert from 'node:assert/strict';
import test from 'node:test';
import { earlyOptionResult, OPTION_DURATIONS, OPTION_MARKETS, optionQuote, optionResult, optionWinPayout } from '../binary-market.js';

test('quotes can be replayed and each market has its own price range', () => {
  const market = 'orbit';
  const second = 1_800_000_000;
  const quotes = Array.from({ length: 60 }, (_, offset) => optionQuote(market, 413, second + offset));
  assert.deepEqual(quotes, quotes.map((_, offset) => optionQuote(market, 413, second + offset)));
  assert.ok(new Set(quotes).size > 35);
  assert.notEqual(quotes[0], optionQuote('quartz', 413, second));
  assert.notEqual(quotes[0], optionQuote(market, 982, second));
  assert.equal(OPTION_DURATIONS[0], 5);
  assert.equal(OPTION_DURATIONS.at(-1), 300);
});

test('expiry compares the quote at the exact expiration second and refunds ties', () => {
  const seed = 413;
  const market = 'quartz';
  const expires = 1_800_000_000_990;
  const close = optionQuote(market, seed, Math.floor(expires / 1000));
  const order = { market, expires, direction: 'up', stake: 103, profit: OPTION_MARKETS[market].profit };
  assert.deepEqual(optionResult({ ...order, entry: close - 1 }, seed), { close, result: 'win', payout: 185 });
  assert.deepEqual(optionResult({ ...order, entry: close + 1 }, seed), { close, result: 'loss', payout: 0 });
  assert.deepEqual(optionResult({ ...order, entry: close }, seed), { close, result: 'draw', payout: 103 });
  assert.equal(optionResult({ ...order, direction: 'down', entry: close + 1 }, seed).result, 'win');
  assert.equal(optionWinPayout(Number.MAX_SAFE_INTEGER - 1, 0), Number.MAX_SAFE_INTEGER - 1);
});

test('an early exit fixes the current quote and payout', () => {
  const market = 'beacon';
  const seed = 82;
  const now = 1_800_000_000_000;
  const close = optionQuote(market, seed, now / 1000);
  const order = { market, expires: now + 30_000, stake: 100, direction: 'up', entry: close };
  assert.deepEqual(earlyOptionResult(order, seed, now), { close, payout: 60, closed: now, early: true, result: 'loss' });
  assert.ok(earlyOptionResult({ ...order, entry: close - 400 }, seed, now).payout > 60);
  assert.ok(earlyOptionResult({ ...order, entry: close + 400 }, seed, now).payout < 60);
});
