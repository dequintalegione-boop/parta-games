import { randomInt } from './chance.js';
import { reducedMotion } from './casino-visuals.js';
import { playStake, coins } from './wallet.js';
import { recordBet } from './profile.js';
import { read, save } from './storage.js';

const WIDTH = 720;
const HEIGHT = 425;
const TOP = 40;
const BOTTOM = 367;
const sizes = [6, 10, 16];

export function plinkoMultipliers(rows, risk) {
  const half = rows / 2;
  const radius = Math.max(1, Math.floor(rows / 8));
  const distances = Array.from({ length: rows + 1 }, (_, slot) => Math.abs(slot - half));
  let combinations = 1;
  const odds = distances.map((_, slot) => {
    const probability = combinations / 2 ** rows;
    combinations *= (rows - slot) / (slot + 1);
    return probability;
  });
  const expectedValue = (values) => values.reduce((sum, value, slot) => sum + value * odds[slot], 0);
  if (risk === 'low') {
    const band = Math.floor(Math.sqrt(rows) / 1.65);
    const bonus = distances.map((distance) => distance <= band ? 1.08 - .04 * distance / band : 0);
    const outer = distances.map((distance) => distance > band && distance < half ? 1 : 0);
    const partial = (.95 - expectedValue(bonus)) / expectedValue(outer);
    return bonus.map((value, slot) => Math.round((value + outer[slot] * partial) * 100) / 100);
  }
  const raw = distances.map((distance) => risk === 'high' ? Number(distance === 0)
    : distance <= radius ? .75 ** distance : 0);
  const expected = expectedValue(raw);
  return raw.map((value) => Math.round(value * .95 / expected * 100) / 100);
}

export function setupPlinko(root, quantity, size, speed, risk) {
  const canvas = root.querySelector('canvas');
  const summary = root.querySelector('.plinko-summary');
  const ctx = canvas.getContext('2d');
  let rows, values, slotWidth;
  let counts = [];

  function layout() {
    rows = sizes.includes(Number(size.value)) ? Number(size.value) : 10;
    values = plinkoMultipliers(rows, risk.value);
    slotWidth = Math.min(94, 650 / (rows + 1));
    counts = Array(rows + 1).fill(0);
    summary.textContent = 'Секторов с выплатой: ' + values.filter(Boolean).length + ' из ' + values.length +
      ' · Центр: ' + values[rows / 2].toLocaleString('ru-RU') + '×';
    draw([]);
  }

  const x = (horizontal) => WIDTH / 2 + horizontal * slotWidth;
  const y = (row) => TOP + row * (BOTTOM - TOP) / rows;

  function dot(cx, cy, radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, 2 * Math.PI);
    ctx.fill();
  }

  function draw(positions) {
    if (!ctx) return;
    const background = ctx.createLinearGradient(0, 0, 0, HEIGHT);
    background.addColorStop(0, '#17372d');
    background.addColorStop(1, '#295345');
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    for (let row = 0; row < rows; row++) {
      for (let pin = 0; pin <= row; pin++) {
        const at = x(pin - row / 2);
        dot(at, y(row), 5, '#bbd8c0');
        dot(at - 1, y(row) - 1, 2, '#ecf0d7');
      }
    }
    ctx.textAlign = 'center';
    ctx.font = 'bold ' + (rows === 16 ? 12 : 16) + 'px system-ui';
    for (const [slot, value] of values.entries()) {
      const center = x(slot - rows / 2);
      ctx.fillStyle = slot === rows / 2 ? '#f0d190' : value ? '#88b697' : '#596d67';
      ctx.fillRect(center - slotWidth / 2 + 2, BOTTOM + 7, slotWidth - 4, 39);
      ctx.fillStyle = '#142e26';
      ctx.fillText(value.toLocaleString('ru-RU') + '×', center, BOTTOM + 24);
      if (counts[slot]) ctx.fillText('+' + counts[slot], center, BOTTOM + 40);
    }
    for (const ball of positions) dot(ball.x, ball.y, 5, ball.color);
  }

  async function animate(balls) {
    if (!ctx || reducedMotion()) {
      for (const ball of balls) counts[ball.slot]++;
      draw([]);
      return;
    }
    let last = performance.now();
    let elapsed = 0;
    const fall = rows * 76;
    const spacing = Math.min(64, 1900 / balls.length);
    await new Promise((resolve) => {
      function frame(now) {
        elapsed += Math.max(0, now - last) * Number(speed.value);
        last = now;
        const visible = [];
        for (const [index, ball] of balls.entries()) {
          const age = elapsed - index * spacing;
          if (age < 0 || ball.finished) continue;
          if (age >= fall) {
            ball.finished = true;
            counts[ball.slot]++;
            continue;
          }
          const row = Math.floor(age / 76);
          const fraction = age / 76 - row;
          const previous = ball.path[row];
          const next = ball.path[row + 1];
          visible.push({ x: x(previous + (next - previous) * fraction),
            y: y(row + fraction) - Math.sin(Math.PI * fraction) * 4 - 9,
            color: ['#f4cb82', '#cfec9a', '#f3a09b'][index % 3] });
        }
        draw(visible);
        if (elapsed < fall + (balls.length - 1) * spacing) requestAnimationFrame(frame);
        else resolve();
      }
      requestAnimationFrame(frame);
    });
  }

  async function play(price) {
    const count = quantity.valueAsNumber;
    if (!Number.isInteger(count) || count < 1 || count > 1000) throw new Error('Укажите от 1 до 1000 шариков');
    if (!Number.isSafeInteger(price) || price < 1 || !Number.isSafeInteger(price * count)) {
      throw new Error('Укажите допустимую целую цену одного шарика');
    }
    const cents = (value) => BigInt(Math.round(value * 100));
    const payout = (value) => BigInt(price) * cents(value);
    if (payout(Math.max(...values)) * BigInt(count) / 100n > BigInt(Number.MAX_SAFE_INTEGER)) {
      throw new Error('Возможная выплата превышает точность целых чисел');
    }
    counts.fill(0);
    const balls = Array.from({ length: count }, () => {
      const path = [0];
      for (let row = 0; row < rows; row++) path.push(path.at(-1) + (randomInt(2) ? .5 : -.5));
      return { path, slot: path.at(-1) + rows / 2 };
    });
    const paid = Number(balls.reduce((total, ball) => total + payout(values[ball.slot]), 0n) / 100n);
    await playStake(price * count, paid);
    await recordBet('plinko', price * count, paid, { detail: count });
    await animate(balls);
    return 'Шариков: ' + count + ' · Выплата ' + coins.format(paid) + ' монет';
  }

  const savedSpeed = read('plinko-speed');
  if ([...speed.options].some((option) => option.value === savedSpeed)) speed.value = savedSpeed;
  speed.addEventListener('change', () => { save('plinko-speed', speed.value); });
  const savedRisk = read('plinko-risk');
  if ([...risk.options].some((option) => option.value === savedRisk)) risk.value = savedRisk;
  risk.addEventListener('change', () => { save('plinko-risk', risk.value); layout(); });
  size.addEventListener('change', layout);
  layout();
  return { play };
}
