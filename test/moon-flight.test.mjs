import test from 'node:test';
import assert from 'node:assert/strict';
import { stepMoonFlight } from '../moon-flight.js';

const gate = (options = {}) => ({ x: 108, center: 200, gap: 100, passed: false, ...options });
const game = (y, velocity = 0, gates = [gate()]) => ({
  y, velocity, gates, time: 0, passed: 0, score: 0, level: 1, strength: 1,
});
const idle = { pressed: () => false };
const fly = (state) => stepMoonFlight(state, idle, 0);

test('the ship can fly through empty space beside the beveled tips', () => {
  assert.equal(fly(game(250)), true);
  assert.equal(fly(game(150)), true);
  assert.equal(fly(game(249, 420, [gate({ x: 45 })])), true);
});

test('the ship stops on actual contact with either solid tip', () => {
  assert.equal(fly(game(263)), false);
  assert.equal(fly(game(137)), false);
});

test('the visible nose can reach an obstacle even outside the old hitbox', () => {
  assert.equal(fly(game(275, 0, [gate({ x: 113 })])), false);
});

test('the hull rotates with the ship and the flame does not cause a collision', () => {
  assert.equal(fly(game(255)), true);
  assert.equal(fly(game(255, 420)), false);
  assert.equal(fly(game(275, 0, [gate({ x: 33 })])), true);
});

test('the moving obstacle and the playfield edges use the visible geometry', () => {
  assert.equal(fly(game(247, 0, [gate({ x: 85 })])), false);
  const moving = gate({ x: 85, moving: true, swing: 28, phase: Math.PI / 2, frequency: 2 });
  assert.equal(fly(game(247, 0, [moving])), true);
  assert.equal(fly(game(12, 0, [gate({ x: 315 })])), true);
  assert.equal(fly(game(11, 0, [gate({ x: 315 })])), false);
  assert.equal(fly(game(450, 420, [gate({ x: 315 })])), false);
});

test('a gate counts only after the whole hull has passed it', () => {
  const state = game(200, 420, [gate({ x: 35 })]);
  assert.equal(fly(state), true);
  assert.equal(state.score, 0);
  state.gates[0].x = 33;
  assert.equal(fly(state), true);
  assert.equal(fly(state), true);
  assert.equal(state.score, 1);
});
