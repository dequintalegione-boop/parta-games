import { testMode } from './test-state.js';

const readings = new Map();

export function setDiagnostic(game, text) {
  if (!testMode) return;
  readings.set(game, text);
  window.dispatchEvent(new Event('parta-diagnostics'));
}

export function diagnostic(game) {
  return readings.get(game) ?? '';
}
