import { testMode } from './test-state.js';

function storageKey(key) {
  return (testMode && key !== 'test-password' && key !== 'theme' ? 'parta:test:' : 'parta:') + key;
}

export function read(key) {
  try {
    return JSON.parse(localStorage.getItem(storageKey(key)));
  } catch {
    return null;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(storageKey(key), JSON.stringify(value));
  } catch {
    // Play can continue in memory when the browser blocks storage.
  }
}
