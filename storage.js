export function read(key) {
  try {
    return JSON.parse(localStorage.getItem('parta:' + key));
  } catch {
    return null;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem('parta:' + key, JSON.stringify(value));
  } catch {
    // Play can continue in memory when the browser blocks storage.
  }
}
