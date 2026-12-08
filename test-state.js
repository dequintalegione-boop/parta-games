const SESSION = 'parta:test-active';
const OPTIONS = 'parta:test-options';

function session(key) {
  try { return sessionStorage.getItem(key); } catch { return null; }
}

export const testMode = session(SESSION) === '1';

export function testOptions() {
  try { return JSON.parse(session(OPTIONS)) ?? {}; } catch { return {}; }
}

export function saveTestOptions(value) {
  if (testMode) sessionStorage.setItem(OPTIONS, JSON.stringify(value));
}

export function setTestMode(active) {
  if (active) sessionStorage.setItem(SESSION, '1');
  else sessionStorage.removeItem(SESSION);
}
