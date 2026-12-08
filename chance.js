export const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const colorOf = (number) => number === 0 ? 'green' : REDS.has(number) ? 'red' : 'black';
export const COLORS = { red: 'красное', black: 'чёрное', green: 'зелёное' };

export function randomInt(max) {
  const sample = new Uint32Array(1);
  const ceiling = 2 ** 32 - (2 ** 32 % max);
  do crypto.getRandomValues(sample);
  while (sample[0] >= ceiling);
  return sample[0] % max;
}

export async function hash(value) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}
