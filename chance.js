export const REDS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);
export const colorOf = (number) => number === 0 ? 'green' : REDS.has(number) ? 'red' : 'black';
export const COLORS = { red: 'красное', black: 'черное', green: 'зеленое' };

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

export function rouletteMultiplier(number, prediction) {
  if (/^(0|[1-9]|[12][0-9]|3[0-6])$/.test(prediction)) return number === Number(prediction) ? 36 : 0;
  if (prediction === 'even' || prediction === 'odd') {
    return number !== 0 && number % 2 === (prediction === 'even' ? 0 : 1) ? 2 : 0;
  }
  return prediction === colorOf(number) ? number === 0 ? 36 : 2 : 0;
}

export function validRoulettePrediction(value) {
  return typeof value === 'string' && (/^(0|[1-9]|[12][0-9]|3[0-6])$/.test(value) ||
    ['red', 'black', 'green', 'even', 'odd'].includes(value));
}

export function dicePayout(roll, prediction, stake) {
  if (prediction === 'even' || prediction === 'odd') {
    return roll % 2 === (prediction === 'even' ? 0 : 1) ? stake * 2 : 0;
  }
  return prediction.includes(roll) ? Number(BigInt(stake) * 6n / BigInt(prediction.length)) : 0;
}
